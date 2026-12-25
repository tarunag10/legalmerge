import type { DatasetRow } from './dataset';
import { rowsForMapping, type ColumnMapping } from './mapping';

/** How many missing or empty cells the fill form lists. */
export const MAX_FILL_ITEMS = 100;

/** How many saved values a pick list shows for one column. */
export const MAX_FILL_OPTIONS = 50;

/** One missing or empty cell of a placeholder. */
export type FillItem = {
  /** Row number in the data file, starting at 1. */
  row: number;
  placeholder: string;
  /** The column to fill. Null when the placeholder has no column. */
  column: string | null;
  /** Stable key for the entered value. */
  key: string;
};

/** Values the user typed in the fill form, keyed by `FillItem.key`. */
export type FillValues = Record<string, string>;

export type FillItemList = {
  items: FillItem[];
  /** All missing or empty cells, before the display limit. */
  total: number;
};

function isEmpty(value: unknown): boolean {
  return String(value ?? '').trim() === '';
}

/** The key for one cell in the fill form. Two placeholders on one column share a cell. */
export function fillKey(row: number, placeholder: string, column: string | null): string {
  return JSON.stringify([row, column === null, column ?? placeholder]);
}

function allFillItems(rows: DatasetRow[], mapping: ColumnMapping[]): FillItem[] {
  const items: FillItem[] = [];
  const seen = new Set<string>();

  for (const entry of mapping) {
    const column = entry.column;
    rows.forEach((row, index) => {
      if (column !== null && !isEmpty(row[column])) return;
      const key = fillKey(index + 1, entry.placeholder, column);
      if (seen.has(key)) return;
      seen.add(key);
      items.push({ row: index + 1, placeholder: entry.placeholder, column, key });
    });
  }

  return items;
}

/**
 * Placeholders that have no column, and cells that are empty in a mapped
 * column, in mapping order and row order. The list stops at `limit`.
 */
export function findFillItems(
  rows: DatasetRow[],
  mapping: ColumnMapping[],
  limit = MAX_FILL_ITEMS,
): FillItemList {
  const all = allFillItems(rows, mapping);
  return { items: all.slice(0, Math.max(0, limit)), total: all.length };
}

/** Count the entered values that are not empty. */
export function countFillValues(values: FillValues): number {
  return Object.values(values).filter((value) => !isEmpty(value)).length;
}

/**
 * Copy the rows and write the entered values into them. The source rows are
 * not changed. An entered value replaces an empty cell in the mapped column,
 * or adds the placeholder name as a key when the placeholder has no column.
 * Empty and whitespace-only entries are ignored.
 */
export function applyFillValues(
  rows: DatasetRow[],
  mapping: ColumnMapping[],
  values: FillValues,
): DatasetRow[] {
  const next = rows.map((row) => ({ ...row }));
  if (Object.keys(values).length === 0) return next;

  for (const item of allFillItems(rows, mapping)) {
    const value = values[item.key];
    if (value === undefined || isEmpty(value)) continue;
    next[item.row - 1][item.column ?? item.placeholder] = value;
  }

  return next;
}

/**
 * Resolve real columns first. A manual fill for a disconnected placeholder
 * must never replace the source value used by another mapped placeholder.
 */
export function prepareMergeRows(
  rows: DatasetRow[],
  mapping: ColumnMapping[],
  values: FillValues,
): DatasetRow[] {
  const source = applyFillValues(
    rows,
    mapping.filter((entry) => entry.column !== null),
    values,
  );
  const projected = rowsForMapping(source, mapping);
  return applyFillValues(
    projected,
    mapping.filter((entry) => entry.column === null),
    values,
  );
}

/** Distinct filled values in a column, for the pick list of the fill form. */
export function fillOptions(
  rows: DatasetRow[],
  column: string | null,
  limit = MAX_FILL_OPTIONS,
): string[] {
  if (!column) return [];
  const seen = new Set<string>();
  const options: string[] = [];

  for (const row of rows) {
    const value = String(row[column] ?? '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    options.push(value);
    if (options.length >= limit) break;
  }

  return options;
}
