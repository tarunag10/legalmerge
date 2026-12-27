import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import {
  DATE_FORMATS,
  MAX_DATA_RULES,
  MAX_RULE_FAILED_ROWS,
  describeRule,
  describeRuleCheck,
  evaluateDataRules,
  parseRuleList,
  validateDataRules,
  type DataRule,
} from './rules';

const COLUMNS = ['ClientName', 'Date', 'Amount', 'Reference'];

const ROWS = [
  { ClientName: 'Ada', Date: '2026-12-31', Amount: '10', Reference: 'A-1' },
  { ClientName: '', Date: '2026-02-30', Amount: 'abc', Reference: 'A-1' },
  { ClientName: 'Cy', Date: '', Amount: '', Reference: 'C-3' },
];

function rule(overrides: Record<string, unknown>): DataRule {
  return validateDataRules([overrides])[0] as DataRule;
}

function invalid(raw: unknown, detail: string): void {
  expect(() => validateDataRules(raw)).toThrowError(AppError);
  try {
    validateDataRules(raw);
  } catch (error) {
    const appError = error as AppError;
    expect(appError.code).toBe('RULE_INVALID');
    expect(appError.message).toContain(detail);
    expect(appError.hint).not.toBe('');
  }
}

describe('validateDataRules', () => {
  it('accepts each rule kind and defaults level to warn', () => {
    const rules = validateDataRules([
      { kind: 'required', column: ' ClientName ' },
      { kind: 'date', column: 'Date', format: 'YYYY-MM-DD' },
      { kind: 'number', column: 'Amount', min: 0, max: 100, level: 'block' },
      { kind: 'unique', column: 'Reference' },
      { kind: 'pattern', column: 'Reference', pattern: '^[A-Z]-\\d$' },
    ]);

    expect(rules[0]).toEqual({ kind: 'required', column: 'ClientName', level: 'warn' });
    expect(rules[1]).toEqual({
      kind: 'date',
      column: 'Date',
      level: 'warn',
      format: 'YYYY-MM-DD',
    });
    expect(rules[2]).toEqual({
      kind: 'number',
      column: 'Amount',
      level: 'block',
      min: 0,
      max: 100,
    });
    expect(rules[3]).toEqual({ kind: 'unique', column: 'Reference', level: 'warn' });
    expect(rules[4]).toEqual({
      kind: 'pattern',
      column: 'Reference',
      level: 'warn',
      pattern: '^[A-Z]-\\d$',
    });
  });

  it('accepts an empty list and every date format', () => {
    expect(validateDataRules([])).toEqual([]);
    for (const format of DATE_FORMATS) {
      expect(validateDataRules([{ kind: 'date', column: 'Date', format }])[0]).toMatchObject({
        format,
      });
    }
  });

  it('rejects a rule table that is not a list or is too long', () => {
    invalid('rules', 'list of rules');
    invalid({ kind: 'required', column: 'A' }, 'list of rules');
    invalid(
      Array.from({ length: MAX_DATA_RULES + 1 }, () => ({ kind: 'required', column: 'A' })),
      `more than ${MAX_DATA_RULES}`,
    );
  });

  const invalidCases: [string, unknown, string][] = [
    ['a rule that is not an object', ['x'], 'Rule 1 must be an object'],
    ['an unknown kind', [{ kind: 'formula', column: 'A' }], 'needs a kind'],
    ['a missing column', [{ kind: 'required' }], '"column" name'],
    ['an empty column', [{ kind: 'required', column: '  ' }], 'empty "column"'],
    ['a too-long column', [{ kind: 'required', column: 'x'.repeat(201) }], 'longer than 200'],
    ['braces in a column', [{ kind: 'required', column: '{{A}}' }], 'braces or control'],
    ['a bad level', [{ kind: 'required', column: 'A', level: 'error' }], 'warn or block'],
    ['an unknown field', [{ kind: 'required', column: 'A', regex: 'x' }], 'unknown field'],
    ['a date with no format', [{ kind: 'date', column: 'A' }], 'needs a format'],
    [
      'a date with a bad format',
      [{ kind: 'date', column: 'A', format: 'MM-DD' }],
      'needs a format',
    ],
    ['a number min that is text', [{ kind: 'number', column: 'A', min: '0' }], 'finite number'],
    [
      'a number max that is infinite',
      [{ kind: 'number', column: 'A', max: null }],
      'finite number',
    ],
    [
      'a number with min over max',
      [{ kind: 'number', column: 'A', min: 5, max: 1 }],
      'min is larger',
    ],
    ['a pattern that is missing', [{ kind: 'pattern', column: 'A' }], 'needs a "pattern"'],
    ['an empty pattern', [{ kind: 'pattern', column: 'A', pattern: '' }], 'empty "pattern"'],
    [
      'a too-long pattern',
      [{ kind: 'pattern', column: 'A', pattern: 'x'.repeat(201) }],
      'longer than 200',
    ],
    ['a broken pattern', [{ kind: 'pattern', column: 'A', pattern: '(' }], 'not a valid'],
    [
      'a nested quantifier pattern',
      [{ kind: 'pattern', column: 'A', pattern: '^(a+)+$' }],
      'repeats a group',
    ],
    [
      'a repeated overlap pattern',
      [{ kind: 'pattern', column: 'A', pattern: '^(a|aa)+$' }],
      'repeats a group',
    ],
  ];

  for (const [label, raw, detail] of invalidCases) {
    it(`rejects ${label}`, () => invalid(raw, detail));
  }

  it('accepts a repeated group with distinct branches', () => {
    for (const pattern of ['^(a|b)+$', '^(?:ab|cd)+$', '^[A-Z]-\\d$']) {
      expect(validateDataRules([{ kind: 'pattern', column: 'A', pattern }])[0]).toMatchObject({
        kind: 'pattern',
        pattern,
      });
    }
  });
});

