import { columnKey } from '../data/mapping';
import { AppError } from '../errors';

/**
 * A data rule table. Each rule checks one data column for every row before
 * the merge. Rules are plain data: there is no script, no eval and no code
 * in a rule. A rule that names a bad field is rejected when it is read.
 */

export const MAX_DATA_RULES = 100;
export const MAX_RULE_COLUMN_LENGTH = 200;
export const MAX_RULE_PATTERN_LENGTH = 200;
export const MAX_RULE_FAILED_ROWS = 20;

export const DATE_FORMATS = [
  'YYYY-MM-DD',
  'YYYY/MM/DD',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'DD-MM-YYYY',
  'DD.MM.YYYY',
] as const;

export type DateFormat = (typeof DATE_FORMATS)[number];
export type DataRuleKind = 'required' | 'date' | 'number' | 'unique' | 'pattern';
export type DataRuleLevel = 'warn' | 'block';

type RuleBase = {
  /** Data column to check. Matches with no regard to case, spaces or underscores. */
  column: string;
  /** `warn` asks before the merge; `block` stops it. Default: `warn`. */
  level: DataRuleLevel;
};

export type RequiredRule = RuleBase & { kind: 'required' };
export type DateRule = RuleBase & { kind: 'date'; format: DateFormat };
export type NumberRule = RuleBase & { kind: 'number'; min?: number; max?: number };
export type UniqueRule = RuleBase & { kind: 'unique' };
export type PatternRule = RuleBase & { kind: 'pattern'; pattern: string };

export type DataRule = RequiredRule | DateRule | NumberRule | UniqueRule | PatternRule;

/** The result of one rule for one data set. */
export type DataRuleCheck = {
  kind: DataRuleKind;
  column: string;
  level: DataRuleLevel;
  status: 'pass' | 'fail';
  /** Rows that failed the rule. Zero when the rule could not run. */
  failureCount: number;
  /** Up to 20 failing row numbers, from 1. */
  failedRows: number[];
  /** Why the rule could not run, for example a missing column. */
  problem?: string;
  /** Rule settings for the kinds that have them, copied from the rule. */
  format?: DateFormat;
  min?: number;
  max?: number;
  pattern?: string;
};

/** The part of a rule that names it, shared by rules and their checks. */
export type RuleShape = {
  kind: DataRuleKind;
  column: string;
  format?: string;
  min?: number;
  max?: number;
  pattern?: string;
};

const RULE_KINDS = new Set<string>(['required', 'date', 'number', 'unique', 'pattern']);
const RULE_KEYS: Record<DataRuleKind, Set<string>> = {
  required: new Set(['kind', 'column', 'level']),
  date: new Set(['kind', 'column', 'level', 'format']),
  number: new Set(['kind', 'column', 'level', 'min', 'max']),
  unique: new Set(['kind', 'column', 'level']),
  pattern: new Set(['kind', 'column', 'level', 'pattern']),
};
const DATE_FORMAT_SET = new Set<string>(DATE_FORMATS);

const DATE_PATTERNS: Record<DateFormat, { regex: RegExp; order: 'ymd' | 'dmy' | 'mdy' }> = {
  'YYYY-MM-DD': { regex: /^(\d{4})-(\d{2})-(\d{2})$/, order: 'ymd' },
  'YYYY/MM/DD': { regex: /^(\d{4})\/(\d{2})\/(\d{2})$/, order: 'ymd' },
  'DD/MM/YYYY': { regex: /^(\d{2})\/(\d{2})\/(\d{4})$/, order: 'dmy' },
  'MM/DD/YYYY': { regex: /^(\d{2})\/(\d{2})\/(\d{4})$/, order: 'mdy' },
  'DD-MM-YYYY': { regex: /^(\d{2})-(\d{2})-(\d{4})$/, order: 'dmy' },
  'DD.MM.YYYY': { regex: /^(\d{2})\.(\d{2})\.(\d{4})$/, order: 'dmy' },
};

