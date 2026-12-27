import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { declareZipSize } from '../__fixtures__/zipBytes';
import { buildMergeReport, sha256Hex } from './report';
import { verifyReportAndZip } from './verify';

const bytes = (text: string) => new TextEncoder().encode(text);

async function makeReport(files: Record<string, string>) {
  const outputs = [];
  for (const [fileName, text] of Object.entries(files)) {
    const content = bytes(text);
    outputs.push({
      fileName,
      bytes: content.length,
      sha256: await sha256Hex(content),
      issues: [],
      trace: [{ row: outputs.length + 1, column: 'Name', placeholder: 'Name' }],
    });
  }
  return buildMergeReport({
    template: { fileName: 'letter.docx', bytes: 1, sha256: 'a'.repeat(64) },
    dataset: { fileName: 'data.csv', rowCount: outputs.length, sha256: 'b'.repeat(64) },
    options: { missing: 'keep', fileNamePattern: '{{Name}}' },
    outputs,
  });
}

async function makeZip(files: Record<string, string>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [fileName, text] of Object.entries(files)) zip.file(fileName, text);
  return zip.generateAsync({ type: 'uint8array' });
}

describe('verifyReportAndZip', () => {
  const docs = { 'Ada_1.docx': 'document one', 'Bob_2.docx': 'document two' };

  it('passes when the report digest and every file match', async () => {
    const report = await makeReport(docs);
    const result = await verifyReportAndZip(report, await makeZip(docs));

    expect(result).toEqual({ ok: true, checked: 2, reportDigest: 'ok', problems: [] });
  });

  it('ignores a merge-report.json inside the ZIP', async () => {
    const report = await makeReport(docs);
    const result = await verifyReportAndZip(
      report,
      await makeZip({ ...docs, 'merge-report.json': '{}' }),
    );
    expect(result.ok).toBe(true);
  });

  it('fails when a document is changed', async () => {
    const report = await makeReport(docs);
    const result = await verifyReportAndZip(
      report,
      await makeZip({ ...docs, 'Ada_1.docx': 'document ONE' }),
    );

    expect(result.ok).toBe(false);
    expect(result.checked).toBe(2);
    expect(result.problems.map((problem) => problem.code)).toEqual(['HASH_MISMATCH']);
    expect(result.problems[0]?.detail).toContain('Ada_1.docx');
  });

  it('fails when the report is changed after the digest was made', async () => {
    const report = await makeReport(docs);
    const changed = { ...report, dataset: { ...report.dataset, rowCount: 99 } };
    const result = await verifyReportAndZip(changed, await makeZip(docs));

    expect(result.ok).toBe(false);
    expect(result.reportDigest).toBe('mismatch');
    expect(result.problems.map((problem) => problem.code)).toEqual(['REPORT_DIGEST']);
  });

  it('fails when a report file is missing from the ZIP', async () => {
    const report = await makeReport(docs);
    const result = await verifyReportAndZip(
      report,
      await makeZip({ 'Ada_1.docx': docs['Ada_1.docx'] }),
    );

    expect(result.ok).toBe(false);
    expect(result.problems.map((problem) => problem.code)).toEqual(['FILE_MISSING']);
    expect(result.problems[0]?.detail).toContain('Bob_2.docx');
  });

  it('fails when the ZIP holds a file that is not in the report', async () => {
    const report = await makeReport(docs);
    const result = await verifyReportAndZip(
      report,
      await makeZip({ ...docs, 'Extra.docx': 'extra' }),
    );

    expect(result.ok).toBe(false);
    expect(result.problems.map((problem) => problem.code)).toEqual(['FILE_EXTRA']);
    expect(result.problems[0]?.detail).toContain('Extra.docx');
  });

  it('fails when the size does not match the report', async () => {
    const report = await makeReport(docs);
    const changed = {
      ...report,
      outputs: report.outputs.map((output, index) =>
        index === 0 ? { ...output, bytes: output.bytes + 1 } : output,
      ),
    };
    const result = await verifyReportAndZip(changed, await makeZip(docs));
    const codes = result.problems.map((problem) => problem.code);
    expect(codes).toContain('REPORT_DIGEST');
    expect(codes).toContain('BYTES_MISMATCH');
  });

  it('rejects a report with no outputs list or no digest', async () => {
    const report = await makeReport(docs);
    const noOutputs = await verifyReportAndZip({ ...report, outputs: 'nope' }, await makeZip(docs));
    expect(noOutputs.ok).toBe(false);
    expect(noOutputs.problems[0]?.code).toBe('REPORT_INVALID');

    const noDigest = await verifyReportAndZip(
      { ...report, digest: undefined },
      await makeZip(docs),
    );
    expect(noDigest.ok).toBe(false);
    expect(noDigest.problems.map((problem) => problem.code)).toEqual(['REPORT_INVALID']);
  });

  it('rejects a report with a duplicate or unsafe output name', async () => {
    const report = await makeReport(docs);
    const duplicate = await verifyReportAndZip(
      { ...report, outputs: [report.outputs[0], report.outputs[0]] },
      await makeZip(docs),
    );
    expect(duplicate.ok).toBe(false);
    expect(duplicate.problems[0]?.code).toBe('REPORT_INVALID');

    const unsafe = await verifyReportAndZip(
      { ...report, outputs: [{ ...report.outputs[0], fileName: '../Ada_1.docx' }] },
      await makeZip(docs),
    );
    expect(unsafe.ok).toBe(false);
    expect(unsafe.problems[0]?.code).toBe('REPORT_INVALID');
  });

  it('rejects a ZIP whose declared size is over the limit', async () => {
    const report = await makeReport(docs);
    const tooLarge = declareZipSize(await makeZip(docs), 200 * 1024 * 1024 + 1);
    const result = await verifyReportAndZip(report, tooLarge);
    expect(result.ok).toBe(false);
    expect(result.problems[0]?.code).toBe('ZIP_TOO_LARGE');
  });

  it('rejects a file that is not a ZIP and a ZIP with an unsafe path', async () => {
    const report = await makeReport(docs);
    const notZip = await verifyReportAndZip(report, bytes('not a zip'));
    expect(notZip.ok).toBe(false);
    expect(notZip.problems[0]?.code).toBe('ZIP_INVALID');

    const unsafeZip = await verifyReportAndZip(
      report,
      await makeZip({ ...docs, '..\\evil.docx': 'evil' }),
    );
    expect(unsafeZip.ok).toBe(false);
    expect(unsafeZip.problems[0]?.code).toBe('ZIP_INVALID');
    expect(unsafeZip.problems[0]?.detail).toContain('..\\evil.docx');

    // JSZip turns a forward `..` path into a plain name and keeps the original
    // in `unsafeOriginalName`. It must still be refused as an unsafe path, not
    // just as an extra file.
    const flattenedZip = await verifyReportAndZip(
      report,
      await makeZip({ ...docs, '../evil.docx': 'evil' }),
    );
    expect(flattenedZip.ok).toBe(false);
    expect(flattenedZip.problems.map((problem) => problem.code)).toEqual(['ZIP_INVALID']);
    expect(flattenedZip.problems[0]?.detail).toContain('../evil.docx');
  });
});
