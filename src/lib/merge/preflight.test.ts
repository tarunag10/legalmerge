import { describe, expect, it } from 'vitest';
import { buildDocx, docXml, headerXml, para, run } from '../docx/__fixtures__/docxBuilder';
import {
  blockReason,
  buildPreflight,
  buildPreflightReport,
  toReportPreflight,
  type PreflightInput,
} from './preflight';

const ROWS = [
  { ClientName: 'Ada', CaseNumber: 'A-1' },
  { ClientName: 'Bob', CaseNumber: 'B-2' },
];

function input(overrides: Partial<PreflightInput> = {}): PreflightInput {
  return {
    parts: ['word/document.xml'],
    placeholders: ['ClientName', 'CaseNumber'],
    columns: ['ClientName', 'CaseNumber'],
    rows: ROWS,
    fileNamePattern: '{{ClientName}}',
    ...overrides,
  };
}

describe('buildPreflightReport', () => {
  it('is ready to merge when every placeholder has a column', () => {
    const report = buildPreflightReport(input());

    expect(report.status).toBe('ok');
    expect(report.canMerge).toBe(true);
    expect(report.needsConfirm).toBe(false);
    expect(report.matched).toEqual(['ClientName', 'CaseNumber']);
    expect(report.unmatched).toEqual([]);
    expect(report.rowCount).toBe(2);
    expect(report.checks.map((check) => check.id)).toContain('parts');
  });

  it('asks first when a placeholder has no column', () => {
    const report = buildPreflightReport(input({ columns: ['ClientName'] }));

    expect(report.status).toBe('warn');
    expect(report.canMerge).toBe(true);
    expect(report.needsConfirm).toBe(true);
    expect(report.unmatched).toEqual(['CaseNumber']);

    const check = report.checks.find((item) => item.id === 'unmatched');
    expect(check?.status).toBe('warn');
    expect(check?.names).toEqual(['CaseNumber']);
  });

  it('matches column names without regard to case or spaces', () => {
    const report = buildPreflightReport(
      input({
        placeholders: [' clientname '],
        columns: ['ClientName'],
        rows: [{ ClientName: 'Ada' }],
      }),
    );

    expect(report.unmatched).toEqual([]);
    expect(report.matched).toEqual([' clientname ']);
  });

  it('matches a column with spaces or underscores', () => {
    const report = buildPreflightReport(
      input({
        placeholders: ['ClientName'],
        columns: ['Client Name'],
        rows: [{ 'Client Name': 'Ada' }],
      }),
    );

    expect(report.unmatched).toEqual([]);
    expect(report.extraColumns).toEqual([]);
    expect(report.mapping).toEqual([
      { placeholder: 'ClientName', column: 'Client Name', source: 'auto' },
    ]);
  });

  it('uses a manual pick and counts its empty values', () => {
    const report = buildPreflightReport(
      input({
        placeholders: ['ClientName'],
        columns: ['Name', 'Full Name'],
        rows: [
          { Name: 'Ada', 'Full Name': '' },
          { Name: 'Bob', 'Full Name': 'Bob B' },
        ],
        mapping: { ClientName: 'Full Name' },
      }),
    );

    expect(report.mapping).toEqual([
      { placeholder: 'ClientName', column: 'Full Name', source: 'manual' },
    ]);
    expect(report.unmatched).toEqual([]);
    expect(report.emptyValues).toEqual([{ name: 'ClientName', emptyCount: 1 }]);
    expect(report.extraColumns).toEqual(['Name']);
  });

  it('asks first when a manual pick is cleared', () => {
    const report = buildPreflightReport(
      input({ placeholders: ['ClientName'], mapping: { ClientName: null } }),
    );

    expect(report.mapping).toEqual([{ placeholder: 'ClientName', column: null, source: 'none' }]);
    expect(report.unmatched).toEqual(['ClientName']);
    expect(report.status).toBe('warn');
  });

  it('blocks a template with no placeholders', () => {
    const report = buildPreflightReport(input({ placeholders: [] }));

    expect(report.status).toBe('block');
    expect(report.canMerge).toBe(false);
    expect(report.needsConfirm).toBe(false);
    expect(report.checks.find((item) => item.id === 'placeholders')?.status).toBe('block');
  });

  it('counts empty values for each matched placeholder', () => {
    const report = buildPreflightReport(
      input({
        rows: [
          { ClientName: 'Ada', CaseNumber: '' },
          { ClientName: 'Bob', CaseNumber: 'B-2' },
          { ClientName: '', CaseNumber: '' },
        ],
      }),
    );

    expect(report.status).toBe('warn');
    expect(report.emptyValues).toEqual([
      { name: 'ClientName', emptyCount: 1 },
      { name: 'CaseNumber', emptyCount: 2 },
    ]);
  });

  it('lists extra columns without a warning', () => {
    const report = buildPreflightReport(input({ columns: ['ClientName', 'CaseNumber', 'Notes'] }));

    expect(report.status).toBe('ok');
    expect(report.extraColumns).toEqual(['Notes']);
    expect(report.checks.find((item) => item.id === 'extra')?.status).toBe('ok');
  });

  it('warns about repeated output file names', () => {
    const report = buildPreflightReport(
      input({
        rows: [
          { ClientName: 'Ada', CaseNumber: 'A-1' },
          { ClientName: 'Ada', CaseNumber: 'A-2' },
        ],
      }),
    );

    expect(report.status).toBe('warn');
    expect(report.duplicateFileNames).toEqual(['Ada.docx']);
  });

  it('reports a red check as a block even with other warnings', () => {
    const report = buildPreflightReport(input({ placeholders: [], columns: ['ClientName'] }));

    expect(report.status).toBe('block');
  });

  it('lists conditional branches with row counts and repeat blocks with item counts', () => {
    const report = buildPreflightReport(
      input({
        placeholders: ['ClientName', 'Signed', 'Draft', 'Items'],
        columns: ['ClientName', 'Signed', 'Draft', 'Items'],
        rows: [
          { ClientName: 'Ada', Signed: 'yes', Draft: 'no', Items: 'A; B' },
          { ClientName: 'Bob', Signed: '', Draft: '', Items: '' },
          { ClientName: 'Cy', Signed: 'no', Draft: 'yes', Items: 'C' },
        ],
        blocks: [
          { kind: 'if', field: 'Signed' },
          { kind: 'unless', field: 'Draft' },
          { kind: 'each', field: 'Items' },
        ],
      }),
    );

    expect(report.status).toBe('warn');
    expect(report.branches).toEqual([
      { kind: 'if', field: 'Signed', shownRows: 1, hiddenRows: 2 },
      { kind: 'unless', field: 'Draft', shownRows: 2, hiddenRows: 1 },
    ]);
    expect(report.repeatBlocks).toEqual([{ field: 'Items', rowCounts: [2, 0, 1], totalItems: 3 }]);

    const check = report.checks.find((item) => item.id === 'blocks');
    expect(check?.status).toBe('ok');
    expect(check?.title).toBe('2 conditional branches, 1 repeat block');
    expect(check?.names).toEqual([
      'if Signed: shown in 1 of 3 rows',
      'unless Draft: shown in 2 of 3 rows',
      'each Items: 3 items (row 1: 2, row 2: 0, row 3: 1)',
    ]);
  });

  it('caps the listed row counts for a long data set', () => {
    const rows = Array.from({ length: 23 }, (_, index) => ({ Items: index === 0 ? 'A; B' : '' }));
    const report = buildPreflightReport(
      input({
        placeholders: ['Items'],
        columns: ['Items'],
        rows,
        blocks: [{ kind: 'each', field: 'Items' }],
      }),
    );

    expect(report.repeatBlocks[0]?.rowCounts).toHaveLength(23);
    expect(report.repeatBlocks[0]?.totalItems).toBe(2);
    const check = report.checks.find((item) => item.id === 'blocks');
    expect(check?.names?.[0]).toContain('and 3 more rows');
  });

  it('uses manual column mapping for block counts', () => {
    const report = buildPreflightReport(
      input({
        placeholders: ['Signed', 'Items'],
        columns: ['Signature', 'Services'],
        rows: [
          { Signature: 'yes', Services: 'A; B' },
          { Signature: 'no', Services: '' },
        ],
        mapping: { Signed: 'Signature', Items: 'Services' },
        blocks: [
          { kind: 'if', field: 'Signed' },
          { kind: 'each', field: 'Items' },
        ],
      }),
    );

    expect(report.branches).toEqual([{ kind: 'if', field: 'Signed', shownRows: 1, hiddenRows: 1 }]);
    expect(report.repeatBlocks).toEqual([{ field: 'Items', rowCounts: [2, 0], totalItems: 2 }]);
  });

  it('passes a rule table when every row meets the rules', () => {
    const report = buildPreflightReport(
      input({
        rules: [
          { kind: 'required', column: 'ClientName', level: 'warn' },
          { kind: 'unique', column: 'CaseNumber', level: 'warn' },
        ],
      }),
    );

    expect(report.status).toBe('ok');
    expect(report.ruleChecks).toHaveLength(2);
    expect(report.ruleChecks.every((check) => check.status === 'pass')).toBe(true);
    const check = report.checks.find((item) => item.id === 'rules');
    expect(check?.status).toBe('ok');
    expect(check?.title).toBe('2 data rules passed');
  });

  it('warns when a warn rule fails and lists the failing rows', () => {
    const report = buildPreflightReport(
      input({
        rules: [{ kind: 'required', column: 'CaseNumber', level: 'warn' }],
        rows: [
          { ClientName: 'Ada', CaseNumber: 'A-1' },
          { ClientName: 'Bob', CaseNumber: ' ' },
        ],
      }),
    );

    expect(report.status).toBe('warn');
    expect(report.canMerge).toBe(true);
    expect(report.needsConfirm).toBe(true);
    const check = report.checks.find((item) => item.id === 'rules');
    expect(check?.status).toBe('warn');
    expect(check?.title).toBe('1 data rule failed');
    expect(check?.names).toEqual(['required CaseNumber: 1 row fails (row 2)']);
  });

  it('blocks the merge when a block rule fails', () => {
    const report = buildPreflightReport(
      input({
        rows: [{ ClientName: '', CaseNumber: 'A-1' }],
        rules: [
          { kind: 'required', column: 'ClientName', level: 'block' },
          { kind: 'unique', column: 'CaseNumber', level: 'warn' },
        ],
      }),
    );

    expect(report.status).toBe('block');
    expect(report.canMerge).toBe(false);
    expect(report.checks.find((item) => item.id === 'rules')?.status).toBe('block');
    expect(blockReason(report)).toContain('1 data rule failed');
  });

  it('fails a rule whose column is not in the data', () => {
    const report = buildPreflightReport(
      input({ rules: [{ kind: 'number', column: 'Ghost', min: 0, level: 'warn' }] }),
    );

    expect(report.status).toBe('warn');
    expect(report.ruleChecks[0]).toMatchObject({
      status: 'fail',
      failureCount: 0,
      problem: 'column "Ghost" is not in the data',
    });
  });

  it('has no rule check when the template has no rules', () => {
    const report = buildPreflightReport(input());

    expect(report.ruleChecks).toEqual([]);
    expect(report.checks.map((check) => check.id)).not.toContain('rules');
  });

  it('has no block check when the template has no blocks', () => {
    const report = buildPreflightReport(input());

    expect(report.branches).toEqual([]);
    expect(report.repeatBlocks).toEqual([]);
    expect(report.checks.map((check) => check.id)).not.toContain('blocks');
  });

  it('adds one amber health warning for each finding without blocking', () => {
    const report = buildPreflightReport(
      input({ health: ['tracked-changes', 'comments', 'tracked-changes'] }),
    );

    expect(report.status).toBe('warn');
    expect(report.canMerge).toBe(true);
    expect(report.needsConfirm).toBe(true);
    const healthChecks = report.checks.filter((check) => check.id.startsWith('health-'));
    expect(healthChecks.map((check) => check.id)).toEqual(['health-tracked', 'health-comments']);
    expect(healthChecks.every((check) => check.status === 'warn')).toBe(true);
    expect(healthChecks[0]).toMatchObject({
      title: 'Tracked changes in template',
      detail:
        'Inserted text is merged. Deleted text stays as it is and is not merged. Accept or reject changes in Word first.',
    });
  });

  it('has no health check when the template has no findings', () => {
    const ids = buildPreflightReport(input()).checks.map((check) => check.id);

    expect(ids.some((id) => id.startsWith('health-'))).toBe(false);
  });
});

