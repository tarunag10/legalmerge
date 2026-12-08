import { describe, expect, it } from 'vitest';
import { expandFileName, sanitizeFileNamePart, uniqueFileName } from './naming';

describe('sanitizeFileNamePart', () => {
  it('replaces characters that are illegal in a file name', () => {
    expect(sanitizeFileNamePart('A/B:C*D?"<>|E')).toBe('A_B_C_D_E');
  });

  it('replaces control characters and trims dots and spaces', () => {
    expect(sanitizeFileNamePart('  ..Hello\u0000World..  ')).toBe('Hello_World');
  });

  it('keeps letters from every script', () => {
    expect(sanitizeFileNamePart('José Müller')).toBe('José Müller');
  });
});

describe('expandFileName', () => {
  it('expands columns and the row index', () => {
    expect(expandFileName('{{Name}}_{{Index}}', { Name: 'Ada Lovelace' }, 2)).toBe(
      'Ada Lovelace_2.docx',
    );
  });

  it('falls back to Document_N when the pattern produces nothing', () => {
    expect(expandFileName('{{Missing}}', { Other: 'x' }, 3)).toBe('Document_3.docx');
  });

  it('falls back when the pattern is empty', () => {
    expect(expandFileName('', {}, 1)).toBe('Document_1.docx');
  });

  it('adds exactly one .docx extension', () => {
    expect(expandFileName('{{Name}}.docx', { Name: 'Ada' }, 1)).toBe('Ada.docx');
  });

  it('sanitises the value, not the pattern text', () => {
    expect(expandFileName('Letter {{Name}}', { Name: 'A/B' }, 1)).toBe('Letter A_B.docx');
  });

  it('prefixes reserved Windows names', () => {
    expect(expandFileName('{{Name}}', { Name: 'CON' }, 1)).toBe('_CON.docx');
  });

  it('trims separators left by missing columns', () => {
    expect(expandFileName('{{A}}_{{B}}', { A: 'only' }, 1)).toBe('only.docx');
  });

  it('caps very long names', () => {
    const name = expandFileName('{{Name}}', { Name: 'a'.repeat(400) }, 1);
    expect(name.length).toBeLessThanOrEqual(120 + '.docx'.length);
  });
});

describe('uniqueFileName', () => {
  it('adds -2, -3 on collisions and compares case-insensitively', () => {
    const taken = new Set<string>();
    expect(uniqueFileName('Ada.docx', taken)).toBe('Ada.docx');
    expect(uniqueFileName('Ada.docx', taken)).toBe('Ada-2.docx');
    expect(uniqueFileName('ada.docx', taken)).toBe('ada-3.docx');
  });
});
