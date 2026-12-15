import Papa from 'papaparse';
import { AppError } from '../errors';
import { buildDataset, type Dataset } from './dataset';

/** Remove a UTF-8 byte order mark that some editors add. */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Decode a text file. A UTF-16 byte order mark picks UTF-16; otherwise UTF-8
 * is tried first. A file saved by Excel on an older Windows machine usually
 * uses Windows-1252, so that is the fallback.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return stripBom(new TextDecoder('utf-16le').decode(bytes));
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return stripBom(new TextDecoder('utf-16be').decode(bytes));
    }
  }
  try {
    return stripBom(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return stripBom(new TextDecoder('windows-1252').decode(bytes));
  }
}

/**
 * Parse a CSV, TSV or semicolon-separated file. Quotes may contain the
 * delimiter and line breaks, as RFC 4180 allows. The delimiter, line ending and
 * byte order mark are detected.
 */
export function parseCsv(text: string): Dataset {
  const clean = stripBom(text);
  if (!clean.trim()) {
    throw new AppError(
      'DATA_INVALID',
      'That file is empty.',
      'Choose a file with column names in the first row and at least one row of data.',
    );
  }

  // A first row of only delimiters has no column names. Check it before Papa
  // Parse skips that row as empty, which would hide the real problem.
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  if (!/[^\s,;\t|]/.test(firstLine)) {
    throw new AppError(
      'DATA_INVALID',
      'The first row of that file has no column names.',
      'Put the column names in the first row, for example ClientName,CaseNumber.',
    );
  }

  const result = Papa.parse<string[]>(clean, {
    skipEmptyLines: 'greedy',
    // An empty delimiter makes Papa detect comma, tab, semicolon or pipe.
    delimiter: '',
  });

  const quoteError = result.errors.find((error) => error.type === 'Quotes');
  if (quoteError) {
    throw new AppError(
      'DATA_INVALID',
      `The quotes in that file do not match (line ${quoteError.row ?? 1}).`,
      'Fix the unclosed quote, or save the file again from your spreadsheet app.',
    );
  }

  const matrix = (result.data as unknown[][]).filter((row) => Array.isArray(row));
  return buildDataset(matrix);
}
