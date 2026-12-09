export const DOCX_EXTENSION = '.docx';

/** Characters that are illegal in a file name on Windows, macOS or Linux. */
// The control range is the point of this pattern, so the rule is off here.
// eslint-disable-next-line no-control-regex
const ILLEGAL_CHARS = /[\\/:*?"<>|\u0000-\u001F]/g;
const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_BASE_LENGTH = 120;

function lookup(row: Record<string, string>, name: string): string | undefined {
  if (Object.prototype.hasOwnProperty.call(row, name)) return row[name];
  const wanted = name.trim().toLowerCase();
  for (const key of Object.keys(row)) {
    if (key.trim().toLowerCase() === wanted) return row[key];
  }
  return undefined;
}

export function sanitizeFileNamePart(value: string): string {
  return value
    .normalize('NFC')
    .replace(ILLEGAL_CHARS, '_')
    .replace(/\s+/g, ' ')
    .replace(/_{2,}/g, '_')
    .replace(/^[\s.]+/, '')
    .replace(/[\s.]+$/, '')
    .slice(0, MAX_BASE_LENGTH)
    .replace(/[\s.]+$/, '');
}

/**
 * Expand `{{Column}}`, `{{Index}}` and `{{RowNum}}` into a .docx file name.
 * Missing columns become an empty string, so a pattern never leaks `{{...}}`
 * into a file name.
 */
export function expandFileName(
  pattern: string,
  row: Record<string, string>,
  index: number,
): string {
  let hasColumnToken = false;
  let resolvedColumn = false;

  const expanded = pattern.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_all, rawName: string) => {
    const name = rawName.trim();
    if (/^(index|rownum)$/i.test(name)) return String(index);

    hasColumnToken = true;
    const value = lookup(row, name);
    const clean = value === undefined ? '' : sanitizeFileNamePart(value);
    if (clean) resolvedColumn = true;
    return clean;
  });

  const withoutExtension = expanded.replace(/\.docx$/i, '');
  let base = sanitizeFileNamePart(withoutExtension).replace(/^_+|_+$/g, '');
  if (hasColumnToken && !resolvedColumn) base = '';
  if (!base) base = `Document_${index}`;
  if (RESERVED_NAMES.test(base)) base = `_${base}`;

  return `${base}${DOCX_EXTENSION}`;
}

/** Add `-2`, `-3` ... when two rows produce the same name. */
export function uniqueFileName(fileName: string, taken: Set<string>): string {
  const key = fileName.toLowerCase();
  if (!taken.has(key)) {
    taken.add(key);
    return fileName;
  }

  const stem = fileName.replace(/\.docx$/i, '');
  for (let n = 2; n < 10_000; n += 1) {
    const candidate = `${stem}-${n}${DOCX_EXTENSION}`;
    const candidateKey = candidate.toLowerCase();
    if (!taken.has(candidateKey)) {
      taken.add(candidateKey);
      return candidate;
    }
  }

  const fallback = `${stem}-${Date.now()}${DOCX_EXTENSION}`;
  taken.add(fallback.toLowerCase());
  return fallback;
}
