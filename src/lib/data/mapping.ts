import type { DatasetRow } from './dataset';

/** How a placeholder got its column. */
export type MappingSource = 'auto' | 'manual' | 'none';

export type ColumnMapping = {
  placeholder: string;
  /** The column the value comes from. Null means no column. */
  column: string | null;
  source: MappingSource;
};

/** Manual picks, keyed by placeholder name. Null means "no column". */
export type MappingOverrides = Record<string, string | null>;

/**
 * Compare names without case, spaces or underscores, so `Client Name` matches
 * `client_name` and `{{ClientName}}`.
 */
export function columnKey(value: string): string {
  return value.toLowerCase().replace(/[\s_]+/g, '');
}

/**
 * Match every placeholder to a column. A manual pick wins over the automatic
 * match. Columns are kept in the order of the data file, so the first close
 * match is used.
 */
export function resolveMapping(
  placeholders: string[],
  columns: string[],
  overrides: MappingOverrides = {},
): ColumnMapping[] {
  const byKey = new Map<string, string>();
  for (const column of columns) {
    const key = columnKey(column);
    if (!byKey.has(key)) byKey.set(key, column);
  }

  return placeholders.map((placeholder) => {
    if (Object.prototype.hasOwnProperty.call(overrides, placeholder)) {
      const picked = overrides[placeholder];
      const column = picked && columns.includes(picked) ? picked : null;
      return {
        placeholder,
        column,
        source: column ? 'manual' : 'none',
      };
    }

    const column = byKey.get(columnKey(placeholder)) ?? null;
    return { placeholder, column, source: column ? 'auto' : 'none' };
  });
}

/**
 * Copy the mapped column values onto the placeholder names, so the merge finds
 * them. The original columns stay, because other placeholders may use them.
 */
export function rowsForMapping(rows: DatasetRow[], mapping: ColumnMapping[]): DatasetRow[] {
  const aliases = mapping.filter((entry) => entry.column && entry.column !== entry.placeholder);

  // Remove old spellings before applying overrides, since exact matches win
  // over case-insensitive lookup. Read every alias from the unmodified source.
  const excluded = new Set(
    mapping
      .filter((entry) => entry.column !== entry.placeholder)
      .map((entry) => entry.placeholder.trim().toLowerCase()),
  );

  return rows.map((row) => {
    // A null prototype keeps a column named `__proto__` as data.
    const next: DatasetRow = Object.assign(Object.create(null) as DatasetRow, row);
    if (excluded.size) {
      for (const key of Object.keys(next)) {
        if (excluded.has(key.trim().toLowerCase())) delete next[key];
      }
    }
    for (const entry of aliases) {
      next[entry.placeholder] = row[entry.column as string] ?? '';
    }
    return next;
  });
}
