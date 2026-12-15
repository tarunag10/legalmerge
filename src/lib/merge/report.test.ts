import { describe, expect, it } from 'vitest';
import { mergePartXml } from '../docx/merge';
import { docXml, para, run } from '../docx/__fixtures__/docxBuilder';
import {
  buildMergeReport,
  canonicalJson,
  computeReportDigest,
  hasValidReportDigest,
  hashDataset,
  REPORT_FILE_NAME,
  serializeMergeReport,
  sha256Hex,
} from './report';

describe('sha256Hex', () => {
  it('matches the known hash of "abc"', async () => {
    const hex = await sha256Hex(new TextEncoder().encode('abc'));
    expect(hex).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('gives the same hash for the same bytes', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    expect(await sha256Hex(bytes)).toBe(await sha256Hex(new Uint8Array(bytes)));
  });
});

describe('hashDataset', () => {
  it('ignores column order but not values', async () => {
    const first = await hashDataset([{ A: '1', B: '2' }]);
    const second = await hashDataset([{ B: '2', A: '1' }]);
    const changed = await hashDataset([{ A: '1', B: '3' }]);

    expect(first).toBe(second);
    expect(first).not.toBe(changed);
  });
});

describe('canonicalJson', () => {
  it('sorts keys at every level and removes whitespace', () => {
    const json = canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: 'x' } });
    expect(json).toBe('{"a":{"c":"x","d":[3,{"y":2,"z":1}]},"b":1}');
  });

  it('leaves out digest and signature fields', () => {
    const json = canonicalJson({
      b: 1,
      digest: 'old',
      signature: 'sig',
      nested: { digest: 'inner', keep: true },
    });
    expect(json).toBe('{"b":1,"nested":{"keep":true}}');
  });

  it('keeps arrays in order', () => {
    expect(canonicalJson({ list: [2, 1] })).toBe('{"list":[2,1]}');
  });
});

