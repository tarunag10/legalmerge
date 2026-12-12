import type { DatasetRow } from './dataset';

/** How many rows the preview table shows. */
export const PREVIEW_ROW_LIMIT = 20;

export type ColumnStat = {
  column: string;
  /** Rows with no value in this column. */
  emptyCount: number;
  filledCount: number;
};

/** The first rows, for the preview table. */
export function previewRows(rows: DatasetRow[], limit = PREVIEW_ROW_LIMIT): DatasetRow[] {
  return rows.slice(0, Math.max(0, limit));
}

/** Empty and filled counts for each column, over every row. */
export function columnStats(rows: DatasetRow[], columns: string[]): ColumnStat[] {
  return columns.map((column) => {
    let emptyCount = 0;

    for (const row of rows) {
      if (!String(row[column] ?? '').trim()) emptyCount += 1;
    }

    return { column, emptyCount, filledCount: rows.length - emptyCount };
  });
}