function ruleError(message: string): AppError {
  return new AppError(
    'RULE_INVALID',
    message,
    'Fix the rule table and try again. Each rule needs a kind and a column.',
  );
}

function hasDisallowedControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * True when a pattern can backtrack catastrophically: a quantified group with a
 * quantifier inside it, like `(a+)+`, or a quantified group whose branches can
 * match the same text, like `(a|aa)+`. Both are the common ReDoS shapes and
 * match a data pattern that checks one short cell, so the rule table rejects
 * them when it is read.
 */
function hasNestedQuantifier(pattern: string): boolean {
  const groupWithQuantifier =
    /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+(?:,\d*)?\})(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+(?:,\d*)?\})/;
  if (groupWithQuantifier.test(pattern)) return true;

  // Walk each quantified group and look at its top-level branches.
  for (let index = 0; index < pattern.length; index += 1) {
    if (pattern[index] !== '(') continue;
    let depth = 0;
    let end = -1;
    for (let cursor = index; cursor < pattern.length; cursor += 1) {
      const char = pattern[cursor];
      if (char === '\\') {
        cursor += 1;
        continue;
      }
      if (char === '[') {
        // Skip a character class, where parentheses and bars are literal.
        for (cursor += 1; cursor < pattern.length; cursor += 1) {
          if (pattern[cursor] === '\\') {
            cursor += 1;
            continue;
          }
          if (pattern[cursor] === ']') break;
        }
        continue;
      }
      if (char === '(') depth += 1;
      else if (char === ')') {
        depth -= 1;
        if (depth === 0) {
          end = cursor;
          break;
        }
      }
    }
    if (end === -1) continue;
    const after = pattern.slice(end + 1);
    if (!/^(?:[+*]|\{\d+(?:,\d*)?\})/.test(after)) continue;

    const body = pattern.slice(index + 1, end);
    const branches = splitTopLevel(body);
    if (branches.length < 2) continue;
    for (const branch of branches) {
      for (const other of branches) {
        if (branch === other) continue;
        if (branch && other && branch !== other && other.startsWith(branch)) return true;
      }
    }
  }
  return false;
}

/** Split a group body on `|` characters that are not inside another group or class. */
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inClass = false;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index]!;
    if (char === '\\') {
      current += char + (body[index + 1] ?? '');
      index += 1;
      continue;
    }
    if (inClass) {
      if (char === ']') inClass = false;
      current += char;
      continue;
    }
    if (char === '[') {
      inClass = true;
      current += char;
      continue;
    }
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === '|' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