describe('buildMergeReport', () => {
  const base = {
    template: { fileName: 'letter.docx', bytes: 100, sha256: 'a'.repeat(64) },
    dataset: { fileName: 'data.csv', rowCount: 2, sha256: 'b'.repeat(64) },
    options: { missing: 'keep' as const, fileNamePattern: '{{Name}}' },
    generatedAt: '2026-01-01T00:00:00.000Z',
  };

  const unresolved = mergePartXml(docXml(para(run('{{Ghost}}'))), {}, { missing: 'keep' }).issues;

  it('says ok when no document has an issue', async () => {
    const report = await buildMergeReport({
      ...base,
      outputs: [
        { fileName: 'Ada.docx', bytes: 10, sha256: 'c'.repeat(64), issues: [], trace: [] },
        { fileName: 'Bob.docx', bytes: 11, sha256: 'd'.repeat(64), issues: [], trace: [] },
      ],
    });

    expect(report.summary.status).toBe('ok');
    expect(report.summary.documentCount).toBe(2);
    expect(report.summary.documentsWithIssues).toBe(0);
    expect(report.summary.unresolvedPlaceholders).toEqual([]);
    expect(report.template.sha256).toBe('a'.repeat(64));
    expect(report.dataset.rowCount).toBe(2);
    expect(report.preflight).toEqual({ status: 'ok', warnings: [] });
  });

  it('records the preflight warnings in the report', async () => {
    const report = await buildMergeReport({
      ...base,
      outputs: [{ fileName: 'Ada.docx', bytes: 10, sha256: 'c'.repeat(64), issues: [], trace: [] }],
      preflight: {
        status: 'warn',
        warnings: [
          {
            id: 'unmatched',
            title: '1 without a column',
            detail: 'These stay as they are in every document.',
            names: ['MissingField'],
          },
        ],
      },
    });

    expect(report.preflight.status).toBe('warn');
    expect(report.preflight.warnings).toHaveLength(1);
    expect(report.preflight.warnings[0]).toMatchObject({
      id: 'unmatched',
      names: ['MissingField'],
    });
    expect(JSON.parse(serializeMergeReport(report)).preflight.warnings).toHaveLength(1);
  });

  it('counts issues and collects unresolved placeholders', async () => {
    const report = await buildMergeReport({
      ...base,
      outputs: [
        {
          fileName: 'Ada.docx',
          bytes: 10,
          sha256: 'c'.repeat(64),
          issues: unresolved,
          trace: [],
        },
        { fileName: 'Bob.docx', bytes: 11, sha256: 'd'.repeat(64), issues: [], trace: [] },
        {
          fileName: 'Cy.docx',
          bytes: 12,
          sha256: 'e'.repeat(64),
          issues: mergePartXml(docXml(para(run('{{Ghost}}'))), {}, { missing: 'keep' }).issues,
          trace: [],
        },
      ],
    });

    expect(report.summary.status).toBe('issues');
    expect(report.summary.documentsWithIssues).toBe(2);
    expect(report.summary.unresolvedPlaceholders).toEqual(['Ghost']);
    expect(report.summary.issueCounts.UNRESOLVED_PLACEHOLDER).toBe(2);
  });

  it('serialises to stable JSON with a final newline', async () => {
    const report = await buildMergeReport({
      ...base,
      outputs: [{ fileName: 'Ada.docx', bytes: 10, sha256: 'c'.repeat(64), issues: [], trace: [] }],
    });

    const json = serializeMergeReport(report);
    expect(json.endsWith('\n')).toBe(true);
    expect(JSON.parse(json)).toEqual(report);
    expect(REPORT_FILE_NAME).toBe('merge-report.json');
  });

  it('adds a digest over the canonical report without the digest field', async () => {
    const report = await buildMergeReport({
      ...base,
      outputs: [{ fileName: 'Ada.docx', bytes: 10, sha256: 'c'.repeat(64), issues: [], trace: [] }],
    });

    expect(report.digest).toMatch(/^[0-9a-f]{64}$/);
    const { digest, ...body } = report;
    expect(digest).toBe(await computeReportDigest(body));
    expect(digest).toBe(await sha256Hex(new TextEncoder().encode(canonicalJson(body))));
    expect(await hasValidReportDigest(report)).toBe(true);
  });

  it('changes the digest when any field changes', async () => {
    const first = await buildMergeReport({
      ...base,
      outputs: [{ fileName: 'Ada.docx', bytes: 10, sha256: 'c'.repeat(64), issues: [], trace: [] }],
    });
    const second = await buildMergeReport({
      ...base,
      outputs: [{ fileName: 'Ada.docx', bytes: 11, sha256: 'c'.repeat(64), issues: [], trace: [] }],
    });
    expect(first.digest).not.toBe(second.digest);
  });

  it('keeps the source trace and counts the values checked', async () => {
    const trace = [
      { row: 1, column: 'Name', placeholder: 'Name' },
      { row: 1, column: 'Case', placeholder: 'Case' },
    ];
    const report = await buildMergeReport({
      ...base,
      outputs: [
        { fileName: 'Ada.docx', bytes: 10, sha256: 'c'.repeat(64), issues: [], trace },
        {
          fileName: 'Bob.docx',
          bytes: 11,
          sha256: 'd'.repeat(64),
          issues: [],
          trace: [trace[0]!],
        },
      ],
    });

    expect(report.summary.valuesChecked).toBe(3);
    expect(report.outputs[0]?.trace).toEqual(trace);
    expect(JSON.parse(serializeMergeReport(report)).summary.valuesChecked).toBe(3);

    const other = await buildMergeReport({
      ...base,
      outputs: [{ fileName: 'Ada.docx', bytes: 10, sha256: 'c'.repeat(64), issues: [], trace: [] }],
    });
    expect(other.summary.valuesChecked).toBe(0);
    expect(other.digest).not.toBe(report.digest);
  });

  it('does not depend on key order or a signature field', async () => {
    const report = await buildMergeReport({
      ...base,
      outputs: [{ fileName: 'Ada.docx', bytes: 10, sha256: 'c'.repeat(64), issues: [], trace: [] }],
    });
    const { digest, ...body } = report;
    const reordered = Object.fromEntries(Object.entries(body).reverse());
    expect(await computeReportDigest(reordered)).toBe(digest);
    expect(await computeReportDigest({ ...body, signature: 'abc' })).toBe(digest);
    expect(await hasValidReportDigest({ ...reordered, digest })).toBe(true);
    expect(await hasValidReportDigest({ ...reordered, digest: '0'.repeat(64) })).toBe(false);
    expect(await hasValidReportDigest({ ...reordered })).toBe(false);
  });
});
