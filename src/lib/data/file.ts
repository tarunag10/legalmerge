import { AppError } from '../errors';
import { decodeText, parseCsv } from './csv';
import type { Dataset } from './dataset';
import { parseXlsx } from './xlsx';

const TEXT_FILE = /\.(csv|tsv|txt)$/i;
const EXCEL_FILE = /\.(xlsx|xlsm|xls)$/i;

/** Read a data file from the browser as columns and rows. */
export async function parseDataFile(file: File): Promise<Dataset> {
  if (EXCEL_FILE.test(file.name)) {
    return parseXlsx(new Uint8Array(await file.arrayBuffer()));
  }
  if (TEXT_FILE.test(file.name)) {
    return parseCsv(decodeText(new Uint8Array(await file.arrayBuffer())));
  }
  throw new AppError(
    'FILE_TYPE_UNSUPPORTED',
    'That file type is not supported.',
    'Use a .csv, .tsv, .txt or .xlsx file.',
  );
}
