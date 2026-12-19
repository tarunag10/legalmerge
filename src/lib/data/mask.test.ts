import { describe, expect, it } from 'vitest';
import { formatRowPreview, maskDocumentText, maskValue, MASKED_TEXT, MASKED_VALUE } from './mask';

describe('maskValue', () => {
  it('returns the value when masking is off', () => {
    expect(maskValue('Ada Lovelace', false)).toBe('Ada Lovelace');
  });

  it('hides a non-empty value when masking is on', () => {
    expect(maskValue('Ada Lovelace', true)).toBe(MASKED_VALUE);
  });

  it('keeps empty and whitespace-only values when masking is on', () => {
    expect(maskValue('', true)).toBe('');
    expect(maskValue('   ', true)).toBe('   ');
  });
});

describe('formatRowPreview', () => {
  const row = { Name: 'Ada Lovelace', Note: '', Code: 'A-1' };

  it('shows column names and values when masking is off', () => {
    expect(formatRowPreview(row)).toBe('Name: Ada Lovelace | Note:  | Code: A-1');
  });

  it('hides every non-empty value and keeps column names when masking is on', () => {
    expect(formatRowPreview(row, true)).toBe(
      `Name: ${MASKED_VALUE} | Note:  | Code: ${MASKED_VALUE}`,
    );
  });

  it('handles an empty row', () => {
    expect(formatRowPreview({}, true)).toBe('');
  });
});

describe('maskDocumentText', () => {
  it('returns the text when masking is off', () => {
    expect(maskDocumentText('Dear Ada,', false)).toBe('Dear Ada,');
  });

  it('returns the hidden message when masking is on', () => {
    expect(maskDocumentText('Dear Ada,', true)).toBe(MASKED_TEXT);
  });

  it('keeps empty text empty when masking is on', () => {
    expect(maskDocumentText('', true)).toBe('');
    expect(maskDocumentText('   ', true)).toBe('   ');
  });
});
