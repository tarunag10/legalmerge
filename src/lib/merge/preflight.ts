import {
  columnKey,
  resolveMapping,
  rowsForMapping,
  type ColumnMapping,
  type MappingOverrides,
} from '../data/mapping';
import { conditionIsTrue, splitItems, type TemplateBlockSummary } from '../docx/blocks';
import { lookupValue } from '../docx/values';
import { inspectTemplate, type TemplateHealthCode } from '../docx/validate';
import type { MergeRow } from './engine';
import { expandFileName } from './naming';
import type { MergeReportPreflight } from './report';
import {
  describeRuleCheck,
  evaluateDataRules,
  type DataRule,
  type DataRuleCheck,
} from '../rules/rules';

export type PreflightStatus = 'ok' | 'warn' | 'block';

export type PreflightCheckId =
  | 'parts'
  | 'fields'
  | 'placeholders'
  | 'unmatched'
  | 'empty'
  | 'extra'
  | 'names'
  | 'rows'
  | 'blocks'
  | 'rules'
  | 'health-tracked'
  | 'health-comments'
  | 'health-controls'
  | 'health-fields'
  | 'health-protected'
  | 'health-macros'
  | 'health-embedded';

export type PreflightCheck = {
  id: PreflightCheckId;
  status: PreflightStatus;
  title: string;
  detail: string;
  /** Names the user must look at, when there are any. */
  names?: string[];
};

const HEALTH_CHECKS: Record<
  TemplateHealthCode,
  { id: PreflightCheckId; title: string; detail: string }
> = {
  'tracked-changes': {
    id: 'health-tracked',
    title: 'Tracked changes in template',
    detail:
      'Inserted text is merged. Deleted text stays as it is and is not merged. Accept or reject changes in Word first.',
  },
  comments: {
    id: 'health-comments',
    title: 'Comments in template',
    detail: 'Comments are copied unchanged. Placeholders in comments are not replaced.',
  },
  'content-controls': {
    id: 'health-controls',
    title: 'Content controls in template',
    detail:
      'Plain text inside a content control is merged. Data-bound, check-box, date or repeating controls are copied unchanged and can reset in Word.',
  },
  'merge-fields': {
    id: 'health-fields',
    title: 'Unsupported Word MERGEFIELD fields found',
    detail:
      'Some Word merge fields cannot be read. Put the field code and its result in one paragraph, avoid nested fields, or replace the field with a {{Name}} placeholder.',
  },
  protected: {
    id: 'health-protected',
    title: 'Template has editing restrictions',
    detail:
      'Editing restrictions stay in every output file. Remove the protection in Word before you merge if you need to edit the results.',
  },
  macros: {
    id: 'health-macros',
    title: 'Macros found in template',
    detail:
      'The app does not run macros, but they stay in each output file. Save a copy without macros in Word first.',
  },
  embedded: {
    id: 'health-embedded',
    title: 'Embedded objects found',
    detail:
      'Embedded files, charts, SmartArt and active content are copied unchanged. Placeholders inside them are not replaced.',
  },
};

export type EmptyValue = { name: string; emptyCount: number };

/** One conditional branch and how many rows show or hide it. */
export type PreflightBranch = {
  kind: 'if' | 'unless';
  field: string;
  shownRows: number;
  hiddenRows: number;
};

/** One repeat block and its item count for each data row, in row order. */
export type PreflightRepeat = {
  field: string;
  rowCounts: number[];
  totalItems: number;
};

export type PreflightReport = {
  /** The worst status of all checks. Red blocks a merge; amber asks first. */
  status: PreflightStatus;
  canMerge: boolean;
  needsConfirm: boolean;
  checks: PreflightCheck[];
  parts: string[];
  placeholders: string[];
  /** Word MERGEFIELD field names, merged like placeholders. */
  mergeFields: string[];
  matched: string[];
  unmatched: string[];
  extraColumns: string[];
  emptyValues: EmptyValue[];
  duplicateFileNames: string[];
  branches: PreflightBranch[];
  repeatBlocks: PreflightRepeat[];
  /** One check for each declared data rule, in rule order. */
  ruleChecks: DataRuleCheck[];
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
  /** Projected rows including manual answers. Rules still inspect source columns. */
  mergeRows?: MergeRow[];
  fileNamePattern: string;
  /** Manual placeholder-to-column picks. */
  mapping?: MappingOverrides;
  /** Conditional branches and repeat blocks found in the template. */
  blocks?: TemplateBlockSummary[];
  /** Word MERGEFIELD field names found in the template. */
  mergeFields?: string[];
  /** Word features that need a check before merge. */
  health?: TemplateHealthCode[];
  /** Data rules saved with the template or the pack. */
  rules?: DataRule[];
};

const MAX_LISTED_ROW_COUNTS = 20;

