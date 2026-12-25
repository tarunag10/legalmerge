import { describe, expect, it } from 'vitest';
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
});
