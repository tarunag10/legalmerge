import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { collectMergeFieldNames, normalizeMergeFields, parseMergeFieldName } from './fields';
import { mergePartXml } from './merge';
import { collectPlaceholders } from './placeholders';
import { buildDocx, docXml, para, plainText, run } from './__fixtures__/docxBuilder';
import { inspectTemplate } from './validate';

const KEEP = { missing: 'keep' } as const;

function complexField(code: string, result = 'Ada', props = ''): string {
  const rPr = props ? `<w:rPr>${props}</w:rPr>` : '';
  return (
    '<w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
    `<w:r><w:instrText xml:space="preserve">${code}</w:instrText></w:r>` +
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
    `<w:r>${rPr}<w:t xml:space="preserve">${result}</w:t></w:r>` +
    '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
  );
}

describe('parseMergeFieldName', () => {
  it('reads unquoted, quoted and switched field codes', () => {
    expect(parseMergeFieldName(' MERGEFIELD ClientName ')).toBe('ClientName');
    expect(parseMergeFieldName(' MERGEFIELD "Client Name" \\* MERGEFORMAT ')).toBe('Client Name');
    expect(parseMergeFieldName('mergefield Case_Ref \\b \\f "Arial"')).toBe('Case_Ref');
  });

  it('returns null for other fields and bad names', () => {
    expect(parseMergeFieldName(' PAGE ')).toBeNull();
    expect(parseMergeFieldName(' MERGEFIELD ')).toBeNull();
    expect(parseMergeFieldName(' MERGEFIELD "Broken ')).toBeNull();
    expect(parseMergeFieldName(' MERGEFIELD {{Name}} ')).toBeNull();
    expect(parseMergeFieldName(` MERGEFIELD ${'a'.repeat(201)} `)).toBeNull();
  });
});

describe('normalizeMergeFields', () => {
  it('converts a simple MERGEFIELD field and keeps its run formatting', () => {
    const xml = docXml(
      para(
        run('Dear '),
        '<w:fldSimple w:instr=" MERGEFIELD ClientName \\* MERGEFORMAT "><w:r><w:rPr><w:b/></w:rPr><w:t>Ada</w:t></w:r></w:fldSimple>',
      ),
    );

    const normalized = normalizeMergeFields(xml);

    expect(plainText(normalized)).toBe('Dear {{ClientName}}');
    expect(normalized).toContain('<w:b/>');
    expect(normalized).not.toContain('MERGEFIELD');
    expect(normalized).not.toContain('fldSimple');
  });

  it('converts a complex MERGEFIELD field and removes its field codes', () => {
    const xml = docXml(
      para(run('Dear '), complexField(' MERGEFIELD ClientName ', 'Ada', '<w:i/>')),
    );

    const normalized = normalizeMergeFields(xml);

    expect(plainText(normalized)).toBe('Dear {{ClientName}}');
    expect(normalized).toContain('<w:i/>');
    expect(normalized).not.toContain('fldChar');
    expect(normalized).not.toContain('instrText');
    expect(normalized).not.toContain('MERGEFIELD');
  });

  it('joins a field code split across runs and reads a quoted name', () => {
    const xml = docXml(
      para(
        '<w:r><w:fldChar w:fldCharType="begin"/></w:r>',
        '<w:r><w:instrText xml:space="preserve"> MERGE</w:instrText></w:r>',
        '<w:r><w:instrText xml:space="preserve">FIELD "Client</w:instrText></w:r>',
        '<w:r><w:instrText xml:space="preserve"> Name" \\* MERGEFORMAT </w:instrText></w:r>',
        '<w:r><w:fldChar w:fldCharType="separate"/></w:r>',
        run('Ada'),
        '<w:r><w:fldChar w:fldCharType="end"/></w:r>',
      ),
    );

    expect(collectMergeFieldNames(xml)).toEqual(['Client Name']);
    expect(plainText(normalizeMergeFields(xml))).toBe('{{Client Name}}');
  });

  it('leaves other fields and the word MERGEFIELD in plain text alone', () => {
    const simplePage = '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>';
    const complexDate =
      '<w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
      '<w:r><w:instrText xml:space="preserve"> DATE </w:instrText></w:r>' +
      '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
      run('2026-01-01') +
      '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
    const xml = docXml(para(run('The word MERGEFIELD is plain text. '), simplePage, complexDate));

    expect(normalizeMergeFields(xml)).toBe(xml);
    expect(collectMergeFieldNames(xml)).toEqual([]);
  });

  it('leaves a complex field that spans paragraphs unchanged', () => {
    const xml = docXml(
      para('<w:r><w:fldChar w:fldCharType="begin"/></w:r>') +
        para('<w:r><w:instrText xml:space="preserve"> MERGEFIELD ClientName </w:instrText></w:r>') +
        para('<w:r><w:fldChar w:fldCharType="end"/></w:r>'),
    );

    expect(normalizeMergeFields(xml)).toBe(xml);
  });
});

