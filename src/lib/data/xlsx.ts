import { AppError } from '../errors';
import { buildDataset, type Dataset } from './dataset';

/**
 * Read the first sheet of an .xlsx (or .xls) workbook as text. Shared strings,
 * inline strings, cached formula values and number formats are handled by
 * SheetJS, so a cell shows what the user sees in Excel.
 *
 * SheetJS is large, so it loads only when an Excel file is opened.
 */
export async function parseXlsx(bytes: Uint8Array, sheetName?: string): Promise<Dataset> {
  if (!bytes || bytes.length === 0) {
    throw new AppError(
      'DATA_INVALID',
      'That file is empty.',
      'Choose an .xlsx file with data in it.',
    );
  }

  // Every .xlsx and .xls file is a zip, so it starts with PK. SheetJS would
  // happily read a text file as one wide cell, which hides the real problem.
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) {
    throw new AppError(
      'DATA_INVALID',
      'That file is not an Excel workbook.',
      'Save it as .xlsx in Excel, or upload a .csv file.',
    );
  }

  const XLSX = await import('xlsx');

  let book: import('xlsx').WorkBook;
  try {
    book = XLSX.read(bytes, { type: 'array' });
  } catch {
    throw new AppError(
      'DATA_INVALID',
      'That file is not an Excel workbook.',
      'Save it as .xlsx in Excel, or upload a .csv file.',
    );
  }

  const name = sheetName ?? book.SheetNames[0];
  const sheet = name ? book.Sheets[name] : undefined;
  if (!name || !sheet) {
    throw new AppError(
      'DATA_INVALID',
      'That workbook has no sheets.',
      'Add a sheet with your data, then upload the file again.',
    );
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  });

  return buildDataset(matrix);
}
