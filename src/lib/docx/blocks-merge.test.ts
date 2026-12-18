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

function tableRow(...cells: string[]): string {
  return `<w:tr>${cells.map((cell) => `<w:tc>${cell}</w:tc>`).join('')}</w:tr>`;
}

function table(...rows: string[]): string {
  return `<w:tbl>${rows.join('')}</w:tbl>`;
}

describe('conditional blocks', () => {
  it('shows and hides an inline if block by the truth of the value', () => {
    const xml = docXml(para(run('Dear {{ClientName}},{{#if Premium}} welcome back{{/if}}.')));

    const shown = mergePartXml(xml, { ClientName: 'Ada', Premium: 'yes' }, KEEP);
    const hidden = mergePartXml(xml, { ClientName: 'Ada', Premium: 'no' }, KEEP);
    const blank = mergePartXml(xml, { ClientName: 'Ada', Premium: '' }, KEEP);

    expect(plainText(shown.xml)).toBe('Dear Ada, welcome back.');
    expect(plainText(hidden.xml)).toBe('Dear Ada,.');
    expect(plainText(blank.xml)).toBe('Dear Ada,.');
    expect(shown.xml).not.toContain('{{');
  });

  it('inverts the test for an unless block', () => {
    const xml = docXml(para(run('{{#unless Draft}}Final{{/unless}}')));

    expect(plainText(mergePartXml(xml, { Draft: 'no' }, KEEP).xml)).toBe('Final');
    expect(plainText(mergePartXml(xml, { Draft: 'yes' }, KEEP).xml)).toBe('');
  });

  it('evaluates missing condition fields with the missing rule', () => {
    const ifXml = docXml(para(run('{{#if Missing}}A{{/if}}')));
    const unlessXml = docXml(para(run('{{#unless Missing}}A{{/unless}}')));

    const kept = mergePartXml(ifXml, {}, KEEP);
    expect(plainText(kept.xml)).toBe('A');
    expect(kept.issues).toEqual([
      {
        code: 'UNRESOLVED_PLACEHOLDER',
        part: 'word/document.xml',
        placeholder: 'Missing',
      },
    ]);
    expect(plainText(mergePartXml(unlessXml, {}, KEEP).xml)).toBe('A');

    expect(plainText(mergePartXml(ifXml, {}, { missing: 'blank' }).xml)).toBe('');
    expect(plainText(mergePartXml(unlessXml, {}, { missing: 'blank' }).xml)).toBe('A');

    expect(() => mergePartXml(ifXml, {}, { missing: 'error' })).toThrowError(AppError);
    try {
      mergePartXml(ifXml, {}, { missing: 'error' });
    } catch (error) {
      expect((error as AppError).code).toBe('PLACEHOLDER_UNRESOLVED');
    }
  });

  it('removes tag-only paragraphs and keeps the content paragraph', () => {
    const xml = docXml(
      `${para(run('{{#if Signed}}'))}${para(run('Signed by {{ClientName}}.'))}${para(run('{{/if}}'))}${para(run('End.'))}`,
    );

    const shown = mergePartXml(xml, { Signed: 'yes', ClientName: 'Ada' }, KEEP);
    expect(plainText(shown.xml)).toBe('Signed by Ada.End.');
    expect(shown.xml.match(/<w:p>/g)).toHaveLength(2);
    expect(shown.xml).not.toContain('{{');

    const hidden = mergePartXml(xml, { Signed: '', ClientName: 'Ada' }, KEEP);
    expect(plainText(hidden.xml)).toBe('End.');
    expect(hidden.xml.match(/<w:p>/g)).toHaveLength(1);
  });

  it('repairs a block tag split across runs', () => {
    const xml = docXml(
      para(
        '<w:r><w:t xml:space="preserve">{{#if </w:t></w:r>',
        '<w:r><w:t xml:space="preserve">Show}}Yes{{/if}}</w:t></w:r>',
      ),
    );

    const result = mergePartXml(xml, { Show: 'yes' }, KEEP);
    expect(plainText(result.xml)).toBe('Yes');
    expect(result.xml).not.toContain('{{');
  });

  it('traces a value tag inside a shown branch', () => {
    const xml = docXml(para(run('{{#if Signed}}{{Signed}}{{/if}}')));
    const result = mergePartXml(xml, { Signed: 'yes' }, KEEP);

    expect(plainText(result.xml)).toBe('yes');
    expect(result.values).toEqual([{ placeholder: 'Signed', column: 'Signed' }]);
  });
});

