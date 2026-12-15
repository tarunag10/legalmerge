import { AppError } from '../errors';
import { decodeText, parseCsv } from './csv';
import type { Dataset } from './dataset';
import { parseXlsx } from './xlsx';

const TEXT_FILE = /\.(csv|tsv|txt)$/i;
const EXCEL_FILE = /\.(xlsx|xlsm|xls)$/i;

/** Read a data file from bytes, using the file name to pick the parser. */
export async function parseDataBytes(bytes: Uint8Array, fileName: string): Promise<Dataset> {
  if (EXCEL_FILE.test(fileName)) {
    return parseXlsx(bytes);
  }
  if (TEXT_FILE.test(fileName)) {
    return parseCsv(decodeText(bytes));
  }
  throw new AppError(
    'FILE_TYPE_UNSUPPORTED',
    'That file type is not supported.',
    'Use a .csv, .tsv, .txt or .xlsx file.',
  );
}

/** Read a data file from the browser as columns and rows. */
export async function parseDataFile(file: File): Promise<Dataset> {
  return parseDataBytes(new Uint8Array(await file.arrayBuffer()), file.name);
}