function readRule(raw: unknown, index: number): DataRule {
  const label = `Rule ${index + 1}`;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw ruleError(`${label} must be an object.`);
  }
  const value = raw as Record<string, unknown>;
  if (typeof value.kind !== 'string' || !RULE_KINDS.has(value.kind)) {
    throw ruleError(`${label} needs a kind: required, date, number, unique or pattern.`);
  }
  const kind = value.kind as DataRuleKind;
  for (const key of Object.keys(value)) {
    if (!RULE_KEYS[kind].has(key)) {
      throw ruleError(`${label} has an unknown field "${key}" for a ${kind} rule.`);
    }
  }

  if (typeof value.column !== 'string') {
    throw ruleError(`${label} needs a "column" name.`);
  }
  const column = value.column.trim();
  if (!column) throw ruleError(`${label} has an empty "column".`);
  if (column.length > MAX_RULE_COLUMN_LENGTH) {
    throw ruleError(`${label} column name is longer than ${MAX_RULE_COLUMN_LENGTH} characters.`);
  }
  if (hasDisallowedControl(column) || /[{}]/.test(column)) {
    throw ruleError(`${label} column name has braces or control characters.`);
  }

  let level: DataRuleLevel = 'warn';
  if (value.level !== undefined) {
    if (value.level !== 'warn' && value.level !== 'block') {
      throw ruleError(`${label} level must be warn or block.`);
    }
    level = value.level;
  }

  switch (kind) {
    case 'required':
    case 'unique':
      return { kind, column, level };
    case 'date': {
      if (typeof value.format !== 'string' || !DATE_FORMAT_SET.has(value.format)) {
        throw ruleError(`${label} date rule needs a format: ${DATE_FORMATS.join(', ')}.`);
      }
      return { kind, column, level, format: value.format as DateFormat };
    }
    case 'number': {
      const min = value.min;
      const max = value.max;
      if (min !== undefined && (typeof min !== 'number' || !Number.isFinite(min))) {
        throw ruleError(`${label} min must be a finite number.`);
      }
      if (max !== undefined && (typeof max !== 'number' || !Number.isFinite(max))) {
        throw ruleError(`${label} max must be a finite number.`);
      }
      if (typeof min === 'number' && typeof max === 'number' && min > max) {
        throw ruleError(`${label} min is larger than max.`);
      }
      return {
        kind,
        column,
        level,
        ...(typeof min === 'number' ? { min } : {}),
        ...(typeof max === 'number' ? { max } : {}),
      };
    }
    case 'pattern': {
      if (typeof value.pattern !== 'string') {
        throw ruleError(`${label} pattern rule needs a "pattern" text.`);
      }
      if (value.pattern.length === 0) {
        throw ruleError(`${label} has an empty "pattern".`);
      }
      if (value.pattern.length > MAX_RULE_PATTERN_LENGTH) {
        throw ruleError(`${label} pattern is longer than ${MAX_RULE_PATTERN_LENGTH} characters.`);
      }
      if (hasNestedQuantifier(value.pattern)) {
        throw ruleError(`${label} pattern repeats a group that already has a repeat.`);
      }
      try {
        new RegExp(value.pattern);
      } catch {
        throw ruleError(`${label} pattern is not a valid regular expression.`);
      }
      return { kind, column, level, pattern: value.pattern };
    }
  }
}

/** Check a rule list. Throws AppError('RULE_INVALID') on a bad rule. */
export function validateDataRules(raw: unknown): DataRule[] {
  if (!Array.isArray(raw)) {
    throw ruleError('The rule table must be a list of rules.');
  }
  if (raw.length > MAX_DATA_RULES) {
    throw ruleError(`The rule table has more than ${MAX_DATA_RULES} rules.`);
  }
  return raw.map((item, index) => readRule(item, index));
}

/** Read the rule table from text. Empty text means no rules. */
export function parseRuleList(text: string): DataRule[] {
  if (!text.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AppError(
      'RULE_INVALID',
      'The rule table is not valid JSON.',
      'Use a JSON list of rules, for example [{"kind": "required", "column": "ClientName"}].',
    );
  }
  return validateDataRules(parsed);
}

/** One line that names a rule, for example `date Date (YYYY-MM-DD)`. */
export function describeRule(rule: RuleShape): string {
  switch (rule.kind) {
    case 'required':
      return `required ${rule.column}`;
    case 'unique':
      return `unique ${rule.column}`;
    case 'date':
      return `date ${rule.column}${rule.format ? ` (${rule.format})` : ''}`;
    case 'pattern':
      return `pattern ${rule.column}${rule.pattern ? ` (${rule.pattern})` : ''}`;
    case 'number': {
      const limits: string[] = [];
      if (rule.min !== undefined) limits.push(`min ${rule.min}`);
      if (rule.max !== undefined) limits.push(`max ${rule.max}`);
      return `number ${rule.column}${limits.length > 0 ? ` (${limits.join(', ')})` : ''}`;
    }
  }
}

