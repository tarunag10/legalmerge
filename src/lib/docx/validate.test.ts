import { describe, expect, it } from 'vitest';
import { declareZipSize, renameZipEntry } from '../__fixtures__/zipBytes';
import { AppError } from '../errors';
import { buildDocx, docXml, headerXml, para, run } from './__fixtures__/docxBuilder';
import { detectPlaceholders, inspectTemplate } from './validate';

describe('inspectTemplate input checks', () => {
  it('rejects empty bytes with DOCX_INVALID', async () => {
    await expect(inspectTemplate(new Uint8Array())).rejects.toBeInstanceOf(AppError);
    await expect(inspectTemplate(new Uint8Array())).rejects.toMatchObject({
      code: 'DOCX_INVALID',
    });
  });

  it('rejects bytes that are not a zip with DOCX_INVALID', async () => {
    const garbage = new TextEncoder().encode('not a docx');
    await expect(inspectTemplate(garbage)).rejects.toMatchObject({ code: 'DOCX_INVALID' });
  });

  it('rejects a zip that has no word/document.xml with DOCX_INVALID', async () => {
    const withoutBody = await buildDocx({ 'docProps/core.xml': '<cp:coreProperties/>' });
    await expect(inspectTemplate(withoutBody)).rejects.toMatchObject({ code: 'DOCX_INVALID' });
  });

  it('returns placeholders from body and header without duplicates', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}, case {{Case}}'))),
      'word/header1.xml': headerXml(para(run('Header {{Name}}'))),
    });

    await expect(detectPlaceholders(template)).resolves.toEqual(['Name', 'Case']);
  });

  it('reports an empty placeholder list for a body without placeholders', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('No fields here'))),
    });

    const inspection = await inspectTemplate(template);
    expect(inspection.placeholders).toEqual([]);
    expect(inspection.blocks).toEqual([]);
    expect(inspection.health).toEqual([]);
  });

  it('rejects a zip-slip entry name that JSZip renamed on load', async () => {
    const template = await buildDocx(
      { 'word/document.xml': docXml(para(run('Dear {{Name}}'))) },
      { 'aa/evil.bin': new Uint8Array([1]) },
    );
    const slipped = renameZipEntry(template, 'aa/evil.bin', '../evil.bin');

    await expect(inspectTemplate(slipped)).rejects.toMatchObject({ code: 'DOCX_INVALID' });
  });

  it('rejects a package whose declared size is over the limit before inflating it', async () => {
    const template = await buildDocx({ 'word/document.xml': docXml(para(run('Dear {{Name}}'))) });
    const declared = declareZipSize(template, 200 * 1024 * 1024 + 1);

    await expect(inspectTemplate(declared)).rejects.toMatchObject({ code: 'DOCX_TOO_LARGE' });
  });

  it('reads a large entry within the budget', async () => {
    const big = new Uint8Array(1024 * 1024);
    const template = await buildDocx(
      { 'word/document.xml': docXml(para(run('Dear {{Name}}'))) },
      { 'word/media/big.bin': big },
    );

    const inspection = await inspectTemplate(template);
    expect(inspection.placeholders).toEqual(['Name']);
    expect(inspection.package.entries.get('word/media/big.bin')?.length).toBe(big.length);
  });
});
