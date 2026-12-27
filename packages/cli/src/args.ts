import type { MissingBehaviour } from '../../../src/lib/docx/merge';

export const USAGE = `LegalMerge command line

Usage:
  legalmerge merge --template <file.docx> --data <file> --out <dir> [options]
  legalmerge verify --report <file.json> --zip <file.zip>

Merge options:
  --pattern <pattern>  Output file name pattern (default: Document_{{Index}})
  --missing <mode>     What to do when a placeholder has no column:
                       keep (default), blank, or error
  --map <Name=Column>  Use a column for a placeholder. Repeat for more pairs.
  --rules <file.json>  Data rule table to check every row before the merge
  --strict             Exit with code 1 if a placeholder has no column
  --report [file]      Write merge-report.json to this file
                       (default when no file: <out>/merge-report.json)
  --help, -h           Show this help
  --version, -v        Show the version

Verify options:
  --report <file.json>  Report to check
  --zip <file.zip>      ZIP with the merged documents

The merge writes one .docx for each data row into --out.
The output is the same for the same input, so CI can compare hashes.
The verify command checks the report digest and every document hash.
It exits 1 on a mismatch.

Examples:
  legalmerge merge --template letter.docx --data clients.csv --out out
  legalmerge merge --template letter.docx --data clients.csv --out out --strict --report
  legalmerge merge --template letter.docx --data clients.csv --out out --rules rules.json
  legalmerge verify --report out/merge-report.json --zip documents.zip
  legalmerge --version`;

export type CliCommand =
  | { kind: 'help' }
  | { kind: 'version' }
  | {
      kind: 'merge';
      template: string;
      data: string;
      out: string;
      pattern?: string;
      missing: MissingBehaviour;
      maps: Record<string, string>;
      /** Path to a JSON data rule table, when given. */
      rules?: string;
      strict: boolean;
      /** null means no report. An empty string means the default path in --out. */
      report: string | null;
    }
  | { kind: 'verify'; report: string; zip: string };

/** A bad option or a missing option value. Shows the usage text. */
export class CliUsageError extends Error {}

/** An input problem after the options are read, for example an unknown column. */
export class CliInputError extends Error {}

function parseMissing(value: string): MissingBehaviour {
  if (value === 'keep' || value === 'blank' || value === 'error') return value;
  throw new CliUsageError('--missing must be keep, blank or error.');
}

export function parseCliArgs(argv: string[]): CliCommand {
  if (argv.length === 0) return { kind: 'help' };

  const command = argv[0];
  if (command === 'help' || command === '--help' || command === '-h') return { kind: 'help' };
  if (command === 'version' || command === '--version' || command === '-v') {
    return { kind: 'version' };
  }
  if (command === 'verify') return parseVerifyArgs(argv);
  if (command !== 'merge') {
    throw new CliUsageError(`Unknown command "${command}". Use "merge" or "verify".`);
  }

  let template = '';
  let data = '';
  let out = '';
  let pattern: string | undefined;
  let missing: MissingBehaviour = 'keep';
  let rules: string | undefined;
  let strict = false;
  let report: string | null = null;
  const maps: Record<string, string> = {};

  for (let index = 1; index < argv.length; index += 1) {
    const token = argv[index] ?? '';
    if (!token.startsWith('-')) throw new CliUsageError(`Unexpected argument "${token}".`);

    let flag = token;
    let inline: string | undefined;
    if (token.startsWith('--') && token.includes('=')) {
      const equals = token.indexOf('=');
      flag = token.slice(0, equals);
      inline = token.slice(equals + 1);
    }

    const takeValue = (): string => {
      if (inline !== undefined) return inline;
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('-')) {
        throw new CliUsageError(`Option ${flag} needs a value.`);
      }
      index += 1;
      return next;
    };

    switch (flag) {
      case '--help':
      case '-h':
        return { kind: 'help' };
      case '--strict':
        if (inline !== undefined) throw new CliUsageError('Option --strict takes no value.');
        strict = true;
        break;
      case '--template':
        template = takeValue();
        break;
      case '--data':
        data = takeValue();
        break;
      case '--out':
        out = takeValue();
        break;
      case '--pattern':
        pattern = takeValue();
        break;
      case '--missing':
        missing = parseMissing(takeValue());
        break;
      case '--rules':
        rules = takeValue();
        break;
      case '--report': {
        if (inline !== undefined) {
          if (!inline) throw new CliUsageError('Option --report needs a file name.');
          report = inline;
          break;
        }
        const next = argv[index + 1];
        if (next !== undefined && !next.startsWith('-')) {
          index += 1;
          report = next;
        } else {
          report = '';
        }
        break;
      }
      case '--map': {
        const pair = takeValue();
        const equals = pair.indexOf('=');
        const placeholder = pair.slice(0, equals).trim();
        const column = pair.slice(equals + 1).trim();
        if (equals < 0 || !placeholder || !column) {
          throw new CliUsageError('--map needs a pair like --map ClientName=Client Name.');
        }
        maps[placeholder] = column;
        break;
      }
      default:
        throw new CliUsageError(`Unknown option "${flag}".`);
    }
  }

  if (!template) throw new CliUsageError('Missing --template <file.docx>.');
  if (!data) throw new CliUsageError('Missing --data <file>.');
  if (!out) throw new CliUsageError('Missing --out <dir>.');

  return { kind: 'merge', template, data, out, pattern, missing, maps, rules, strict, report };
}

function parseVerifyArgs(argv: string[]): CliCommand {
  let report = '';
  let zip = '';

  for (let index = 1; index < argv.length; index += 1) {
    const token = argv[index] ?? '';
    if (!token.startsWith('-')) throw new CliUsageError(`Unexpected argument "${token}".`);

    let flag = token;
    let inline: string | undefined;
    if (token.startsWith('--') && token.includes('=')) {
      const equals = token.indexOf('=');
      flag = token.slice(0, equals);
      inline = token.slice(equals + 1);
    }

    if (flag === '--help' || flag === '-h') return { kind: 'help' };

    const takeValue = (): string => {
      if (inline !== undefined) return inline;
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('-')) {
        throw new CliUsageError(`Option ${flag} needs a value.`);
      }
      index += 1;
      return next;
    };

    if (flag === '--report') report = takeValue();
    else if (flag === '--zip') zip = takeValue();
    else throw new CliUsageError(`Unknown option "${flag}".`);
  }

  if (!report) throw new CliUsageError('Missing --report <file.json>.');
  if (!zip) throw new CliUsageError('Missing --zip <file.zip>.');

  return { kind: 'verify', report, zip };
}