describe('repeat blocks', () => {
  it('repeats inline content with the item and its position', () => {
    const xml = docXml(para(run('{{#each Items}}[{{@index}}:{{.}}]{{/each}}')));
    const result = mergePartXml(xml, { Items: 'Alpha; Beta; Gamma' }, KEEP);

    expect(plainText(result.xml)).toBe('[1:Alpha][2:Beta][3:Gamma]');
    expect(result.values.slice(0, 2)).toEqual([
      { placeholder: '@index', column: null },
      { placeholder: '.', column: 'Items' },
    ]);
    expect(result.issues).toEqual([]);
  });

  it('splits items on line breaks as well as semicolons', () => {
    const xml = docXml(para(run('{{#each Items}}({{.}}){{/each}}')));
    const result = mergePartXml(xml, { Items: 'One\nTwo\r\nThree' }, KEEP);

    expect(plainText(result.xml)).toBe('(One)(Two)(Three)');
  });

  it('removes the block when the list is empty', () => {
    const xml = docXml(para(run('A{{#each Items}}[{{.}}]{{/each}}B')));
    expect(plainText(mergePartXml(xml, { Items: ' ; ' }, KEEP).xml)).toBe('AB');
  });

  it('does not re-read placeholder braces or markup inside an item', () => {
    const xml = docXml(para(run('{{#each Items}}{{.}}{{/each}}')));
    const result = mergePartXml(xml, { Items: '{{Name}} & <x>', Name: 'Ada' }, KEEP);

    expect(result.xml).toContain('&amp;');
    expect(plainText(result.xml)).toBe('{{Name}} & <x>');
  });

  it('turns a line break in a repeated value into a Word line break', () => {
    const xml = docXml(para(run('{{#each Items}}{{Note}}{{/each}}')));
    const result = mergePartXml(xml, { Items: 'A', Note: 'One\nTwo' }, KEEP);

    expect(plainText(result.xml)).toBe('OneTwo');
    expect(result.xml).toContain('<w:br/>');
  });

  it('evaluates a missing repeat field with the missing rule', () => {
    const xml = docXml(para(run('{{#each Missing}}[{{.}}]{{/each}}')));

    const kept = mergePartXml(xml, {}, KEEP);
    expect(plainText(kept.xml)).toBe('[{{.}}]');
    expect(kept.issues.map((issue) => issue.placeholder)).toContain('Missing');

    expect(plainText(mergePartXml(xml, {}, { missing: 'blank' }).xml)).toBe('');
    expect(() => mergePartXml(xml, {}, { missing: 'error' })).toThrowError(AppError);
  });

  it('repeats the paragraphs between the tags and drops the tag paragraphs', () => {
    const xml = docXml(
      `${para(run('{{#each Items}}'))}${para(run('{{@index}}: {{.}}'))}${para(run('{{/each}}'))}${para(run('End'))}`,
    );

    const result = mergePartXml(xml, { Items: 'A; B' }, KEEP);

    expect(plainText(result.xml)).toBe('1: A2: BEnd');
    expect(result.xml.match(/<w:p>/g)).toHaveLength(3);
    expect(result.xml).not.toContain('{{');
  });

  it('repeats a whole table row for each item and keeps the header row', () => {
    const xml = docXml(
      table(
        tableRow(para(run('Item')), para(run('Owner'))),
        tableRow(
          para(run('{{#each Items}}')),
          para(run('{{@index}}. {{.}}')),
          para(run('{{ClientName}} {{/each}}')),
        ),
      ),
    );

    const result = mergePartXml(xml, { Items: 'A; B', ClientName: 'Ada' }, KEEP);

    expect(plainText(result.xml)).toContain('ItemOwner');
    expect(plainText(result.xml)).toContain('1. A');
    expect(plainText(result.xml)).toContain('2. B');
    expect(result.xml.match(/<w:tr>/g)).toHaveLength(3);
    expect(result.xml).not.toContain('{{');
  });

  it('removes the table row when every list is empty', () => {
    const xml = docXml(
      table(
        tableRow(para(run('Header'))),
        tableRow(para(run('{{#each Items}}')), para(run('{{.}}')), para(run('{{/each}}'))),
      ),
    );

    const result = mergePartXml(xml, { Items: '' }, KEEP);
    expect(result.xml.match(/<w:tr>/g)).toHaveLength(1);
    expect(plainText(result.xml)).toBe('Header');
  });

  it('records one trace entry for the item column of a repeat row', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('{{#each Items}}{{.}}{{/each}}'))),
    });

    const outputs = await mergeRows(template, [{ Items: 'A; B; C' }]);

    expect(outputs[0]?.trace).toEqual([{ row: 1, column: 'Items', placeholder: '.' }]);
    expect(outputs[0]?.text).toBe('ABC');
  });
});

