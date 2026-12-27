import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { parseDataBytes } from '../../../src/lib/data/file';
import { rowsForMapping } from '../../../src/lib/data/mapping';
import { AppError, toUserMessage } from '../../../src/lib/errors';
import { DEFAULT_FILE_NAME_PATTERN } from '../../../src/lib/merge/engine';
import { runMergeJob } from '../../../src/lib/merge/job';
import { blockReason, buildPreflight, toReportPreflight } from '../../../src/lib/merge/preflight';
import { REPORT_FILE_NAME } from '../../../src/lib/merge/report';
import { verifyReportAndZip } from '../../../src/lib/merge/verify';
import { validateDataRules, type DataRule } from '../../../src/lib/rules/rules';
import { APP_VERSION } from '../../../src/lib/version';
import { CliInputError, CliUsageError, parseCliArgs, USAGE, type CliCommand } from './args';

export type CliIo = {
  out: (line: string) => void;
  err: (line: string) => void;
};

async function readInput(path: string, label: string): Promise<Uint8Array> {
  try {
    return new Uint8Array(await readFile(path));
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === 'ENOENT') throw new CliInputError(`Cannot read the ${label}: ${path}`);
    throw new CliInputError(`Cannot open the ${label}: ${path}`);
  }
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/**
 * Stop before writing when `--out` is a file or when the report path would
 * overwrite one of the documents. Both would otherwise fail with a raw
 * filesystem error or silently replace a generated file.
 */
async function checkOutputPaths(
  outDir: string,
  fileNames: string[],
  reportPath: string | null,
): Promise<void> {
  let outIsFile = false;
  try {
    outIsFile = (await stat(outDir)).isFile();
  } catch {
    outIsFile = false;
  }
  if (outIsFile) {
    throw new CliInputError(
      `--out is a file, not a folder: ${outDir}. Choose a folder for the documents.`,
    );
  }

  if (reportPath !== null) {
    const reportTarget = resolve(reportPath).toLowerCase();
    const clash = fileNames.find(
      (fileName) => resolve(join(outDir, fileName)).toLowerCase() === reportTarget,
    );
    if (clash) {
      throw new CliInputError(
        `The report path would overwrite the document "${clash}". Choose another --report path.`,
      );
    }
  }
}

