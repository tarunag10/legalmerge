import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { buildXlsx, row, sharedCell } from './__fixtures__/xlsxBuilder';
import { parseDataFile } from './file';

describe('parseDataFile', () => {
  it('reads a .csv file with a quoted comma', async () => {
    const file = new File(['Name,Note\nSmith,"Hello, world"\n'], 'rows.csv', { type: 'text/csv' });
    const data = await parseDataFile(file);

    expect(data.rows).toEqual([{ Name: 'Smith', Note: 'Hello, world' }]);
  });

  it('reads a .tsv file', async () => {
    const file = new File(['Name\tCase\nAda\t1\n'], 'rows.tsv', {
      type: 'text/tab-separated-values',
    });
    const data = await parseDataFile(file);

    expect(data.rows[0]).toEqual({ Name: 'Ada', Case: '1' });
  });

  it('reads an .xlsx file with shared strings', async () => {
    const bytes = await buildXlsx(
      ['Name', 'Case', 'Ada', '2026-001'],
      [
        row(1, [sharedCell('A1', 0), sharedCell('B1', 1)]),
        row(2, [sharedCell('A2', 2), sharedCell('B2', 3)]),
      ],
    );
    const data = await parseDataFile(new File([new Uint8Array(bytes)], 'rows.xlsx'));

    expect(data.rows).toEqual([{ Name: 'Ada', Case: '2026-001' }]);
  });

  it('rejects a file type it cannot read', async () => {
    const file = new File(['x'], 'rows.pdf', { type: 'application/pdf' });

    try {
      await parseDataFile(file);
      expect.unreachable('expected a file type error');
    } catch (error) {
      expect((error as AppError).code).toBe('FILE_TYPE_UNSUPPORTED');
    }
  });
});