function listRowCounts(counts: number[]): string {
  const shown = counts
    .slice(0, MAX_LISTED_ROW_COUNTS)
    .map((count, index) => `row ${index + 1}: ${count}`);
  if (counts.length > MAX_LISTED_ROW_COUNTS) {
    shown.push(`and ${counts.length - MAX_LISTED_ROW_COUNTS} more rows`);
  }
  return shown.join(', ');
}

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

  const projected = input.mergeRows ?? rowsForMapping(input.rows, mapping);
  const duplicateFileNames = duplicateNames(projected, input.fileNamePattern);
  const blocks = input.blocks ?? [];
  const branches: PreflightBranch[] = blocks
    .filter((block) => block.kind !== 'each')
    .map((block) => {
      let shownRows = 0;
      for (const row of projected) {
        const truth = conditionIsTrue(lookupValue(row, block.field)?.value ?? '');
        const shown = block.kind === 'if' ? truth : !truth;
        if (shown) shownRows += 1;
      }
      return {
        kind: block.kind as 'if' | 'unless',
        field: block.field,
        shownRows,
        hiddenRows: input.rows.length - shownRows,
      };
    });
  const repeatBlocks: PreflightRepeat[] = blocks
    .filter((block) => block.kind === 'each')
    .map((block) => {
      const rowCounts = projected.map(
        (row) => splitItems(lookupValue(row, block.field)?.value ?? '').length,
      );
      return {
        field: block.field,
        rowCounts,
        totalItems: rowCounts.reduce((sum, count) => sum + count, 0),
      };
    });
  const ruleChecks = evaluateDataRules(input.rules ?? [], input.columns, input.rows);
  const checks: PreflightCheck[] = [];

  checks.push({
    id: 'parts',
    status: 'ok',
    title: `${input.parts.length} template ${input.parts.length === 1 ? 'part' : 'parts'}`,
    detail: 'Placeholders in the body, headers, footers and notes are merged.',
  });

  const healthSeen = new Set<TemplateHealthCode>();
  for (const code of input.health ?? []) {
    if (healthSeen.has(code)) continue;
    healthSeen.add(code);
    const check = HEALTH_CHECKS[code];
    if (!check) continue;
    checks.push({ ...check, status: 'warn' });
  }

  const mergeFields = input.mergeFields ?? [];
  if (mergeFields.length > 0) {
    checks.push({
      id: 'fields',
      status: 'ok',
      title: `${mergeFields.length} Word merge ${mergeFields.length === 1 ? 'field' : 'fields'} found`,
      detail: 'Word MERGEFIELD fields are merged the same as {{Name}} placeholders.',
      names: mergeFields,
    });
  }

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

  if (branches.length > 0 || repeatBlocks.length > 0) {
    const pieces: string[] = [];
    const names: string[] = [];
    if (branches.length > 0) {
      pieces.push(
        `${branches.length} conditional ${branches.length === 1 ? 'branch' : 'branches'}`,
      );
      for (const branch of branches) {
        names.push(
          `${branch.kind} ${branch.field}: shown in ${branch.shownRows} of ${input.rows.length} rows`,
        );
      }
    }
    if (repeatBlocks.length > 0) {
      pieces.push(
        `${repeatBlocks.length} repeat ${repeatBlocks.length === 1 ? 'block' : 'blocks'}`,
      );
      for (const repeat of repeatBlocks) {
        names.push(
          `each ${repeat.field}: ${repeat.totalItems} ${repeat.totalItems === 1 ? 'item' : 'items'} (${listRowCounts(repeat.rowCounts)})`,
        );
      }
    }
    checks.push({
      id: 'blocks',
      status: 'ok',
      title: pieces.join(', '),
      detail:
        'A conditional branch shows or hides its text for each row. A repeat block makes one copy for each item in the column value.',
      names,
    });
  }

  if (ruleChecks.length > 0) {
    const failedRules = ruleChecks.filter((check) => check.status === 'fail');
    const blocked = failedRules.some((check) => check.level === 'block');
    checks.push({
      id: 'rules',
      status: failedRules.length === 0 ? 'ok' : blocked ? 'block' : 'warn',
      title:
        failedRules.length === 0
          ? `${ruleChecks.length} data ${ruleChecks.length === 1 ? 'rule' : 'rules'} passed`
          : `${failedRules.length} data ${failedRules.length === 1 ? 'rule' : 'rules'} failed`,
      detail:
        failedRules.length === 0
          ? 'Every row meets the rule table.'
          : blocked
            ? 'A rule with level block failed. Fix the rows, or change the rule level.'
            : 'Fix the rows, or merge anyway. The report records each rule check.',
      names: failedRules.map(describeRuleCheck),
    });
  }

  if (unmatched.length > 0) {
    checks.push({
      id: 'unmatched',
      status: 'warn',
      title: `${unmatched.length} without a column`,
      detail: 'Without a manual answer, these fields have no mapped value.',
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
    mergeFields,
    matched,
    unmatched,
    extraColumns,
    emptyValues,
    duplicateFileNames,
    branches,
    repeatBlocks,
    ruleChecks,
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
    ...(report.ruleChecks.length > 0 ? { rules: report.ruleChecks } : {}),
  };
}

/** Why the merge is blocked, in one sentence. Null when it can go ahead. */
export function blockReason(report: PreflightReport): string | null {
  const check = report.checks.find((item) => item.status === 'block');
  if (!check) return null;
  const names = check.names && check.names.length > 0 ? ` ${check.names.join('; ')}.` : '';
  return `${check.title}. ${check.detail}${names}`;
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
    mergeFields: inspection.mergeFields,
    blocks: inspection.blocks,
    health: inspection.health,
    ...input,
  });
}
