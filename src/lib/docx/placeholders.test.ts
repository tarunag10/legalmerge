import { describe, expect, it } from 'vitest';
import { collectPlaceholders } from './placeholders';
import { detectPlaceholders, inspectTemplate } from './validate';
import { buildDocx, docXml, footerXml, headerXml, para, run } from './__fixtures__/docxBuilder';

describe('collectPlaceholders', () => {
  it('reads a placeholder that is split across runs', () => {
    const xml = docXml(
      para('<w:r><w:t xml:space="preserve">{{Client</w:t></w:r>', '<w:r><w:t>Name}}</w:t></w:r>'),
    );

    expect(collectPlaceholders(xml)).toEqual(['ClientName']);
  });

  it('does not invent a placeholder across paragraphs', () => {
    const xml = docXml(`${para(run('{{Na'))}${para(run('me}}'))}`);

    expect(collectPlaceholders(xml)).toEqual([]);
  });

  it('lists each name once, in order', () => {
    const xml = docXml(para(run('{{B}} {{A}} {{b}}')));

    expect(collectPlaceholders(xml)).toEqual(['B', 'A']);
  });

  it('ignores empty braces', () => {
    const xml = docXml(para(run('{{}} {{   }}')));

    expect(collectPlaceholders(xml)).toEqual([]);
  });

  it('lists block fields but not closing tags or local names', () => {
    const xml = docXml(
      para(
        run(
          '{{#if Signed}}{{ClientName}}{{/if}} {{#each Items}}{{.}} {{@index}}{{/each}} {{#unless Draft}}x{{/unless}}',
        ),
      ),
    );

    expect(collectPlaceholders(xml)).toEqual(['Signed', 'ClientName', 'Items', 'Draft']);
  });

  it('throws TEMPLATE_INVALID when block tags do not pair up', () => {
    const xml = docXml(para(run('{{#if Signed}}Text')));

    expect(() => collectPlaceholders(xml)).toThrowError('has no matching');
  });
});

describe('inspectTemplate', () => {
  it('reads placeholders from the body, headers and footers', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('{{ClientName}}'))),
      'word/header1.xml': headerXml(para(run('{{CaseNumber}}'))),
      'word/header2.xml': headerXml(para(run('{{ClientName}}'))),
      'word/footer1.xml': footerXml(para(run('{{FirmName}}'))),
    });

    const inspection = await inspectTemplate(template);

    expect(inspection.placeholders).toEqual(['ClientName', 'FirmName', 'CaseNumber']);
    expect(inspection.parts).toEqual([
      'word/document.xml',
      'word/footer1.xml',
      'word/header1.xml',
      'word/header2.xml',
    ]);
  });

  it('detectPlaceholders returns names only', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Hello {{Name}}'))),
    });

    await expect(detectPlaceholders(template)).resolves.toEqual(['Name']);
  });

  it('rejects a package without a document body', async () => {
    const template = await buildDocx({ 'word/styles.xml': '<w:styles/>' });

    await expect(inspectTemplate(template)).rejects.toMatchObject({ code: 'DOCX_INVALID' });
  });

  it('reports block fields as placeholders and lists the blocks once', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(
        para(run('{{#if Signed}}{{ClientName}}{{/if}} {{#each Items}}{{.}}{{/each}}')),
      ),
      'word/header1.xml': headerXml(para(run('{{#if Signed}}{{FirmName}}{{/if}}'))),
    });

    const inspection = await inspectTemplate(template);

    expect(inspection.placeholders).toEqual(['Signed', 'ClientName', 'Items', 'FirmName']);
    expect(inspection.blocks).toEqual([
      { kind: 'if', field: 'Signed' },
      { kind: 'each', field: 'Items' },
    ]);
  });

  it('rejects a template with an invalid block structure', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('{{#if Signed}}Text'))),
    });

    await expect(inspectTemplate(template)).rejects.toMatchObject({ code: 'TEMPLATE_INVALID' });
  });
});