describe('parseRuleList', () => {
  it('reads an empty table as no rules', () => {
    expect(parseRuleList('')).toEqual([]);
    expect(parseRuleList('  \n ')).toEqual([]);
    expect(parseRuleList('[]')).toEqual([]);
  });

  it('reads a JSON list and explains bad JSON', () => {
    expect(parseRuleList('[{"kind":"unique","column":"Reference"}]')).toEqual([
      { kind: 'unique', column: 'Reference', level: 'warn' },
    ]);
    expect(() => parseRuleList('{oops')).toThrowError(/not valid JSON/);
  });
});

describe('evaluateDataRules', () => {
  it('checks each rule kind and lists the failing rows', () => {
    const checks = evaluateDataRules(
      [
        rule({ kind: 'required', column: 'ClientName' }),
        rule({ kind: 'date', column: 'Date', format: 'YYYY-MM-DD' }),
        rule({ kind: 'number', column: 'Amount', min: 0, max: 100 }),
        rule({ kind: 'unique', column: 'Reference' }),
        rule({ kind: 'pattern', column: 'Reference', pattern: '^[A-Z]-1$' }),
      ],
      COLUMNS,
      ROWS,
    );

    expect(checks).toEqual([
      {
        kind: 'required',
        column: 'ClientName',
        level: 'warn',
        status: 'fail',
        failureCount: 1,
        failedRows: [2],
      },
      {
        kind: 'date',
        column: 'Date',
        level: 'warn',
        format: 'YYYY-MM-DD',
        status: 'fail',
        failureCount: 1,
        failedRows: [2],
      },
      {
        kind: 'number',
        column: 'Amount',
        level: 'warn',
        min: 0,
        max: 100,
        status: 'fail',
        failureCount: 1,
        failedRows: [2],
      },
      {
        kind: 'unique',
        column: 'Reference',
        level: 'warn',
        status: 'fail',
        failureCount: 1,
        failedRows: [2],
      },
      {
        kind: 'pattern',
        column: 'Reference',
        level: 'warn',
        pattern: '^[A-Z]-1$',
        status: 'fail',
        failureCount: 1,
        failedRows: [3],
      },
    ]);
  });

  it('skips empty cells for every rule except required', () => {
    const checks = evaluateDataRules(
      [
        rule({ kind: 'date', column: 'Date', format: 'YYYY-MM-DD' }),
        rule({ kind: 'number', column: 'Amount', max: -1 }),
        rule({ kind: 'unique', column: 'ClientName' }),
        rule({ kind: 'pattern', column: 'Reference', pattern: '^X' }),
      ],
      COLUMNS,
      [
        { ClientName: '', Date: '', Amount: '', Reference: '' },
        { ClientName: ' ', Date: '  ', Amount: ' ', Reference: ' ' },
      ],
    );

    expect(checks.every((check) => check.status === 'pass')).toBe(true);
  });

  it('accepts every supported date format and rejects an impossible date', () => {
    const good: [string, string][] = [
      ['YYYY-MM-DD', '2026-02-28'],
      ['YYYY/MM/DD', '2024/02/29'],
      ['DD/MM/YYYY', '28/02/2026'],
      ['MM/DD/YYYY', '02/28/2026'],
      ['DD-MM-YYYY', '28-02-2026'],
      ['DD.MM.YYYY', '28.02.2026'],
    ];
    for (const [format, value] of good) {
      const check = evaluateDataRules([rule({ kind: 'date', column: 'Date', format })], COLUMNS, [
        { Date: value },
      ])[0];
      expect(check?.status).toBe('pass');
    }

    const bad: [string, string][] = [
      ['YYYY-MM-DD', '2026-2-28'],
      ['YYYY-MM-DD', '2026-13-01'],
      ['YYYY-MM-DD', '2023-02-29'],
      ['DD/MM/YYYY', '2026-02-28'],
      ['DD/MM/YYYY', '31/04/2026'],
      ['MM/DD/YYYY', '13/01/2026'],
    ];
    for (const [format, value] of bad) {
      const check = evaluateDataRules([rule({ kind: 'date', column: 'Date', format })], COLUMNS, [
        { Date: value },
      ])[0];
      expect(check?.status, `${format} ${value}`).toBe('fail');
    }

    // Years below 100 are real years when written with four digits. Date.UTC
    // would shift 0050 to 1950 and wrongly reject the row.
    for (const value of ['0050-03-01', '0001-01-01', '0099-12-31']) {
      const check = evaluateDataRules(
        [rule({ kind: 'date', column: 'Date', format: 'YYYY-MM-DD' })],
        COLUMNS,
        [{ Date: value }],
      )[0];
      expect(check?.status, value).toBe('pass');
    }
  });

  it('checks number bounds inclusively and rejects text numbers', () => {
    const checkRule = rule({ kind: 'number', column: 'Amount', min: -5, max: 10 });
    const run = (value: string) =>
      evaluateDataRules([checkRule], COLUMNS, [{ Amount: value }])[0]?.status;

    expect(run('-5')).toBe('pass');
    expect(run('10')).toBe('pass');
    expect(run('10.0')).toBe('pass');
    expect(run('10.01')).toBe('fail');
    expect(run('-5.1')).toBe('fail');
    expect(run('1,000')).toBe('fail');
    expect(run('1e3')).toBe('fail');
    expect(run('ten')).toBe('fail');
  });

  it('matches a column with no regard to case, spaces or underscores', () => {
    const check = evaluateDataRules(
      [rule({ kind: 'required', column: 'client_name' })],
      ['Client Name'],
      [{ 'Client Name': 'Ada' }],
    )[0];

    expect(check?.status).toBe('pass');
    expect(check?.column).toBe('client_name');
  });

  it('fails a rule whose column is not in the data', () => {
    const check = evaluateDataRules(
      [rule({ kind: 'required', column: 'Ghost' })],
      COLUMNS,
      ROWS,
    )[0];

    expect(check).toEqual({
      kind: 'required',
      column: 'Ghost',
      level: 'warn',
      status: 'fail',
      failureCount: 0,
      failedRows: [],
      problem: 'column "Ghost" is not in the data',
    });
  });

  it('caps the listed failing rows but keeps the full count', () => {
    const rows = Array.from({ length: MAX_RULE_FAILED_ROWS + 5 }, () => ({ ClientName: '' }));
    const check = evaluateDataRules(
      [rule({ kind: 'required', column: 'ClientName', level: 'block' })],
      ['ClientName'],
      rows,
    )[0];

    expect(check?.failureCount).toBe(MAX_RULE_FAILED_ROWS + 5);
    expect(check?.failedRows).toHaveLength(MAX_RULE_FAILED_ROWS);
    expect(check?.failedRows[0]).toBe(1);
    expect(check?.level).toBe('block');
  });

  it('keeps the rule order and does not change the rows', () => {
    const rows = ROWS.map((row) => ({ ...row }));
    const before = JSON.stringify(rows);
    evaluateDataRules(
      [
        rule({ kind: 'required', column: 'ClientName' }),
        rule({ kind: 'unique', column: 'Reference' }),
      ],
      COLUMNS,
      rows,
    );
    expect(JSON.stringify(rows)).toBe(before);
  });
});

