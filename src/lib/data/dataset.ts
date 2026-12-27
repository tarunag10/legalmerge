import { AppError } from '../errors';

export type DatasetRow = Record<string, string>;

export type Dataset = {
  /** Header names, trimmed, without duplicates or empty names. */
  columns: string[];
  rows: DatasetRow[];
};

/** Add `-2`, `-3` ... when two headers have the same name. */
function uniqueHeader(name: string, seen: Set<string>): string {
  const key = name.toLowerCase();
  if (!seen.has(key)) {
    seen.add(key);
    return name;
  }
  for (let n = 2; n < 10_000; n += 1) {
    const candidate = `${name}_${n}`;
    if (!seen.has(candidate.toLowerCase())) {
      seen.add(candidate.toLowerCase());
      return candidate;
    }
  }
  return `${name}_${Date.now()}`;
}

/**
 * Turn a grid of cells into column names and rows. Both the CSV reader and the
 * Excel reader use this, so they reject and clean data the same way.
 */
export function buildDataset(matrix: unknown[][]): Dataset {
  const header = (matrix[0] ?? []).map((cell) => String(cell ?? '').trim());
  const columns: string[] = [];
  const seen = new Set<string>();

  // Keep the position of each header, so a row can be matched to its column.
  const indexes: number[] = [];
  header.forEach((name, index) => {
    if (!name) return;
    columns.push(uniqueHeader(name, seen));
    indexes.push(index);
  });

  if (columns.length === 0) {
    throw new AppError(
      'DATA_INVALID',
      'The first row of that file has no column names.',
      'Put the column names in the first row, for example ClientName,CaseNumber.',
    );
  }

  const rows: DatasetRow[] = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const cells = matrix[i] ?? [];
    // A null-prototype object keeps a column called `__proto__` or
    // `constructor` as ordinary data instead of changing the row's prototype.
    const row: DatasetRow = Object.create(null) as DatasetRow;
    let filled = false;

    indexes.forEach((index, position) => {
      const value = String(cells[index] ?? '').trim();
      row[columns[position]!] = value;
      if (value) filled = true;
    });

    if (filled) rows.push(row);
  }

  if (rows.length === 0) {
    throw new AppError(
      'DATA_NO_ROWS',
      'That file has no data rows.',
      'Add at least one row below the column names.',
    );
  }

  return { columns, rows };
}
