import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDocx, readPart } from '../../../src/lib/docx/package';
import { extractText } from '../../../src/lib/docx/text';
import { buildSampleTemplate, SAMPLE_ROWS } from '../../../src/lib/sample/project';
import { APP_VERSION } from '../../../src/lib/version';
import { runCli } from './run';

async function run(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(args, {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

async function bodyText(path: string): Promise<string> {
  const bytes = new Uint8Array(await readFile(path));
  const pkg = await openDocx(bytes);
  return extractText(readPart(pkg, 'word/document.xml'));
}

describe('legalmerge CLI', () => {
  let dir: string;
  let templatePath: string;
  let dataPath: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'legalmerge-cli-'));
    templatePath = join(dir, 'sample-letter.docx');
    dataPath = join(dir, 'clients.csv');
    await writeFile(templatePath, await buildSampleTemplate());
    const lines = SAMPLE_ROWS.map((row) => `${row['Client Name']},${row.Matter},${row.Reference}`);
    await writeFile(dataPath, ['Client Name,Matter,Reference', ...lines].join('\n') + '\n');
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('shows help with no options', async () => {
    const result = await run([]);
    expect(result.code).toBe(0);
    expect(result.out).toContain('Usage:');
    expect(result.out).toContain('--strict');
  });

  it('reports missing required options', async () => {
    const result = await run(['merge', '--template', templatePath, '--data', dataPath]);
    expect(result.code).toBe(1);
    expect(result.err).toContain('Missing --out');
    expect(result.err).toContain('Usage:');
  });

  it('prints the version for --version and -v', async () => {
    const byFlag = await run(['--version']);
    expect(byFlag.code).toBe(0);
    expect(byFlag.out).toBe(APP_VERSION);
    expect(byFlag.out).toMatch(/^\d+\.\d+\.\d+/);

    const byShorthand = await run(['-v']);
    expect(byShorthand.code).toBe(0);
    expect(byShorthand.out).toBe(APP_VERSION);
  });

  it('merges three rows, writes the documents and the default report', async () => {
    const outDir = join(dir, 'out-happy');
    const result = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      outDir,
      '--pattern',
      '{{ClientName}}_{{Index}}',
      '--report',
    ]);

    expect(result.code).toBe(0);
    expect(result.err).toBe('');
    expect(result.out).toContain('Merged 3 rows');
    expect(result.out).toContain('Preflight: ready.');

    const files = (await readdir(outDir)).sort();
    expect(files).toEqual([
      'Daniel Okafor_3.docx',
      'Priya Shah_1.docx',
      'Zoë Martin_2.docx',
      'merge-report.json',
    ]);

    const text = await bodyText(join(outDir, 'Priya Shah_1.docx'));
    expect(text).toContain('Dear Priya Shah,');
    expect(text).toContain('Sale & purchase of 12 Oak Lane');
    expect(text).toContain('PS-2026-014');

    const report = JSON.parse(await readFile(join(outDir, 'merge-report.json'), 'utf8'));
    expect(report.reportVersion).toBe(1);
    expect(report.generatedAt).toBeNull();
    expect(report.template.fileName).toBe('sample-letter.docx');
    expect(report.dataset.fileName).toBe('clients.csv');
    expect(report.dataset.rowCount).toBe(3);
    expect(report.template.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(report.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(report.summary.status).toBe('ok');
    expect(report.summary.documentCount).toBe(3);
    expect(report.summary.unresolvedPlaceholders).toEqual([]);
    expect(report.summary.valuesChecked).toBe(9);
    expect(report.outputs).toHaveLength(3);
    expect(report.outputs[0].trace).toEqual([
      { row: 1, column: 'Client Name', placeholder: 'ClientName' },
      { row: 1, column: 'Matter', placeholder: 'Matter' },
      { row: 1, column: 'Reference', placeholder: 'Reference' },
    ]);
    expect(report.outputs[2].trace[0]).toEqual({
      row: 3,
      column: 'Client Name',
      placeholder: 'ClientName',
    });
    expect(report.preflight).toEqual({ status: 'ok', warnings: [] });
  });

  it('checks a rules file and records each rule check in the report', async () => {
    const outDir = join(dir, 'out-rules-warn');
    const rulesPath = join(dir, 'rules-warn.json');
    await writeFile(
      rulesPath,
      JSON.stringify([
        { kind: 'required', column: 'Client Name', level: 'warn' },
        { kind: 'number', column: 'Reference', min: 0, level: 'warn' },
      ]),
    );

    const result = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      outDir,
      '--rules',
      rulesPath,
      '--report',
    ]);

    expect(result.code).toBe(0);
    expect(result.out).toContain('Preflight: 1 warning');
    expect(result.out).toContain('1 data rule failed');
    const report = JSON.parse(await readFile(join(outDir, 'merge-report.json'), 'utf8'));
    expect(report.preflight.rules).toEqual([
      {
        kind: 'required',
        column: 'Client Name',
        level: 'warn',
        status: 'pass',
        failureCount: 0,
        failedRows: [],
      },
      {
        kind: 'number',
        column: 'Reference',
        level: 'warn',
        min: 0,
        status: 'fail',
        failureCount: 3,
        failedRows: [1, 2, 3],
      },
    ]);
  });

  it('blocks the merge when a block rule fails and exits 1', async () => {
    const outDir = join(dir, 'out-rules-block');
    const badData = join(dir, 'bad-refs.csv');
    await writeFile(badData, 'Client Name,Matter,Reference\nAda,Lease,A-1\nBo,Sale,A-1\n');
    const rulesPath = join(dir, 'rules-block.json');
    await writeFile(
      rulesPath,
      JSON.stringify([{ kind: 'unique', column: 'Reference', level: 'block' }]),
    );

    const result = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      badData,
      '--out',
      outDir,
      '--rules',
      rulesPath,
    ]);

    expect(result.code).toBe(1);
    expect(result.err).toContain('1 data rule failed');
    expect(result.err).toContain('unique Reference: 1 row fails (row 2)');
    expect(await readdir(outDir).catch(() => [])).toEqual([]);
  });

  it('reports a bad rules file with exit code 1', async () => {
    const notJson = join(dir, 'rules-bad.json');
    await writeFile(notJson, '{oops');
    const badJson = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      join(dir, 'out-rules-bad'),
      '--rules',
      notJson,
    ]);
    expect(badJson.code).toBe(1);
    expect(badJson.err).toContain('rules file is not valid JSON');

    const badRule = join(dir, 'rules-unknown-kind.json');
    await writeFile(badRule, JSON.stringify([{ kind: 'formula', column: 'A' }]));
    const badKind = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      join(dir, 'out-rules-bad'),
      '--rules',
      badRule,
    ]);
    expect(badKind.code).toBe(1);
    expect(badKind.err).toContain('needs a kind');
  });

  it('gives identical bytes and report on two runs', async () => {
    const args = (outDir: string, reportPath: string) => [
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      outDir,
      '--pattern',
      '{{ClientName}}_{{Index}}',
      '--report',
      reportPath,
    ];
    const outA = join(dir, 'out-a');
    const outB = join(dir, 'out-b');
    const reportA = join(dir, 'report-a.json');
    const reportB = join(dir, 'report-b.json');

    expect((await run(args(outA, reportA))).code).toBe(0);
    expect((await run(args(outB, reportB))).code).toBe(0);

    for (const fileName of ['Priya Shah_1.docx', 'Zoë Martin_2.docx', 'Daniel Okafor_3.docx']) {
      expect(await readFile(join(outA, fileName))).toEqual(await readFile(join(outB, fileName)));
    }
    expect(await readFile(reportA, 'utf8')).toBe(await readFile(reportB, 'utf8'));
  });

  it('keeps an unmatched placeholder by default and exits 1 with --strict', async () => {
    const noRef = join(dir, 'no-ref.csv');
    await writeFile(noRef, 'Client Name,Matter\nPriya Shah,Lease renewal\n');

    const looseOut = join(dir, 'out-loose');
    const loose = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      noRef,
      '--out',
      looseOut,
      '--pattern',
      '{{ClientName}}_{{Index}}',
    ]);
    expect(loose.code).toBe(0);
    expect(loose.out).toContain('Preflight: 1 warning.');
    expect(loose.out).toContain('Unresolved placeholders: Reference');
    expect(await bodyText(join(looseOut, 'Priya Shah_1.docx'))).toContain('{{Reference}}');

    const strictOut = join(dir, 'out-strict');
    const strict = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      noRef,
      '--out',
      strictOut,
      '--strict',
    ]);
    expect(strict.code).toBe(1);
    expect(strict.err).toContain('Strict mode');
    expect(strict.err).toContain('Reference');
    expect(await readFile(join(strictOut, 'Document_1.docx'))).toBeTruthy();
  });

  it('fails with --missing error when a placeholder has no column', async () => {
    const noRef = join(dir, 'no-ref-error.csv');
    await writeFile(noRef, 'Client Name,Matter\nPriya Shah,Lease renewal\n');
    const outDir = join(dir, 'out-error');

    const result = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      noRef,
      '--out',
      outDir,
      '--missing',
      'error',
    ]);

    expect(result.code).toBe(1);
    expect(result.err).toContain('{{Reference}}');
    await expect(readdir(outDir)).rejects.toThrow();
  });

  it('uses manual --map pairs and rejects bad pairs', async () => {
    const renamed = join(dir, 'renamed.csv');
    await writeFile(
      renamed,
      [
        'Name,Subject,Ref',
        'Priya Shah,Lease renewal,PS-1',
        'Daniel Okafor,Contract review,DO-2',
      ].join('\n') + '\n',
    );
    const outDir = join(dir, 'out-map');
    const mappedReportPath = join(dir, 'mapped-report.json');

    const mapped = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      renamed,
      '--out',
      outDir,
      '--pattern',
      '{{ClientName}}_{{Index}}',
      '--map',
      'ClientName=Name',
      '--map',
      'Matter=Subject',
      '--map',
      'Reference=Ref',
      '--report',
      mappedReportPath,
    ]);
    expect(mapped.code).toBe(0);
    expect(mapped.out).toContain('Preflight: ready.');
    const mappedReport = JSON.parse(await readFile(mappedReportPath, 'utf8'));
    expect(mappedReport.outputs[0].trace).toEqual([
      { row: 1, column: 'Name', placeholder: 'ClientName' },
      { row: 1, column: 'Subject', placeholder: 'Matter' },
      { row: 1, column: 'Ref', placeholder: 'Reference' },
    ]);
    const text = await bodyText(join(outDir, 'Priya Shah_1.docx'));
    expect(text).toContain('Dear Priya Shah,');
    expect(text).toContain('Lease renewal');
    expect(text).toContain('PS-1');

    const badPlaceholder = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      renamed,
      '--out',
      join(dir, 'out-bad'),
      '--map',
      'Missing=Name',
    ]);
    expect(badPlaceholder.code).toBe(1);
    expect(badPlaceholder.err).toContain('{{Missing}}');

    const badColumn = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      renamed,
      '--out',
      join(dir, 'out-bad'),
      '--map',
      'ClientName=Nope',
    ]);
    expect(badColumn.code).toBe(1);
    expect(badColumn.err).toContain('"Nope"');
  });

  it('verifies the report and ZIP, and exits 1 on a mismatch', async () => {
    const outDir = join(dir, 'out-verify');
    const reportPath = join(dir, 'verify-report.json');
    const merged = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      outDir,
      '--pattern',
      '{{ClientName}}_{{Index}}',
      '--report',
      reportPath,
    ]);
    expect(merged.code).toBe(0);

    const names = (await readdir(outDir)).filter((name) => name.endsWith('.docx')).sort();
    const makeZip = async (override?: { name: string; text: string }) => {
      const zip = new JSZip();
      for (const name of names) {
        const data = override?.name === name ? override.text : await readFile(join(outDir, name));
        zip.file(name, data);
      }
      return zip.generateAsync({ type: 'nodebuffer' });
    };
    const zipPath = join(dir, 'documents.zip');
    await writeFile(zipPath, await makeZip());

    const ok = await run(['verify', '--report', reportPath, '--zip', zipPath]);
    expect(ok.code).toBe(0);
    expect(ok.err).toBe('');
    expect(ok.out).toContain('Verified 3 documents. All hashes match.');
    expect(ok.out).toContain('Report digest: ok.');

    const changedZipPath = join(dir, 'changed.zip');
    await writeFile(
      changedZipPath,
      await makeZip({ name: 'Priya Shah_1.docx', text: 'not the merged document' }),
    );
    const badDoc = await run(['verify', '--report', reportPath, '--zip', changedZipPath]);
    expect(badDoc.code).toBe(1);
    expect(badDoc.err).toContain('Hash mismatch for "Priya Shah_1.docx".');
    expect(badDoc.err).toContain('Verification failed');

    const changedReportPath = join(dir, 'changed-report.json');
    const changedReport = JSON.parse(await readFile(reportPath, 'utf8'));
    changedReport.summary.status = 'issues';
    await writeFile(changedReportPath, JSON.stringify(changedReport));
    const badReport = await run(['verify', '--report', changedReportPath, '--zip', zipPath]);
    expect(badReport.code).toBe(1);
    expect(badReport.err).toContain('The report digest does not match the report.');

    const missingArg = await run(['verify', '--report', reportPath]);
    expect(missingArg.code).toBe(1);
    expect(missingArg.err).toContain('Missing --zip');
    expect(missingArg.err).toContain('Usage:');

    const badJsonPath = join(dir, 'bad.json');
    await writeFile(badJsonPath, 'not json');
    const badJson = await run(['verify', '--report', badJsonPath, '--zip', zipPath]);
    expect(badJson.code).toBe(1);
    expect(badJson.err).toContain('The report is not valid JSON');
  });

  it('rejects --out that is a file and a report path that would overwrite a document', async () => {
    const outFile = join(dir, 'out-file');
    await writeFile(outFile, 'not a folder');
    const asFile = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      outFile,
    ]);
    expect(asFile.code).toBe(1);
    expect(asFile.err).toContain('--out is a file, not a folder');
    expect(await readFile(outFile, 'utf8')).toBe('not a folder');

    const outDir = join(dir, 'out-report-clash');
    const clash = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      outDir,
      '--pattern',
      '{{ClientName}}_{{Index}}',
      '--report',
      join(outDir, 'Priya Shah_1.docx'),
    ]);
    expect(clash.code).toBe(1);
    expect(clash.err).toContain('would overwrite the document "Priya Shah_1.docx"');
    expect(await readdir(outDir).catch(() => [])).toEqual([]);
  });

  it('rejects a file that is not there', async () => {
    const result = await run([
      'merge',
      '--template',
      join(dir, 'missing.docx'),
      '--data',
      dataPath,
      '--out',
      join(dir, 'out-missing'),
    ]);
    expect(result.code).toBe(1);
    expect(result.err).toContain('Cannot read the template');
  });
});
