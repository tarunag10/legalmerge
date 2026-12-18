import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { conditionIsTrue, parseTemplate, splitItems, summariseBlocks } from './blocks';

describe('conditionIsTrue', () => {
  it('is true for normal text and false for empty or negative words', () => {
    expect(conditionIsTrue('yes')).toBe(true);
    expect(conditionIsTrue('Ada Lovelace')).toBe(true);
    expect(conditionIsTrue('1')).toBe(true);
    expect(conditionIsTrue('')).toBe(false);
    expect(conditionIsTrue('   ')).toBe(false);
    expect(conditionIsTrue('false')).toBe(false);
    expect(conditionIsTrue('FALSE')).toBe(false);
    expect(conditionIsTrue('no')).toBe(false);
    expect(conditionIsTrue('No')).toBe(false);
    expect(conditionIsTrue('0')).toBe(false);
  });
});

describe('splitItems', () => {
  it('splits on semicolons and line breaks, trims and drops empty items', () => {
    expect(splitItems('A; B; C')).toEqual(['A', 'B', 'C']);
    expect(splitItems('A\nB\r\nC')).toEqual(['A', 'B', 'C']);
    expect(splitItems('A ; ; B ;')).toEqual(['A', 'B']);
    expect(splitItems('')).toEqual([]);
    expect(splitItems(' ; \n ')).toEqual([]);
    expect(splitItems('one item')).toEqual(['one item']);
  });
});

describe('parseTemplate', () => {
  it('parses nested blocks and lists data names in template order', () => {
    const parsed = parseTemplate(
      'Hi {{ClientName}} {{#if Signed}}{{#each Items}}{{@index}}. {{.}} {{/each}}{{/if}} {{#unless Draft}}{{Ref}}{{/unless}}',
    );

    expect(parsed.hasBlocks).toBe(true);
    expect(parsed.hasLocals).toBe(true);
    expect(parsed.placeholders).toEqual(['ClientName', 'Signed', 'Items', 'Draft', 'Ref']);
    expect(summariseBlocks(parsed.blocks)).toEqual([
      { kind: 'if', field: 'Signed' },
      { kind: 'each', field: 'Items' },
      { kind: 'unless', field: 'Draft' },
    ]);
    expect(parsed.blocks[0]?.items.some((item) => item.type === 'block')).toBe(true);
  });

  it('reads an empty template and plain text', () => {
    const parsed = parseTemplate('Just text.');
    expect(parsed.hasBlocks).toBe(false);
    expect(parsed.hasLocals).toBe(false);
    expect(parsed.placeholders).toEqual([]);
  });

  it('rejects an unclosed block', () => {
    expect(() => parseTemplate('{{#if Signed}}Text')).toThrowError(AppError);
    try {
      parseTemplate('{{#if Signed}}Text');
    } catch (error) {
      expect((error as AppError).code).toBe('TEMPLATE_INVALID');
      expect((error as AppError).message).toContain('has no matching {{/if}}');
    }
  });

  it('rejects a closing tag that does not match the open block', () => {
    try {
      parseTemplate('{{#if Signed}}Text{{/each}}');
      throw new Error('expected an error');
    } catch (error) {
      expect((error as AppError).code).toBe('TEMPLATE_INVALID');
      expect((error as AppError).message).toContain('closes {{#if Signed}}');
    }
  });

  it('rejects a closing tag with no open block', () => {
    expect(() => parseTemplate('Text{{/if}}')).toThrowError('has no matching opening tag');
  });

  it('rejects a block tag with no field', () => {
    expect(() => parseTemplate('{{#if}}Text{{/if}}')).toThrowError('needs a column name');
  });

  it('rejects an unknown block directive', () => {
    expect(() => parseTemplate('{{#when Signed}}Text{{/when}}')).toThrowError('Unknown block tag');
  });

  it('rejects {{.}} and {{@index}} outside an each block', () => {
    expect(() => parseTemplate('Hello {{.}}')).toThrowError('only be used inside an {{#each}}');
    expect(() => parseTemplate('{{#if Signed}}{{@index}}{{/if}}')).toThrowError(
      'only be used inside an {{#each}}',
    );
  });

  it('lets a value tag that starts with a letter stay a placeholder', () => {
    const parsed = parseTemplate('{{Name}} {{#if Show}}x{{/if}}');
    expect(parsed.placeholders).toEqual(['Name', 'Show']);
  });
});
