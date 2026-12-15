import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseDataBytes } from '../data/file';
import { openDocx, readPart } from '../docx/package';
import { mergeRows } from '../merge/engine';
import { partPlainText, plainText } from '../docx/__fixtures__/docxBuilder';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURES = join(ROOT, 'fixtures');

function bytesOf(relativePath: string): Uint8Array {
  return new Uint8Array(readFileSync(join(FIXTURES, relativePath)));
}

async function firstRow(relativePath: string): Promise<Record<string, string>> {
  const dataset = await parseDataBytes(bytesOf(relativePath), relativePath.split('/').pop() ?? '');
  return dataset.rows[0] ?? {};
}

describe('fixture templates', () => {
  it('rejects the invalid template corpus with the right error codes', async () => {
    const expected: [string, string][] = [
      ['templates/invalid/corrupt.docx', 'DOCX_INVALID'],
      ['templates/invalid/renamed-doc.docx', 'DOCX_INVALID'],
      ['templates/invalid/empty.docx', 'DOCX_INVALID'],
      ['templates/invalid/zip-bomb.docx', 'DOCX_TOO_LARGE'],
    ];

    for (const [path, code] of expected) {
      await expect(openDocx(bytesOf(path)), path).rejects.toMatchObject({ code });
    }
  });

  it('merges a plain letter and escapes special values', async () => {
    const row = await firstRow('data/clients.csv');
    const outputs = await mergeRows(bytesOf('templates/plain-letter.docx'), [row]);
    const output = outputs[0]!;

    expect(output.text).toContain('Dear Priya Shah,');
    expect(output.text).toContain('Matter: Sale & purchase of 12 Oak Lane, Flat 2');
    expect(output.text).toContain('Reference: PS-2026-014');
    expect(output.text).toContain('Amount: $5,000.00');
    expect(output.text).not.toContain('{{');
    const xml = readPart(await openDocx(output.bytes), 'word/document.xml');
    expect(xml).toContain('Sale &amp; purchase');
    expect(output.issues).toEqual([]);
  });

  it('merges the header and footer parts', async () => {
    const row = await firstRow('data/clients.csv');
    const outputs = await mergeRows(bytesOf('templates/header-footer-case.docx'), [row]);
    const output = outputs[0]!;

    expect(await partPlainText(output.bytes, 'word/header1.xml')).toBe('Case No. PS-2026-014');
    expect(await partPlainText(output.bytes, 'word/footer1.xml')).toBe(
      'Priya Shah — Sale & purchase of 12 Oak Lane, Flat 2',
    );
    expect(output.text).toContain('Dear Priya Shah,');
  });

  it('merges inside table cells', async () => {
    const row = await firstRow('data/clients.csv');
    const outputs = await mergeRows(bytesOf('templates/table.docx'), [row]);
    const xml = readPart(await openDocx(outputs[0]!.bytes), 'word/document.xml');

    expect(xml).toContain('<w:tbl>');
    expect(outputs[0]!.text).toContain('Matter');
    expect(outputs[0]!.text).toContain('PS-2026-014');
    expect(outputs[0]!.text).toContain('$5,000.00');
    expect(plainText(xml)).not.toContain('{{');
  });

  it('merges inside a text box', async () => {
    const row = await firstRow('data/clients.csv');
    const outputs = await mergeRows(bytesOf('templates/text-box.docx'), [row]);
    const xml = readPart(await openDocx(outputs[0]!.bytes), 'word/document.xml');

    expect(xml).toContain('<w:txbxContent>');
    expect(plainText(xml)).toContain('Box: Priya Shah');
    expect(plainText(xml)).toContain('Case: PS-2026-014');
    expect(outputs[0]!.text).toContain('Body for Priya Shah');
  });

  it('repairs split placeholders and keeps run formatting', async () => {
    const row = await firstRow('data/clients.csv');
    const outputs = await mergeRows(bytesOf('templates/split-placeholder.docx'), [row]);
    const output = outputs[0]!;
    const xml = readPart(await openDocx(output.bytes), 'word/document.xml');

    expect(output.text).toContain('Dear Priya Shah,');
    expect(output.text).toContain('Reference: PS-2026-014');
    expect(output.text).not.toContain('{{');
    expect(xml).toContain('<w:b/>');
    expect(new Set(output.issues.map((issue) => issue.code))).toEqual(
      new Set(['SPLIT_RUN_REPAIRED']),
    );
    expect(output.issues.map((issue) => issue.placeholder).sort()).toEqual([
      'ClientName',
      'Reference',
    ]);
  });

  it('does not merge deleted tracked text and merges inserted text', async () => {
    const row = await firstRow('data/clients.csv');
    const outputs = await mergeRows(bytesOf('templates/tracked-changes.docx'), [row]);
    const output = outputs[0]!;
    const xml = readPart(await openDocx(output.bytes), 'word/document.xml');

    expect(xml).toContain('<w:delText xml:space="preserve">Draft {{RemovedField}}</w:delText>');
    expect(xml).not.toContain('Draft Priya Shah');
    expect(output.text).toContain('Matter: Sale & purchase of 12 Oak Lane, Flat 2');
    expect(output.text).not.toContain('{{Matter}}');
    expect(output.text).toContain('{{RemovedField}}');
    expect(output.text).toContain('Dear Priya Shah,');
  });

  it('keeps right-to-left paragraph and run markup', async () => {
    const row = await firstRow('data/clients.csv');
    const outputs = await mergeRows(bytesOf('templates/rtl.docx'), [row]);
    const output = outputs[0]!;
    const xml = readPart(await openDocx(output.bytes), 'word/document.xml');

    expect(xml).toContain('<w:bidi/>');
    expect(xml).toContain('<w:rtl/>');
    expect(output.text).toContain('مرحبا Priya Shah');
    expect(output.text).toContain('Sale & purchase of 12 Oak Lane, Flat 2');
    expect(output.text).toContain('Reference: PS-2026-014');
  });

  it('merges the first, middle and last page of the 40-page template', async () => {
    const row = await firstRow('data/one-row.csv');
    const outputs = await mergeRows(bytesOf('templates/long-40-pages.docx'), [row]);
    const output = outputs[0]!;
    const xml = readPart(await openDocx(output.bytes), 'word/document.xml');

    expect((xml.match(/<w:br w:type="page"\/>/g) ?? []).length).toBe(39);
    expect(output.text).toContain('Dear Priya Shah,');
    expect(output.text).toContain(
      'Please note the matter: Sale & purchase of 12 Oak Lane, Flat 2.',
    );
    expect(output.text).toContain('Reference: PS-2026-014');
  });
});

