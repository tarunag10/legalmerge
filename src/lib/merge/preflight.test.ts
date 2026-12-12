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
      input({ placeholders: [' clientname '], columns: ['ClientName'], rows: [{ ClientName: 'Ada' }] }),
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
        rows: [{ Name: 'Ada', 'Full Name': '' }, { Name: 'Bob', 'Full Name': 'Bob B' }],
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

    expect(report.mapping).toEqual([
      { placeholder: 'ClientName', column: null, source: 'none' },
    ]);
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
    expect(toReportPreflight(buildPreflightReport(input()))).toEqual({ status: 'ok', warnings: [] });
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
  });
});
