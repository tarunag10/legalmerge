import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { AppError } from '../errors';
import { parseXlsx } from './xlsx';
import {
  buildXlsx,
  inlineCell,
  numberCell,
  row,
  sharedCell,
} from './__fixtures__/xlsxBuilder';

describe('parseXlsx', () => {
  it('reads shared strings, inline strings and numbers', async () => {
    const bytes = await buildXlsx(
      ['ClientName', 'CaseNumber', 'Amount', 'Smith, Jones & Co', '2026-001', '2026-002', 'XYZ'],
      [
        row(1, [sharedCell('A1', 0), sharedCell('B1', 1), sharedCell('C1', 2)]),
        row(2, [sharedCell('A2', 3), sharedCell('B2', 4), numberCell('C2', 42)]),
        row(3, [inlineCell('A3', 'Inline Name'), sharedCell('B3', 5), sharedCell('C3', 6)]),
      ],
    );

    const data = await parseXlsx(bytes);

    expect(data.columns).toEqual(['ClientName', 'CaseNumber', 'Amount']);
    expect(data.rows).toEqual([
      { ClientName: 'Smith, Jones & Co', CaseNumber: '2026-001', Amount: '42' },
      { ClientName: 'Inline Name', CaseNumber: '2026-002', Amount: 'XYZ' },
    ]);
  });

  it('reads a workbook written by SheetJS', async () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      ['ClientName', 'CaseNumber'],
      ['Ada Lovelace', '2026-001'],
    ]);
    XLSX.utils.book_append_sheet(book, sheet, 'Rows');
    const bytes = new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }));

    const data = await parseXlsx(bytes);

    expect(data.columns).toEqual(['ClientName', 'CaseNumber']);
    expect(data.rows).toEqual([{ ClientName: 'Ada Lovelace', CaseNumber: '2026-001' }]);
  });

  it('reads the first sheet by default and any sheet by name', async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([['Name'], ['First']]),
      'First',
    );
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([['Name'], ['Second']]),
      'Second',
    );
    const bytes = new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }));

    expect((await parseXlsx(bytes)).rows[0]?.Name).toBe('First');
    expect((await parseXlsx(bytes, 'Second')).rows[0]?.Name).toBe('Second');
  });

  it('shows a number as the user sees it in Excel', async () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['Amount'], [1234.5]]);
    sheet.A2!.z = '#,##0.00';
    XLSX.utils.book_append_sheet(book, sheet, 'Rows');
    const bytes = new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }));

    expect((await parseXlsx(bytes)).rows[0]?.Amount).toBe('1,234.50');
  });

  it('rejects a file that is not an Excel workbook', async () => {
    try {
      await parseXlsx(new TextEncoder().encode('not a workbook'));
      expect.unreachable('expected a data error');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('DATA_INVALID');
    }
  });

  it('rejects an empty file', async () => {
    await expect(parseXlsx(new Uint8Array())).rejects.toBeInstanceOf(AppError);
  });

  it('rejects a sheet that has only a header row', async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Name', 'Case']]), 'Rows');
    const bytes = new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }));

    try {
      await parseXlsx(bytes);
      expect.unreachable('expected a data error');
    } catch (error) {
      expect((error as AppError).code).toBe('DATA_NO_ROWS');
    }
  });
});