describe('toReportPreflight', () => {
  it('keeps the warnings and drops the green checks', () => {
    const report = buildPreflightReport(input({ columns: ['ClientName'] }));
    const saved = toReportPreflight(report);

    expect(saved.status).toBe('warn');
    expect(saved.warnings).toHaveLength(1);
    expect(saved.warnings[0]).toMatchObject({
      id: 'unmatched',
      title: '1 without a column',
      names: ['CaseNumber'],
    });
  });

  it('has no warnings when the check is clean', () => {
    expect(toReportPreflight(buildPreflightReport(input()))).toEqual({
      status: 'ok',
      warnings: [],
    });
  });

  it('records template health warnings in the report preflight', () => {
    const saved = toReportPreflight(
      buildPreflightReport(input({ health: ['tracked-changes', 'merge-fields'] })),
    );

    expect(saved.status).toBe('warn');
    expect(saved.warnings.map((warning) => warning.id)).toEqual([
      'health-tracked',
      'health-fields',
    ]);
    expect(saved.warnings[0]?.detail).toContain('Deleted text stays as it is');
  });

  it('records every rule check in the report preflight, pass or fail', () => {
    const report = buildPreflightReport(
      input({
        rules: [
          { kind: 'required', column: 'ClientName', level: 'warn' },
          { kind: 'unique', column: 'CaseNumber', level: 'block' },
        ],
        rows: [
          { ClientName: 'Ada', CaseNumber: 'A-1' },
          { ClientName: 'Bob', CaseNumber: 'A-1' },
        ],
      }),
    );
    const saved = toReportPreflight(report);

    expect(saved.status).toBe('block');
    expect(saved.rules).toEqual([
      {
        kind: 'required',
        column: 'ClientName',
        level: 'warn',
        status: 'pass',
        failureCount: 0,
        failedRows: [],
      },
      {
        kind: 'unique',
        column: 'CaseNumber',
        level: 'block',
        status: 'fail',
        failureCount: 1,
        failedRows: [2],
      },
    ]);
    expect(saved.warnings.map((warning) => warning.id)).not.toContain('rules');
  });
});

