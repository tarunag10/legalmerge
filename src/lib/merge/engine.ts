import { mergePartXml, type MergeIssue, type MissingBehaviour } from '../docx/merge';
import { buildDocx, openDocx, readPart } from '../docx/package';
import { extractText } from '../docx/text';
import { expandFileName, uniqueFileName } from './naming';

const BODY_PART = 'word/document.xml';

export type MergeRow = Record<string, string>;

export type MergeOptions = {
  /** What to do when the data has no column for a placeholder. Default: keep. */
  missing?: MissingBehaviour;
  /** File name pattern, for example `{{ClientName}}_{{Index}}`. */
  fileNamePattern?: string;
  /** Original data column for each placeholder, after manual mapping. */
  columnMap?: Record<string, string | null>;
};

/** Where one merged value came from. Holds no cell text. */
export type MergeTraceEntry = {
  /** 1-based data row number. */
  row: number;
  /** Data column that gave the value. Null for a blank fallback, generated index or unbound manual fill. */
  column: string | null;
  placeholder: string;
};

export type MergeOutput = {
  fileName: string;
  bytes: Uint8Array;
  /** Readable text of the merged body, for a preview. */
  text: string;
  issues: MergeIssue[];
  /** One entry per placeholder and source column, in template order. */
  trace: MergeTraceEntry[];
};

export type MergeProgress = {
  done: number;
  total: number;
  fileName: string;
};

export type MergeHooks = {
  /** Called after each document is built. */
  onProgress?: (progress: MergeProgress) => void;
  /** Return true to stop before the next row is built. */
  isCancelled?: () => boolean;
};

/** Thrown when `isCancelled` stops a run. `done` is the count already built. */
export class MergeCancelled extends Error {
  readonly done: number;

  constructor(done = 0) {
    super('The merge was cancelled.');
    this.name = 'MergeCancelled';
    this.done = done;
  }
}

export const DEFAULT_FILE_NAME_PATTERN = 'Document_{{Index}}';

/** Use the mapped data column when the preflight knows it, else the row key. */
function sourceColumn(
  columnMap: Record<string, string | null> | undefined,
  placeholder: string,
  rowColumn: string | null,
): string | null {
  if (!columnMap) return rowColumn;
  if (Object.prototype.hasOwnProperty.call(columnMap, placeholder)) {
    return columnMap[placeholder] ?? null;
  }
  const wanted = placeholder.toLowerCase();
  for (const key of Object.keys(columnMap)) {
    if (key.toLowerCase() === wanted) return columnMap[key] ?? null;
  }
  return rowColumn;
}

/**
 * Merge every row into its own .docx. The template package is read once; each
 * row produces a complete document with the body, headers, footers and notes
 * merged.
 */
export async function mergeRows(
  template: Uint8Array,
  rows: MergeRow[],
  options: MergeOptions = {},
  hooks: MergeHooks = {},
): Promise<MergeOutput[]> {
  const missing = options.missing ?? 'keep';
  const pattern = options.fileNamePattern?.trim() || DEFAULT_FILE_NAME_PATTERN;

  const pkg = await openDocx(template);
  const parts = pkg.parts;
  const sourceXml = new Map<string, string>();
  for (const part of parts) sourceXml.set(part, readPart(pkg, part));

  const taken = new Set<string>();
  const outputs: MergeOutput[] = [];

  for (let index = 0; index < rows.length; index += 1) {
    if (hooks.isCancelled?.()) throw new MergeCancelled(outputs.length);

    const row = rows[index] ?? {};
    const patched = new Map<string, string>();
    const issues: MergeIssue[] = [];
    const trace: MergeTraceEntry[] = [];
    const traced = new Set<string>();

    for (const part of parts) {
      const xml = sourceXml.get(part) ?? '';
      const result = mergePartXml(xml, row, { missing }, part);
      patched.set(part, result.xml);
      issues.push(...result.issues);
      for (const value of result.values) {
        const mapKey = value.placeholder === '.' ? (value.column ?? '') : value.placeholder;
        const column = sourceColumn(options.columnMap, mapKey, value.column);
        const key = JSON.stringify([value.placeholder.toLowerCase(), column]);
        if (traced.has(key)) continue;
        traced.add(key);
        trace.push({
          row: index + 1,
          column,
          placeholder: value.placeholder,
        });
      }
    }

    const bytes = await buildDocx(pkg, patched);
    const fileName = uniqueFileName(expandFileName(pattern, row, index + 1), taken);
    const text = extractText(patched.get(BODY_PART) ?? '');
    outputs.push({ fileName, bytes, text, issues, trace });
    hooks.onProgress?.({ done: outputs.length, total: rows.length, fileName });
  }

  return outputs;
}
