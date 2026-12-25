import { describe, expect, it } from 'vitest';
import { extractText } from './text';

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