async function runMerge(
  command: Extract<CliCommand, { kind: 'merge' }>,
  io: CliIo,
): Promise<number> {
  const templateBytes = await readInput(command.template, 'template');
  const dataBytes = await readInput(command.data, 'data file');
  const dataset = await parseDataBytes(dataBytes, basename(command.data));
  const pattern = command.pattern?.trim() || DEFAULT_FILE_NAME_PATTERN;

  let rules: DataRule[] | undefined;
  if (command.rules) {
    const rulesBytes = await readInput(command.rules, 'rules file');
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder().decode(rulesBytes));
    } catch {
      throw new CliInputError(`The rules file is not valid JSON: ${command.rules}`);
    }
    rules = validateDataRules(parsed);
  }

  const preflight = await buildPreflight(templateBytes, {
    columns: dataset.columns,
    rows: dataset.rows,
    fileNamePattern: pattern,
    mapping: command.maps,
    ...(rules ? { rules } : {}),
  });

  for (const placeholder of Object.keys(command.maps)) {
    if (!preflight.placeholders.includes(placeholder)) {
      const known = preflight.placeholders.join(', ') || 'none';
      throw new CliInputError(
        `The template has no placeholder {{${placeholder}}}. Placeholders: ${known}.`,
      );
    }
  }
  for (const [placeholder, column] of Object.entries(command.maps)) {
    if (!preflight.columns.includes(column)) {
      const known = preflight.columns.join(', ') || 'none';
      throw new CliInputError(
        `The data has no column "${column}" for {{${placeholder}}}. Columns: ${known}.`,
      );
    }
  }

  if (!preflight.canMerge) {
    throw new CliInputError(blockReason(preflight) ?? 'The preflight check blocks this merge.');
  }

  const rows = rowsForMapping(dataset.rows, preflight.mapping);
  // generatedAt stays null, so two runs on the same input give the same report.
  const result = await runMergeJob({
    template: templateBytes,
    rows,
    options: {
      missing: command.missing,
      fileNamePattern: pattern,
      columnMap: Object.fromEntries(
        preflight.mapping
          .filter((entry) => entry.column)
          .map((entry) => [entry.placeholder, entry.column as string]),
      ),
    },
    meta: {
      templateFileName: basename(command.template),
      datasetFileName: basename(command.data),
      generatedAt: null,
    },
    preflight: toReportPreflight(preflight),
  });

  const reportPath =
    command.report === null ? null : command.report || join(command.out, REPORT_FILE_NAME);
  await checkOutputPaths(
    command.out,
    result.outputs.map((output) => output.fileName),
    reportPath,
  );

  await mkdir(command.out, { recursive: true });
  for (const output of result.outputs) {
    await writeFile(join(command.out, output.fileName), output.bytes);
  }

  if (reportPath) {
    await mkdir(dirname(reportPath), { recursive: true });
    await writeFile(reportPath, result.reportJson, 'utf8');
  }

  io.out(`Merged ${plural(result.outputs.length, 'row')} into ${command.out}.`);

  const warnings = result.report.preflight.warnings;
  if (warnings.length === 0) {
    io.out('Preflight: ready.');
  } else {
    io.out(`Preflight: ${plural(warnings.length, 'warning')}.`);
    for (const warning of warnings) {
      io.out(`  - ${warning.title}: ${warning.detail}`);
    }
  }

  const unresolved = result.report.summary.unresolvedPlaceholders;
  if (unresolved.length > 0) {
    io.out(`Unresolved placeholders: ${unresolved.join(', ')}`);
  }
  if (reportPath) io.out(`Report: ${reportPath}`);

  if (command.strict && unresolved.length > 0) {
    io.err(
      `Strict mode: ${plural(unresolved.length, 'unresolved placeholder')}: ${unresolved.join(', ')}.`,
    );
    return 1;
  }

  return 0;
}

async function runVerify(
  command: Extract<CliCommand, { kind: 'verify' }>,
  io: CliIo,
): Promise<number> {
  const reportBytes = await readInput(command.report, 'report');
  let report: unknown;
  try {
    report = JSON.parse(new TextDecoder().decode(reportBytes));
  } catch {
    throw new CliInputError(`The report is not valid JSON: ${command.report}`);
  }
  const zipBytes = await readInput(command.zip, 'ZIP file');

  const result = await verifyReportAndZip(report, zipBytes);
  if (!result.ok) {
    for (const problem of result.problems) io.err(problem.detail);
    io.err(`Verification failed: ${plural(result.problems.length, 'problem')}.`);
    return 1;
  }

  io.out(`Verified ${plural(result.checked, 'document')}. All hashes match.`);
  io.out('Report digest: ok.');
  return 0;
}

/** Run one CLI command and return the exit code. Writes text through `io`. */
export async function runCli(argv: string[], io: CliIo): Promise<number> {
  let command: CliCommand;
  try {
    command = parseCliArgs(argv);
  } catch (error) {
    if (error instanceof CliUsageError) {
      io.err(error.message);
      io.err('');
      io.err(USAGE);
      return 1;
    }
    io.err(error instanceof Error ? error.message : String(error));
    return 1;
  }

  if (command.kind === 'help') {
    io.out(USAGE);
    return 0;
  }
  if (command.kind === 'version') {
    io.out(APP_VERSION);
    return 0;
  }

  try {
    if (command.kind === 'verify') return await runVerify(command, io);
    return await runMerge(command, io);
  } catch (error) {
    if (error instanceof AppError) {
      io.err(toUserMessage(error));
    } else if (error instanceof CliInputError || error instanceof CliUsageError) {
      io.err(error.message);
    } else {
      io.err(error instanceof Error ? error.message : String(error));
    }
    return 1;
  }
}