describe('describeRule and describeRuleCheck', () => {
  it('names each rule kind', () => {
    expect(describeRule(rule({ kind: 'required', column: 'A' }))).toBe('required A');
    expect(describeRule(rule({ kind: 'unique', column: 'A' }))).toBe('unique A');
    expect(describeRule(rule({ kind: 'date', column: 'A', format: 'DD/MM/YYYY' }))).toBe(
      'date A (DD/MM/YYYY)',
    );
    expect(describeRule(rule({ kind: 'number', column: 'A', min: 0 }))).toBe('number A (min 0)');
    expect(describeRule(rule({ kind: 'number', column: 'A' }))).toBe('number A');
    expect(describeRule(rule({ kind: 'pattern', column: 'A', pattern: '^x$' }))).toBe(
      'pattern A (^x$)',
    );
  });

  it('describes a failed check with counts and rows', () => {
    expect(
      describeRuleCheck({
        kind: 'required',
        column: 'A',
        level: 'warn',
        status: 'fail',
        failureCount: 1,
        failedRows: [3],
      }),
    ).toBe('required A: 1 row fails (row 3)');
    expect(
      describeRuleCheck({
        kind: 'required',
        column: 'A',
        level: 'warn',
        status: 'fail',
        failureCount: 2,
        failedRows: [1, 2],
      }),
    ).toBe('required A: 2 rows fail (row 1, row 2)');
    expect(
      describeRuleCheck({
        kind: 'unique',
        column: 'A',
        level: 'warn',
        status: 'fail',
        failureCount: 5,
        failedRows: [2, 3],
      }),
    ).toBe('unique A: 5 rows fail (row 2, row 3, and 3 more)');
    expect(
      describeRuleCheck({
        kind: 'required',
        column: 'Ghost',
        level: 'warn',
        status: 'fail',
        failureCount: 0,
        failedRows: [],
        problem: 'column "Ghost" is not in the data',
      }),
    ).toBe('required Ghost: column "Ghost" is not in the data');
  });
});
