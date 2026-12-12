import { columnKey, resolveMapping, type ColumnMapping, type MappingOverrides } from '../data/mapping';
import { inspectTemplate } from '../docx/validate';
import type { MergeRow } from './engine';
import { expandFileName } from './naming';
import type { MergeReportPreflight } from './report';

export type PreflightStatus = 'ok' | 'warn' | 'block';

export type PreflightCheck = {
  id: 'parts' | 'placeholders' | 'unmatched' | 'empty' | 'extra' | 'names' | 'rows';
  status: PreflightStatus;
  title: string;
  detail: string;
  /** Names the user must look at, when there are any. */
  names?: string[];
};

export type EmptyValue = { name: string; emptyCount: number };

export type PreflightReport = {
  /** The worst status of all checks. Red blocks a merge; amber asks first. */
  status: PreflightStatus;
  canMerge: boolean;
  needsConfirm: boolean;
  checks: PreflightCheck[];
  parts: string[];
  placeholders: string[];
  matched: string[];
  unmatched: string[];
  extraColumns: string[];
  emptyValues: EmptyValue[];
  duplicateFileNames: string[];
  rowCount: number;
  /** All columns in the data file, in file order. */
  columns: string[];
  /** The column for each placeholder, after the manual picks. */
  mapping: ColumnMapping[];
};

export type PreflightInput = {
  parts: string[];
  placeholders: string[];
  columns: string[];
  rows: MergeRow[];
  fileNamePattern: string;
  /** Manual placeholder-to-column picks. */
  mapping?: MappingOverrides;
};

function valueOf(row: MergeRow, name: string): string {
  if (Object.prototype.hasOwnProperty.call(row, name)) return row[name] ?? '';
  const wanted = columnKey(name);
  for (const column of Object.keys(row)) {
    if (columnKey(column) === wanted) return row[column] ?? '';
  }
  return '';
}

/** Names that more than one row would produce, before the -2 suffix is added. */
function duplicateNames(rows: MergeRow[], pattern: string): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  rows.forEach((row, index) => {
    const name = expandFileName(pattern, row, index + 1);
    const nameKey = name.toLowerCase();
    if (seen.has(nameKey)) duplicates.add(name);
    else seen.add(nameKey);
  });

  return [...duplicates].sort((a, b) => a.localeCompare(b));
}

/** Build the preflight report. Pure: same input gives the same report. */
export function buildPreflightReport(input: PreflightInput): PreflightReport {
  const mapping = resolveMapping(input.placeholders, input.columns, input.mapping);
  const matched = mapping.filter((entry) => entry.column).map((entry) => entry.placeholder);
  const unmatched = mapping.filter((entry) => !entry.column).map((entry) => entry.placeholder);

  const usedColumns = new Set(
    mapping.filter((entry) => entry.column).map((entry) => columnKey(entry.column as string)),
  );
  const extraColumns = input.columns.filter((column) => !usedColumns.has(columnKey(column)));

  const emptyValues: EmptyValue[] = mapping
    .filter((entry) => entry.column)
    .map((entry) => ({
      name: entry.placeholder,
      emptyCount: input.rows.filter((row) => valueOf(row, entry.column as string).trim() === '')
        .length,
    }))
    .filter((entry) => entry.emptyCount > 0);

  const duplicateFileNames = duplicateNames(input.rows, input.fileNamePattern);
  const checks: PreflightCheck[] = [];

  checks.push({
    id: 'parts',
    status: 'ok',
    title: `${input.parts.length} template ${input.parts.length === 1 ? 'part' : 'parts'}`,
    detail: 'Placeholders in the body, headers, footers and notes are merged.',
  });

  checks.push({
    id: 'rows',
    status: 'ok',
    title: `${input.rows.length} ${input.rows.length === 1 ? 'row' : 'rows'}`,
    detail: 'One document is made for each row.',
  });

  if (input.placeholders.length === 0) {
    checks.push({
      id: 'placeholders',
      status: 'block',
      title: 'No placeholders found',
      detail: 'Add {{placeholders}} to the template, or every document will be the same.',
    });
  } else {
    checks.push({
      id: 'placeholders',
      status: 'ok',
      title: `${input.placeholders.length} ${input.placeholders.length === 1 ? 'placeholder' : 'placeholders'} found`,
      detail: `${matched.length} matched to a column.`,
      names: input.placeholders,
    });
  }

  if (unmatched.length > 0) {
    checks.push({
      id: 'unmatched',
      status: 'warn',
      title: `${unmatched.length} without a column`,
      detail: 'These stay as they are in every document.',
      names: unmatched,
    });
  }

  if (emptyValues.length > 0) {
    checks.push({
      id: 'empty',
      status: 'warn',
      title: `${emptyValues.length} with empty values`,
      detail: 'Those placeholders become empty in the rows that have no value.',
      names: emptyValues.map((entry) => `${entry.name} (${entry.emptyCount} empty)`),
    });
  }

  if (extraColumns.length > 0) {
    checks.push({
      id: 'extra',
      status: 'ok',
      title: `${extraColumns.length} extra ${extraColumns.length === 1 ? 'column' : 'columns'}`,
      detail: 'Extra columns are not used in the documents.',
      names: extraColumns,
    });
  }

  if (duplicateFileNames.length > 0) {
    checks.push({
      id: 'names',
      status: 'warn',
      title: `${duplicateFileNames.length} repeated file ${duplicateFileNames.length === 1 ? 'name' : 'names'}`,
      detail: 'A number such as -2 is added to each copy, so no file is replaced.',
      names: duplicateFileNames,
    });
  }

  const status: PreflightStatus = checks.some((check) => check.status === 'block')
    ? 'block'
    : checks.some((check) => check.status === 'warn')
      ? 'warn'
      : 'ok';

  return {
    status,
    canMerge: status !== 'block',
    needsConfirm: status === 'warn',
    checks,
    parts: input.parts,
    placeholders: input.placeholders,
    matched,
    unmatched,
    extraColumns,
    emptyValues,
    duplicateFileNames,
    rowCount: input.rows.length,
    columns: [...input.columns],
    mapping,
  };
}

/**
 * The part of the check that goes into merge-report.json. Only warnings are
 * kept, because the green items say nothing went wrong.
 */
export function toReportPreflight(report: PreflightReport): MergeReportPreflight {
  return {
    status: report.status,
    warnings: report.checks
      .filter((check) => check.status === 'warn')
      .map((check) => ({
        id: check.id,
        title: check.title,
        detail: check.detail,
        ...(check.names && check.names.length > 0 ? { names: check.names } : {}),
      })),
  };
}

/** Why the merge is blocked, in one sentence. Null when it can go ahead. */
export function blockReason(report: PreflightReport): string | null {
  const check = report.checks.find((item) => item.status === 'block');
  return check ? `${check.title}. ${check.detail}` : null;
}

/** Read the template and build the report for one data set. */
export async function buildPreflight(
  template: Uint8Array,
  input: Omit<PreflightInput, 'parts' | 'placeholders'>,
): Promise<PreflightReport> {
  const inspection = await inspectTemplate(template);
  return buildPreflightReport({
    parts: inspection.parts,
    placeholders: inspection.placeholders,
    ...input,
  });
}