describe('nested blocks', () => {
  it('puts an inline block inside a repeated paragraph', () => {
    const xml = docXml(
      `${para(run('{{#each Items}}'))}${para(run('{{#if Show}}* {{.}}{{/if}}'))}${para(run('{{/each}}'))}`,
    );

    const shown = mergePartXml(xml, { Items: 'A; B', Show: 'yes' }, KEEP);
    expect(plainText(shown.xml)).toBe('* A* B');

    const hidden = mergePartXml(xml, { Items: 'A; B', Show: 'no' }, KEEP);
    expect(plainText(hidden.xml)).toBe('');
  });

  it('puts a repeat block inside a block-level if', () => {
    const xml = docXml(
      `${para(run('{{#if Show}}'))}${para(run('{{#each Items}}'))}${para(run('{{.}}'))}${para(run('{{/each}}'))}${para(run('{{/if}}'))}`,
    );

    const shown = mergePartXml(xml, { Show: 'yes', Items: 'A; B' }, KEEP);
    expect(plainText(shown.xml)).toBe('AB');
    expect(shown.xml.match(/<w:p>/g)).toHaveLength(2);

    const hidden = mergePartXml(xml, { Show: '', Items: 'A; B' }, KEEP);
    expect(plainText(hidden.xml)).toBe('');
    expect(hidden.xml.match(/<w:p>/g)).toBeNull();
  });

  it('rejects two blocks that cover the same paragraph range or table row', () => {
    const xml = docXml(
      table(
        tableRow(
          para(run('{{#if Show}}')),
          para(run('{{#each Items}}')),
          para(run('{{/each}}')),
          para(run('{{/if}}')),
        ),
      ),
    );

    expect(() => mergePartXml(xml, { Show: 'yes', Items: 'A' }, KEEP)).toThrowError(AppError);
    try {
      mergePartXml(xml, { Show: 'yes', Items: 'A' }, KEEP);
    } catch (error) {
      expect((error as AppError).code).toBe('TEMPLATE_INVALID');
      expect((error as AppError).message).toContain('cover the same paragraph or table row');
    }
  });
});

describe('blocks in all parts', () => {
  it('expands blocks in the body, headers and footers', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Body {{#if Show}}yes{{/if}}'))),
      'word/header1.xml': headerXml(para(run('{{#each Items}}{{.}} {{/each}}'))),
      'word/footer1.xml': footerXml(para(run('{{#unless Draft}}Final{{/unless}}'))),
    });

    const outputs = await mergeRows(template, [
      { Show: 'yes', Items: 'A; B', Draft: 'no' },
      { Show: '', Items: '', Draft: 'yes' },
    ]);

    expect(await partPlainText(outputs[0]!.bytes, 'word/document.xml')).toBe('Body yes');
    expect(await partPlainText(outputs[0]!.bytes, 'word/header1.xml')).toBe('A B ');
    expect(await partPlainText(outputs[0]!.bytes, 'word/footer1.xml')).toBe('Final');

    expect(await partPlainText(outputs[1]!.bytes, 'word/document.xml')).toBe('Body ');
    expect(await partPlainText(outputs[1]!.bytes, 'word/header1.xml')).toBe('');
    expect(await partPlainText(outputs[1]!.bytes, 'word/footer1.xml')).toBe('');
  });
});