describe('mergePartXml with MERGEFIELD fields', () => {
  it('fills a simple field and records the source trace', () => {
    const xml = docXml(
      para(
        '<w:fldSimple w:instr=" MERGEFIELD ClientName "><w:r><w:t>Ada</w:t></w:r></w:fldSimple>',
      ),
    );

    const result = mergePartXml(xml, { ClientName: 'Bob' }, KEEP);

    expect(plainText(result.xml)).toBe('Bob');
    expect(result.xml).not.toContain('MERGEFIELD');
    expect(result.issues).toEqual([]);
    expect(result.values).toEqual([{ placeholder: 'ClientName', column: 'ClientName' }]);
  });

  it('fills a complex field and a placeholder in the same paragraph', () => {
    const xml = docXml(
      para(
        complexField(' MERGEFIELD "Client Name" \\* MERGEFORMAT ', 'Ada'),
        run(' in {{CaseNumber}}'),
      ),
    );

    const result = mergePartXml(xml, { 'Client Name': 'Bob', CaseNumber: 'A-1' }, KEEP);

    expect(plainText(result.xml)).toBe('Bob in A-1');
    expect(result.values).toEqual([
      { placeholder: 'Client Name', column: 'Client Name' },
      { placeholder: 'CaseNumber', column: 'CaseNumber' },
    ]);
  });

  it('applies the missing rule to a field with no matching column', () => {
    const xml = docXml(para(complexField(' MERGEFIELD Ghost ')));
    const keep = mergePartXml(xml, {}, KEEP);
    const blank = mergePartXml(xml, {}, { missing: 'blank' });

    expect(plainText(keep.xml)).toBe('{{Ghost}}');
    expect(plainText(blank.xml)).toBe('');
    expect(() => mergePartXml(xml, {}, { missing: 'error' })).toThrowError(AppError);
  });

  it('works inside a conditional block', () => {
    const xml = docXml(
      para(run('{{#if Signed}}'), complexField(' MERGEFIELD ClientName '), run('{{/if}}')),
    );

    const shown = mergePartXml(xml, { Signed: 'yes', ClientName: 'Ada' }, KEEP);
    const hidden = mergePartXml(xml, { Signed: '', ClientName: 'Ada' }, KEEP);

    expect(plainText(shown.xml)).toBe('Ada');
    expect(plainText(hidden.xml)).toBe('');
  });

  it('keeps the placeholder name readable when a field has no column', () => {
    const xml = docXml(para(complexField(' MERGEFIELD ClientName ')));

    expect(mergePartXml(xml, {}, KEEP).issues).toEqual([
      {
        code: 'UNRESOLVED_PLACEHOLDER',
        part: 'word/document.xml',
        placeholder: 'ClientName',
      },
    ]);
  });
});

describe('inspectTemplate with MERGEFIELD fields', () => {
  it('lists field names as placeholders and does not add a health warning', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(
        para(
          '<w:fldSimple w:instr=" MERGEFIELD ClientName "><w:r><w:t>Ada</w:t></w:r></w:fldSimple>',
          complexField(' MERGEFIELD "Client Name" '),
          run('{{Address}}'),
        ),
      ),
    });

    const inspection = await inspectTemplate(template);

    expect(inspection.placeholders).toEqual(['ClientName', 'Client Name', 'Address']);
    expect(inspection.mergeFields).toEqual(['ClientName', 'Client Name']);
    expect(inspection.health).toEqual([]);
  });

  it('lists a field name in collectPlaceholders', () => {
    const xml = docXml(para(run('Dear '), complexField(' MERGEFIELD ClientName ')));

    expect(collectPlaceholders(xml)).toEqual(['ClientName']);
  });

  it('keeps the health warning for a field that cannot be read', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(
        para('<w:r><w:instrText> MERGEFIELD ClientName </w:instrText></w:r>'),
      ),
    });

    expect((await inspectTemplate(template)).health).toEqual(['merge-fields']);
  });
});
