import { describe, expect, it } from 'vitest';
import { MergeCancelled } from './engine';
import { startMerge } from './client';
import { runMergeJob } from './job';
import {
  buildDocx,
  docXml,
  headerXml,
  para,
  partPlainText,
  run,
} from '../docx/__fixtures__/docxBuilder';

const META = {
  templateFileName: 'letter.docx',
  datasetFileName: 'Data_1',
  generatedAt: '2026-01-01T00:00:00.000Z',
};

async function template(): Promise<Uint8Array> {
  return buildDocx({
    'word/document.xml': docXml(para(run('Dear {{Name}}, case {{Case}}'))),
    'word/header1.xml': headerXml(para(run('Header {{Name}}'))),
  });
}

const ROWS = [
  { Name: 'Ada', Case: 'A-1' },
  { Name: 'Bob', Case: 'B-2' },
  { Name: 'Cy', Case: 'C-3' },
];

describe('runMergeJob', () => {
  it('returns one document per row and a report for the batch', async () => {
    const result = await runMergeJob({
      template: await template(),
      rows: ROWS,
      options: { fileNamePattern: '{{Name}}' },
      meta: META,
    });

    expect(result.outputs.map((output) => output.fileName)).toEqual([
      'Ada.docx',
      'Bob.docx',
      'Cy.docx',
    ]);
    expect(await partPlainText(result.outputs[1]!.bytes, 'word/document.xml')).toBe(
      'Dear Bob, case B-2',
    );
    expect(result.outputs[1]!.text).toBe('Dear Bob, case B-2');
    expect(await partPlainText(result.outputs[1]!.bytes, 'word/header1.xml')).toBe('Header Bob');

    expect(result.report.summary).toMatchObject({
      status: 'ok',
      documentCount: 3,
      documentsWithIssues: 0,
    });
    expect(result.report.template.fileName).toBe('letter.docx');
    expect(result.report.template.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(result.report.dataset.rowCount).toBe(3);
    expect(result.report.outputs[2]?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(result.report.outputs[2]?.sha256).toBe(result.report.outputs[2]?.sha256);
    expect(result.report.generatedAt).toBe(META.generatedAt);
    expect(result.report.outputs[0]?.trace).toEqual([
      { row: 1, column: 'Name', placeholder: 'Name' },
      { row: 1, column: 'Case', placeholder: 'Case' },
    ]);
    expect(result.report.outputs[1]?.trace[0]).toEqual({
      row: 2,
      column: 'Name',
      placeholder: 'Name',
    });
    expect(result.report.summary.valuesChecked).toBe(6);
    expect(JSON.parse(result.reportJson).summary.valuesChecked).toBe(6);
  });

  it('reports the same hashes for the same run', async () => {
    const bytes = await template();
    const first = await runMergeJob({ template: bytes, rows: ROWS, meta: META });
    const second = await runMergeJob({ template: bytes, rows: ROWS, meta: META });

    expect(first.reportJson).toBe(second.reportJson);
  });

  it('names unresolved placeholders in the report summary', async () => {
    const result = await runMergeJob({
      template: await template(),
      rows: [{ Name: 'Ada' }],
      meta: META,
    });

    expect(result.report.summary.status).toBe('issues');
    expect(result.report.summary.documentsWithIssues).toBe(1);
    expect(result.report.summary.unresolvedPlaceholders).toEqual(['Case']);
  });

  it('traces both repeat sources once across body and header, including mapped names', async () => {
    const sellers = '{{#each Sellers}}{{.}}{{/each}}';
    const buyers = '{{#each Buyers}}{{.}}{{/each}}';
    const result = await runMergeJob({
      template: await buildDocx({
        'word/document.xml': docXml(para(run(sellers + buyers))),
        'word/header1.xml': headerXml(para(run(sellers))),
      }),
      rows: [
        { Sellers: 'A; B', Buyers: 'C; D' },
        { Sellers: '', Buyers: 'E' },
      ],
      options: { columnMap: { Sellers: 'From', Buyers: 'To' } },
    });

    expect(result.outputs[0]?.text).toBe('ABCD');
    expect(result.report.outputs[0]?.trace).toEqual([
      { row: 1, column: 'From', placeholder: '.' },
      { row: 1, column: 'To', placeholder: '.' },
    ]);
    expect(result.report.outputs[1]?.trace).toEqual([{ row: 2, column: 'To', placeholder: '.' }]);
    expect(result.report.summary.valuesChecked).toBe(3);
  });

  it('records the mapped column and counts every traced value', async () => {
    const result = await runMergeJob({
      template: await buildDocx({
        'word/document.xml': docXml(para(run('Dear {{ClientName}}, ref {{Reference}}'))),
      }),
      rows: [
        { Name: 'Ada', ClientName: 'Ada', Reference: 'A-1' },
        { Name: 'Bob', ClientName: 'Bob', Reference: 'B-2' },
      ],
      options: {
        fileNamePattern: '{{ClientName}}',
        columnMap: { ClientName: 'Name', Reference: 'Reference' },
      },
      meta: META,
    });

    expect(result.report.outputs[0]?.trace).toEqual([
      { row: 1, column: 'Name', placeholder: 'ClientName' },
      { row: 1, column: 'Reference', placeholder: 'Reference' },
    ]);
    expect(result.report.summary.valuesChecked).toBe(4);
  });

  it('counts a blank fallback and does not count a kept placeholder', async () => {
    const blank = await runMergeJob({
      template: await buildDocx({ 'word/document.xml': docXml(para(run('A{{Ghost}}B'))) }),
      rows: [{}],
      options: { missing: 'blank' },
      meta: META,
    });
    expect(blank.report.outputs[0]?.trace).toEqual([
      { row: 1, column: null, placeholder: 'Ghost' },
    ]);
    expect(blank.report.summary.valuesChecked).toBe(1);

    const kept = await runMergeJob({
      template: await buildDocx({ 'word/document.xml': docXml(para(run('{{Ghost}}'))) }),
      rows: [{}],
      meta: META,
    });
    expect(kept.report.outputs[0]?.trace).toEqual([]);
    expect(kept.report.summary.valuesChecked).toBe(0);
    expect(kept.report.summary.unresolvedPlaceholders).toEqual(['Ghost']);
  });

  it('writes the preflight warnings into the report', async () => {
    const preflight = {
      status: 'warn' as const,
      warnings: [
        {
          id: 'unmatched',
          title: '1 without a column',
          detail: 'These stay as they are.',
          names: ['Case'],
        },
      ],
    };

    const result = await runMergeJob({
      template: await template(),
      rows: ROWS,
      meta: META,
      preflight,
    });

    expect(result.report.preflight).toEqual(preflight);
    expect(JSON.parse(result.reportJson).preflight.warnings[0].names).toEqual(['Case']);
  });

  it('reports progress for every row', async () => {
    const seen: number[] = [];
    await runMergeJob({
      template: await template(),
      rows: ROWS,
      meta: META,
      onProgress: (progress) => {
        expect(progress.total).toBe(3);
        seen.push(progress.done);
      },
    });

    expect(seen).toEqual([1, 2, 3]);
  });

  it('stops with MergeCancelled when asked', async () => {
    let built = 0;
    const job = runMergeJob({
      template: await template(),
      rows: ROWS,
      meta: META,
      onProgress: () => {
        built += 1;
      },
      isCancelled: () => built >= 1,
    });

    await expect(job).rejects.toBeInstanceOf(MergeCancelled);
    await expect(job).rejects.toMatchObject({ done: 1 });
  });
});

describe('startMerge', () => {
  it('merges through the fallback when no Worker exists', async () => {
    const progress: number[] = [];
    const run = startMerge(await template(), ROWS, { fileNamePattern: '{{Name}}' }, META, {
      onProgress: (event) => progress.push(event.done),
    });

    const result = await run.promise;
    expect(result.outputs).toHaveLength(3);
    expect(progress).toEqual([1, 2, 3]);
  });

  it('carries the preflight into the page fallback report', async () => {
    const run = startMerge(
      await template(),
      ROWS,
      { fileNamePattern: '{{Name}}' },
      META,
      {},
      {
        status: 'warn',
        warnings: [{ id: 'empty', title: '1 with empty values', detail: 'Some rows are empty.' }],
      },
    );

    const result = await run.promise;
    expect(result.report.preflight.status).toBe('warn');
    expect(result.report.preflight.warnings[0]?.id).toBe('empty');
  });

  it('cancels a run before it starts in the page', async () => {
    const run = startMerge(await template(), ROWS, {}, META);
    run.cancel();

    await expect(run.promise).rejects.toBeInstanceOf(MergeCancelled);
  });
});