describe('blockReason', () => {
  it('says why the merge is blocked', () => {
    const reason = blockReason(buildPreflightReport(input({ placeholders: [] })));

    expect(reason).toContain('No placeholders found');
    expect(reason).toContain('Add {{placeholders}}');
  });

  it('is null when the merge can go ahead', () => {
    expect(blockReason(buildPreflightReport(input()))).toBeNull();
    expect(blockReason(buildPreflightReport(input({ columns: ['ClientName'] })))).toBeNull();
  });
});

describe('buildPreflight', () => {
  it('reads the parts and placeholders from the template', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}'))),
      'word/header1.xml': headerXml(para(run('{{Case}}'))),
    });

    const report = await buildPreflight(template, {
      columns: ['Name'],
      rows: [{ Name: 'Ada' }],
      fileNamePattern: '{{Name}}',
    });

    expect(report.parts).toContain('word/document.xml');
    expect(report.parts).toContain('word/header1.xml');
    expect(report.placeholders).toEqual(['Name', 'Case']);
    expect(report.unmatched).toEqual(['Case']);
    expect(report.status).toBe('warn');
    expect(report.checks.some((check) => check.id.startsWith('health-'))).toBe(false);
  });

  it('adds health checks from tracked changes and comments in the template', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(
        para('<w:ins w:id="1" w:author="Ada"><w:r><w:t>Dear {{Name}}</w:t></w:r></w:ins>'),
      ),
      'word/comments.xml':
        '<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="1" w:author="Ada"><w:p><w:r><w:t>Check this</w:t></w:r></w:p></w:comment></w:comments>',
    });

    const report = await buildPreflight(template, {
      columns: ['Name'],
      rows: [{ Name: 'Ada' }],
      fileNamePattern: '{{Name}}',
    });

    expect(report.status).toBe('warn');
    expect(report.canMerge).toBe(true);
    expect(
      report.checks.filter((check) => check.id.startsWith('health-')).map((check) => check.id),
    ).toEqual(['health-tracked', 'health-comments']);
  });

  it('applies the rules given with the template to the rows', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}'))),
    });

    const report = await buildPreflight(template, {
      columns: ['Name', 'Ref'],
      rows: [
        { Name: 'Ada', Ref: 'A-1' },
        { Name: 'Bob', Ref: 'A-1' },
      ],
      fileNamePattern: '{{Name}}',
      rules: [{ kind: 'unique', column: 'Ref', level: 'block' }],
    });

    expect(report.status).toBe('block');
    expect(report.ruleChecks[0]).toMatchObject({
      status: 'fail',
      failureCount: 1,
      failedRows: [2],
    });
  });

  it('reads the blocks from the template and counts each branch for the rows', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(
        para(run('{{#if Signed}}{{ClientName}}{{/if}} {{#each Items}}{{.}}{{/each}}')),
      ),
    });

    const report = await buildPreflight(template, {
      columns: ['Signed', 'ClientName', 'Items'],
      rows: [
        { Signed: 'yes', ClientName: 'Ada', Items: 'A; B' },
        { Signed: '', ClientName: 'Bob', Items: '' },
      ],
      fileNamePattern: '{{ClientName}}',
    });

    expect(report.placeholders).toEqual(['Signed', 'ClientName', 'Items']);
    expect(report.branches).toEqual([{ kind: 'if', field: 'Signed', shownRows: 1, hiddenRows: 1 }]);
    expect(report.repeatBlocks).toEqual([{ field: 'Items', rowCounts: [2, 0], totalItems: 2 }]);
    const check = report.checks.find((item) => item.id === 'blocks');
    expect(check?.title).toBe('1 conditional branch, 1 repeat block');
  });

  it('lists Word MERGEFIELD fields in the preflight and matches them like placeholders', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(
        para(
          '<w:fldSimple w:instr=" MERGEFIELD ClientName "><w:r><w:t>Ada</w:t></w:r></w:fldSimple>',
          '<w:r><w:fldChar w:fldCharType="begin"/></w:r>',
          '<w:r><w:instrText xml:space="preserve"> MERGEFIELD CaseNumber </w:instrText></w:r>',
          '<w:r><w:fldChar w:fldCharType="separate"/></w:r>',
          '<w:r><w:t>A-1</w:t></w:r>',
          '<w:r><w:fldChar w:fldCharType="end"/></w:r>',
        ),
      ),
    });

    const report = await buildPreflight(template, {
      columns: ['ClientName', 'CaseNumber'],
      rows: [{ ClientName: 'Ada', CaseNumber: 'A-1' }],
      fileNamePattern: '{{ClientName}}',
    });

    expect(report.placeholders).toEqual(['ClientName', 'CaseNumber']);
    expect(report.mergeFields).toEqual(['ClientName', 'CaseNumber']);
    expect(report.matched).toEqual(['ClientName', 'CaseNumber']);
    expect(report.status).toBe('ok');
    expect(report.checks.some((check) => check.id.startsWith('health-'))).toBe(false);
    const check = report.checks.find((item) => item.id === 'fields');
    expect(check).toMatchObject({
      status: 'ok',
      title: '2 Word merge fields found',
      names: ['ClientName', 'CaseNumber'],
    });
  });
});

it('uses the final projection for names and decisions while rules inspect source columns', () => {
  const report = buildPreflightReport(
    input({
      placeholders: ['Signed'],
      columns: ['Signed'],
      rows: [{ Signed: 'yes' }, { Signed: 'yes' }],
      mapping: { Signed: null },
      fileNamePattern: '{{Signed}}',
      blocks: [{ kind: 'if', field: 'Signed' }],
      mergeRows: [{ Signed: 'yes' }, {}],
      rules: [{ kind: 'required', column: 'Signed', level: 'block' }],
    }),
  );
  expect(report.canMerge).toBe(true);
  expect(report.duplicateFileNames).toEqual([]);
  expect(report.branches).toEqual([{ kind: 'if', field: 'Signed', shownRows: 1, hiddenRows: 1 }]);
});