describe('fixture data files', () => {
  it('reads quoted commas, escaped quotes and embedded newlines', async () => {
    const data = await parseDataBytes(bytesOf('data/quoted-commas.csv'), 'quoted-commas.csv');

    expect(data.columns).toEqual(['ClientName', 'Matter', 'Reference', 'Date', 'Amount']);
    expect(data.rows[0]).toEqual({
      ClientName: 'Smith, Ada',
      Matter: 'Sale, purchase & transfer',
      Reference: '"Quoted" ref, part 2',
      Date: '2026-05-01',
      Amount: '$2,500.00',
    });
    expect(data.rows[1]?.Matter).toBe('Review\ntwo lines');
  });

  it('reads UTF-16 and UTF-8 byte order mark files', async () => {
    const utf16 = await parseDataBytes(bytesOf('data/utf16.csv'), 'utf16.csv');
    expect(utf16.columns).toEqual(['ClientName', 'Matter', 'Reference', 'Date', 'Amount']);
    expect(utf16.rows.map((row) => row.ClientName)).toEqual(['Zoë Martin', 'Ana & Sons']);

    const bom = await parseDataBytes(bytesOf('data/bom.csv'), 'bom.csv');
    expect(bom.columns[0]).toBe('ClientName');
    expect(bom.rows[0]?.ClientName).toBe('Priya Shah');
  });

  it('renames duplicate headers and keeps their values', async () => {
    const data = await parseDataBytes(
      bytesOf('data/duplicate-headers.csv'),
      'duplicate-headers.csv',
    );

    expect(data.columns).toEqual([
      'ClientName',
      'Matter',
      'Reference',
      'Date',
      'Amount',
      'Matter_2',
    ]);
    expect(data.rows[0]?.Matter).toBe('Lease renewal');
    expect(data.rows[0]?.Matter_2).toBe('Extra note');
  });

  it('reads dates and currency from an Excel workbook', async () => {
    const data = await parseDataBytes(bytesOf('data/dates-currency.xlsx'), 'dates-currency.xlsx');

    expect(data.columns).toEqual(['ClientName', 'Matter', 'Reference', 'Date', 'Amount']);
    expect(data.rows[0]?.Date).toMatch(/2026-03-01/);
    expect(data.rows[0]?.Amount).toContain('$5,000.00');
    expect(data.rows[1]?.ClientName).toBe('Zoë Martin');
  });

  it('reads the 500-row and 2,000-row data sets', async () => {
    const rows500 = await parseDataBytes(bytesOf('data/rows-500.csv'), 'rows-500.csv');
    expect(rows500.columns).toEqual(['ClientName', 'Matter', 'Reference', 'Date', 'Amount']);
    expect(rows500.rows).toHaveLength(500);
    expect(rows500.rows[0]?.ClientName).toBe('Client 0001');
    expect(rows500.rows[499]?.Reference).toBe('REF-0500');

    const rows2000 = await parseDataBytes(bytesOf('data/rows-2000.csv'), 'rows-2000.csv');
    expect(rows2000.rows).toHaveLength(2000);
    expect(rows2000.rows[1999]?.Reference).toBe('REF-2000');
  });

  it('rejects a CSV with an empty header row', async () => {
    await expect(
      parseDataBytes(bytesOf('data/empty-header.csv'), 'empty-header.csv'),
    ).rejects.toMatchObject({ code: 'DATA_INVALID' });
  });

  it('keeps unresolved placeholders and reports them when data is missing', async () => {
    const data = await parseDataBytes(bytesOf('data/missing-column.csv'), 'missing-column.csv');
    const outputs = await mergeRows(bytesOf('templates/plain-letter.docx'), data.rows, {
      missing: 'keep',
    });
    const output = outputs[0]!;

    expect(output.text).toContain('{{Amount}}');
    expect(output.text).toContain('{{Reference}}');
    expect(output.issues.map((issue) => issue.placeholder).sort()).toEqual([
      'Amount',
      'Date',
      'Reference',
    ]);
    expect(output.issues.every((issue) => issue.code === 'UNRESOLVED_PLACEHOLDER')).toBe(true);
  });
});