/** One line for a failed rule check, with the count and a few row numbers. */
export function describeRuleCheck(check: DataRuleCheck): string {
  const name = describeRule(check);
  if (check.problem) return `${name}: ${check.problem}`;
  const rows = check.failedRows.map((row) => `row ${row}`).join(', ');
  const more =
    check.failureCount > check.failedRows.length
      ? `, and ${check.failureCount - check.failedRows.length} more`
      : '';
  return `${name}: ${check.failureCount} ${check.failureCount === 1 ? 'row fails' : 'rows fail'} (${rows}${more})`;
}

function isValidDate(value: string, format: DateFormat): boolean {
  const pattern = DATE_PATTERNS[format];
  const match = pattern.regex.exec(value);
  if (!match) return false;
  const first = Number(match[1]);
  const second = Number(match[2]);
  const third = Number(match[3]);
  let year: number;
  let month: number;
  let day: number;
  if (pattern.order === 'ymd') {
    year = first;
    month = second;
    day = third;
  } else if (pattern.order === 'dmy') {
    day = first;
    month = second;
    year = third;
  } else {
    month = first;
    day = second;
    year = third;
  }
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  // `Date.UTC` maps years 0-99 to 1900-1999, so the year is set explicitly.
  // That keeps a real date such as 0050-03-01 valid instead of shifting it.
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function parseNumber(value: string): number | null {
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function rowPasses(rule: DataRule, rawValue: string): boolean {
  const value = rawValue.trim();
  // Only the required rule looks at empty cells. The other rules skip them.
  if (rule.kind === 'required') return value !== '';
  if (value === '') return true;

  switch (rule.kind) {
    case 'date':
      return isValidDate(value, rule.format);
    case 'number': {
      const number = parseNumber(value);
      if (number === null) return false;
      if (rule.min !== undefined && number < rule.min) return false;
      if (rule.max !== undefined && number > rule.max) return false;
      return true;
    }
    case 'pattern':
      try {
        return new RegExp(rule.pattern).test(value);
      } catch {
        return false;
      }
    case 'unique':
      return true;
  }
}

function findColumn(columns: string[], ruleColumn: string): string | null {
  if (columns.includes(ruleColumn)) return ruleColumn;
  const wanted = columnKey(ruleColumn);
  for (const column of columns) {
    if (columnKey(column) === wanted) return column;
  }
  return null;
}

/**
 * Run every rule over every row. Pure and deterministic. A rule whose column
 * is not in the data fails with a `problem`. Unique rules fail on each row
 * after the first row with the same value.
 */
export function evaluateDataRules(
  rules: DataRule[],
  columns: string[],
  rows: Record<string, string>[],
): DataRuleCheck[] {
  return rules.map((rule) => {
    const spec: Pick<DataRuleCheck, 'format' | 'min' | 'max' | 'pattern'> = {};
    if (rule.kind === 'date') spec.format = rule.format;
    else if (rule.kind === 'number') {
      if (rule.min !== undefined) spec.min = rule.min;
      if (rule.max !== undefined) spec.max = rule.max;
    } else if (rule.kind === 'pattern') spec.pattern = rule.pattern;

    const base = { kind: rule.kind, column: rule.column, level: rule.level, ...spec };
    const column = findColumn(columns, rule.column);
    if (!column) {
      return {
        ...base,
        status: 'fail' as const,
        failureCount: 0,
        failedRows: [],
        problem: `column "${rule.column}" is not in the data`,
      };
    }

    const failedRows: number[] = [];
    let failureCount = 0;
    const seen = new Set<string>();

    rows.forEach((row, index) => {
      const value = row[column] ?? '';
      let ok = rowPasses(rule, value);
      if (rule.kind === 'unique') {
        const key = value.trim();
        if (key === '') {
          ok = true;
        } else if (seen.has(key)) {
          ok = false;
        } else {
          seen.add(key);
        }
      }
      if (ok) return;
      failureCount += 1;
      if (failedRows.length < MAX_RULE_FAILED_ROWS) failedRows.push(index + 1);
    });

    return {
      ...base,
      status: failureCount === 0 ? 'pass' : 'fail',
      failureCount,
      failedRows,
    };
  });
}
