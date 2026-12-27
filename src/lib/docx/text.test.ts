import { describe, expect, it } from 'vitest';
import { decodeXmlText, extractText, isXmlCodePoint, sanitizeValue } from './text';

const wrap = (body: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;

describe('extractText', () => {
  it('puts one line per paragraph and decodes XML text', () => {
    const xml = wrap(
      '<w:p><w:r><w:t>Dear </w:t></w:r><w:r><w:t>Ada &amp; Co</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t>Case A-1</w:t></w:r></w:p>',
    );

    expect(extractText(xml)).toBe('Dear Ada & Co\nCase A-1');
  });

  it('keeps a tab and a line break inside a paragraph', () => {
    const xml = wrap(
      '<w:p><w:r><w:t>Case </w:t><w:tab/><w:t>A-1</w:t><w:br/><w:t>Next</w:t></w:r></w:p>',
    );

    expect(extractText(xml)).toBe('Case \tA-1\nNext');
  });

  it('drops markup and field codes', () => {
    const xml = wrap(
      '<w:p><w:r><w:t>Total: </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:t>7</w:t></w:r></w:p>',
    );

    expect(extractText(xml)).toBe('Total: PAGE7');
  });

  it('gives an empty string for a part with no text', () => {
    expect(extractText(wrap(''))).toBe('');
    expect(extractText('')).toBe('');
  });
});

describe('decodeXmlText', () => {
  it('decodes the five XML entities', () => {
    expect(decodeXmlText('a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;')).toBe(
      `a & b <c> "d" 'e'`,
    );
  });

  it('keeps an unknown entity and does not read Object.prototype', () => {
    expect(decodeXmlText('&constructor; &toString; &unknown;')).toBe(
      '&constructor; &toString; &unknown;',
    );
  });

  it('keeps an invalid numeric reference as written instead of throwing', () => {
    expect(decodeXmlText('&#0;')).toBe('&#0;');
    expect(decodeXmlText('&#xD800;')).toBe('&#xD800;');
    expect(decodeXmlText('&#x110000;')).toBe('&#x110000;');
    expect(decodeXmlText('&#xFFFE;')).toBe('&#xFFFE;');
    expect(decodeXmlText('&#x1F600;')).toBe('\u{1F600}');
  });
});

describe('isXmlCodePoint', () => {
  it('matches XML 1.0 character rules', () => {
    expect(isXmlCodePoint(0x9)).toBe(true);
    expect(isXmlCodePoint(0x1f)).toBe(false);
    expect(isXmlCodePoint(0x20)).toBe(true);
    expect(isXmlCodePoint(0xd800)).toBe(false);
    expect(isXmlCodePoint(0xfffe)).toBe(false);
    expect(isXmlCodePoint(0x10ffff)).toBe(true);
    expect(isXmlCodePoint(0x110000)).toBe(false);
  });
});

describe('sanitizeValue', () => {
  it('drops invalid XML characters and counts them', () => {
    expect(sanitizeValue('Bad\u0007value\uFFFE')).toEqual({ text: 'Badvalue', removed: 2 });
  });

  it('drops lone surrogates but keeps a valid pair', () => {
    const loneHigh = `A${String.fromCharCode(0xd83d)}B`;
    const loneLow = `C${String.fromCharCode(0xde00)}D`;
    expect(sanitizeValue(loneHigh)).toEqual({ text: 'AB', removed: 1 });
    expect(sanitizeValue(loneLow)).toEqual({ text: 'CD', removed: 1 });
    expect(sanitizeValue('Smile \u{1F600}')).toEqual({ text: 'Smile \u{1F600}', removed: 0 });
  });
});
