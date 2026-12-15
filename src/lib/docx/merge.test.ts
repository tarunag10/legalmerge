import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { mergeRows } from '../merge/engine';
import { mergePartXml } from './merge';
import {
  buildDocx,
  docXml,
  footerXml,
  headerXml,
  para,
  partPlainText,
  plainText,
  run,
} from './__fixtures__/docxBuilder';

const KEEP = { missing: 'keep' } as const;

describe('mergePartXml', () => {
  it('replaces a placeholder in the body', () => {
    const result = mergePartXml(
      docXml(para(run('Dear {{ClientName}},'))),
      {
        ClientName: 'Ada Lovelace',
      },
      KEEP,
    );

    expect(plainText(result.xml)).toBe('Dear Ada Lovelace,');
    expect(result.issues).toEqual([]);
    expect(result.values).toEqual([{ placeholder: 'ClientName', column: 'ClientName' }]);
  });

  it('records the data column that matched, even when the case differs', () => {
    const result = mergePartXml(
      docXml(para(run('{{ clientname }} {{clientname}}'))),
      { ClientName: 'Ada' },
      KEEP,
    );

    expect(result.values).toEqual([
      { placeholder: 'clientname', column: 'ClientName' },
      { placeholder: 'clientname', column: 'ClientName' },
    ]);
  });

  it('records a blank fallback with no column and skips a kept placeholder', () => {
    const blank = mergePartXml(docXml(para(run('A{{Ghost}}B'))), {}, { missing: 'blank' });
    expect(blank.values).toEqual([{ placeholder: 'Ghost', column: null }]);

    const kept = mergePartXml(docXml(para(run('{{Ghost}}'))), {}, KEEP);
    expect(kept.values).toEqual([]);
  });

  it('matches case-insensitively and ignores spaces around the name', () => {
    const result = mergePartXml(
      docXml(para(run('{{ clientname }}'))),
      {
        ClientName: 'Ada',
      },
      KEEP,
    );

    expect(plainText(result.xml)).toBe('Ada');
  });

  it('matches a column whose header contains a space', () => {
    const result = mergePartXml(
      docXml(para(run('{{Client Name}}'))),
      {
        'Client Name': 'Ada',
      },
      KEEP,
    );

    expect(plainText(result.xml)).toBe('Ada');
  });

  it('repairs a placeholder split across runs and keeps run formatting', () => {
    const xml = docXml(
      para(
        '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Dear {{Cli</w:t></w:r>',
        '<w:r><w:t xml:space="preserve">entName}}, wel</w:t></w:r>',
        '<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">come.</w:t></w:r>',
      ),
    );

    const result = mergePartXml(xml, { clientname: 'Ada' }, KEEP);

    expect(plainText(result.xml)).toBe('Dear Ada, welcome.');
    expect(result.xml).toContain('<w:b/>');
    expect(result.xml).toContain('<w:i/>');
    expect(result.xml).not.toContain('{{');
    expect(result.issues.map((issue) => issue.code)).toContain('SPLIT_RUN_REPAIRED');
  });

  it('replaces several placeholders, including two in one text node', () => {
    const result = mergePartXml(
      docXml(para(run('{{A}} and {{B}}, {{A}} again'))),
      {
        A: 'one',
        B: 'two',
      },
      KEEP,
    );

    expect(plainText(result.xml)).toBe('one and two, one again');
  });

  it('does not match a placeholder across a paragraph boundary', () => {
    const xml = docXml(
      `${para('<w:r><w:t xml:space="preserve">{{Na</w:t></w:r>')}${para('<w:r><w:t xml:space="preserve">me}}</w:t></w:r>')}`,
    );

    const result = mergePartXml(xml, { Name: 'Ada' }, KEEP);

    expect(plainText(result.xml)).toBe('{{Name}}');
    expect(result.xml).not.toContain('Ada');
  });

  it('merges inside a text box', () => {
    const textBox =
      '<w:p><w:r><w:drawing><w:txbxContent><w:p><w:r>' +
      '<w:t xml:space="preserve">{{CaseNumber}}</w:t>' +
      '</w:r></w:p></w:txbxContent></w:drawing></w:r></w:p>';

    const result = mergePartXml(docXml(textBox), { CaseNumber: '2024-001' }, KEEP);

    expect(plainText(result.xml)).toBe('2024-001');
  });

  it('keeps an unresolved placeholder by default and reports it once', () => {
    const result = mergePartXml(docXml(para(run('{{Ghost}} and {{Ghost}}'))), {}, KEEP);

    expect(plainText(result.xml)).toBe('{{Ghost}} and {{Ghost}}');
    expect(result.issues).toEqual([
      { code: 'UNRESOLVED_PLACEHOLDER', part: 'word/document.xml', placeholder: 'Ghost' },
    ]);
  });

  it('blanks an unresolved placeholder when asked', () => {
    const result = mergePartXml(docXml(para(run('A{{Ghost}}B'))), {}, { missing: 'blank' });

    expect(plainText(result.xml)).toBe('AB');
  });

  it('throws when an unresolved placeholder is an error', () => {
    expect(() =>
      mergePartXml(docXml(para(run('{{Ghost}}'))), {}, { missing: 'error' }),
    ).toThrowError(AppError);

    try {
      mergePartXml(docXml(para(run('{{Ghost}}'))), {}, { missing: 'error' });
    } catch (error) {
      expect((error as AppError).code).toBe('PLACEHOLDER_UNRESOLVED');
    }
  });

  it('escapes XML special characters in values', () => {
    const result = mergePartXml(
      docXml(para(run('{{Note}}'))),
      {
        Note: 'A & B <C> "D"',
      },
      KEEP,
    );

    expect(result.xml).toContain('A &amp; B &lt;C&gt; &quot;D&quot;');
    expect(plainText(result.xml)).toBe('A & B <C> "D"');
  });

  it('turns newlines into line breaks', () => {
    const result = mergePartXml(
      docXml(para(run('{{Address}}'))),
      {
        Address: '1 Main St\nSpringfield',
      },
      KEEP,
    );

    expect(result.xml).toContain('<w:br/>');
    const texts = [...result.xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((match) => match[1]);
    expect(texts).toEqual(['1 Main St', 'Springfield']);
  });

  it('strips characters that Word cannot store and reports them', () => {
    const result = mergePartXml(
      docXml(para(run('{{Note}}'))),
      {
        Note: 'Bad\u0007value',
      },
      KEEP,
    );

    expect(plainText(result.xml)).toBe('Badvalue');
    expect(result.issues.map((issue) => issue.code)).toContain('INVALID_XML_CHAR');
  });

  it('does not merge deleted tracked-change text', () => {
    const xml = docXml(para('<w:r><w:delText>{{Old}}</w:delText></w:r>'));

    const result = mergePartXml(xml, { Old: 'new' }, KEEP);

    expect(result.xml).toContain('{{Old}}');
    expect(result.xml).not.toContain('new');
  });

  it('leaves the part unchanged when it has no placeholders', () => {
    const xml = docXml(para(run('Plain text only.')));
    const result = mergePartXml(xml, { Name: 'Ada' }, KEEP);

    expect(result.xml).toBe(xml);
  });
});

describe('mergeRows', () => {
  it('merges the body, headers and footers for every row', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Body for {{ClientName}}'))),
      'word/header1.xml': headerXml(para(run('Case {{CaseNumber}}'))),
      'word/footer1.xml': footerXml(para(run('Page for {{ClientName}}'))),
    });

    const outputs = await mergeRows(template, [{ ClientName: 'Ada', CaseNumber: '2024-001' }], {
      fileNamePattern: '{{ClientName}}',
    });

    expect(outputs).toHaveLength(1);
    expect(outputs[0]?.fileName).toBe('Ada.docx');
    expect(await partPlainText(outputs[0]!.bytes, 'word/document.xml')).toBe('Body for Ada');
    expect(await partPlainText(outputs[0]!.bytes, 'word/header1.xml')).toBe('Case 2024-001');
    expect(await partPlainText(outputs[0]!.bytes, 'word/footer1.xml')).toBe('Page for Ada');
    expect(outputs[0]?.trace).toEqual([
      { row: 1, column: 'ClientName', placeholder: 'ClientName' },
      { row: 1, column: 'CaseNumber', placeholder: 'CaseNumber' },
    ]);
  });

  it('records one trace entry per placeholder for each row and uses mapped columns', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{ClientName}}, ref {{Reference}}'))),
      'word/header1.xml': headerXml(para(run('Client {{ClientName}}'))),
    });

    const outputs = await mergeRows(
      template,
      [
        { Name: 'Ada', ClientName: 'Ada', Reference: 'A-1' },
        { Name: 'Bob', ClientName: 'Bob', Reference: 'B-2' },
      ],
      {
        missing: 'keep',
        fileNamePattern: '{{ClientName}}',
        columnMap: { ClientName: 'Name', Reference: 'Reference' },
      },
    );

    expect(outputs[0]?.trace).toEqual([
      { row: 1, column: 'Name', placeholder: 'ClientName' },
      { row: 1, column: 'Reference', placeholder: 'Reference' },
    ]);
    expect(outputs[1]?.trace).toEqual([
      { row: 2, column: 'Name', placeholder: 'ClientName' },
      { row: 2, column: 'Reference', placeholder: 'Reference' },
    ]);
  });

  it('produces one unique file per row and keeps other package entries', async () => {
    const image = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const template = await buildDocx(
      { 'word/document.xml': docXml(para(run('Hi {{Name}}'))) },
      { 'word/media/image1.png': image },
    );

    const outputs = await mergeRows(template, [{ Name: 'Ada' }, { Name: 'Ada' }, { Name: '' }], {
      fileNamePattern: '{{Name}}_{{Index}}',
    });

    expect(outputs.map((output) => output.fileName)).toEqual([
      'Ada_1.docx',
      'Ada_2.docx',
      'Document_3.docx',
    ]);
    expect(await partPlainText(outputs[2]!.bytes, 'word/document.xml')).toBe('Hi ');

    const zip = await JSZip.loadAsync(outputs[0]!.bytes);
    const copied = await zip.file('word/media/image1.png')?.async('uint8array');
    expect(Array.from(copied ?? [])).toEqual(Array.from(image));
  });

  it('is deterministic: same input gives identical bytes', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Hi {{Name}}'))),
    });
    const rows = [{ Name: 'Ada' }];

    const first = await mergeRows(template, rows);
    const second = await mergeRows(template, rows);

    expect(first[0]?.fileName).toBe('Document_1.docx');
    expect(Array.from(first[0]!.bytes)).toEqual(Array.from(second[0]!.bytes));
  });

  it('rejects a file that is not a docx package', async () => {
    await expect(mergeRows(new Uint8Array([1, 2, 3]), [{}])).rejects.toBeInstanceOf(AppError);
  });

  it('rejects an empty file', async () => {
    await expect(mergeRows(new Uint8Array(), [{}])).rejects.toMatchObject({
      code: 'DOCX_INVALID',
    });
  });
});
