import { describe, expect, it } from 'vitest';
import { buildDocx, docXml, headerXml, para, run } from './__fixtures__/docxBuilder';
import { inspectTemplate } from './validate';

describe('inspectTemplate health check', () => {
  it('reports no health issues for a clean template', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}'))),
    });

    const inspection = await inspectTemplate(template);

    expect(inspection.health).toEqual([]);
  });

  it('flags tracked changes in the body and a header once', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(
        para('<w:ins w:id="1" w:author="Ada"><w:r><w:t>New</w:t></w:r></w:ins>'),
      ),
      'word/header1.xml': headerXml(
        para('<w:del w:id="2" w:author="Ada"><w:r><w:delText>Old</w:delText></w:r></w:del>'),
      ),
    });

    const inspection = await inspectTemplate(template);

    expect(inspection.health).toEqual(['tracked-changes']);
  });

  it('flags comments only when comments.xml holds a comment', async () => {
    const withComment = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}'))),
      'word/comments.xml':
        '<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="1" w:author="Ada"><w:p><w:r><w:t>Check this</w:t></w:r></w:p></w:comment></w:comments>',
    });
    const emptyComments = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}'))),
      'word/comments.xml':
        '<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>',
    });

    expect((await inspectTemplate(withComment)).health).toEqual(['comments']);
    expect((await inspectTemplate(emptyComments)).health).toEqual([]);
  });

  it('flags content controls in a mergeable part', async () => {
    const template = await buildDocx({
      'word/document.xml': docXml(
        para('<w:sdt><w:sdtContent><w:r><w:t>Dear {{Name}}</w:t></w:r></w:sdtContent></w:sdt>'),
      ),
    });

    expect((await inspectTemplate(template)).health).toEqual(['content-controls']);
  });

  it('ignores supported MERGEFIELD fields and flags fields that cannot be read', async () => {
    const simple = await buildDocx({
      'word/document.xml': docXml(
        para(
          '<w:fldSimple w:instr=" MERGEFIELD ClientName "><w:r><w:t>Ada</w:t></w:r></w:fldSimple>',
        ),
      ),
    });
    const complex = await buildDocx({
      'word/document.xml': docXml(
        para(
          '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> MERGEFIELD ClientName </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Ada</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>',
        ),
      ),
    });
    const malformed = await buildDocx({
      'word/document.xml': docXml(
        para(
          '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> MERGEFIELD ClientName </w:instrText></w:r>',
        ),
      ),
    });
    const plain = await buildDocx({
      'word/document.xml': docXml(para(run('The word MERGEFIELD is plain text.'))),
    });

    expect((await inspectTemplate(simple)).health).toEqual([]);
    expect((await inspectTemplate(complex)).health).toEqual([]);
    expect((await inspectTemplate(malformed)).health).toEqual(['merge-fields']);
    expect((await inspectTemplate(plain)).health).toEqual([]);
  });

  it('flags editing restrictions in settings.xml', async () => {
    const protectedTemplate = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}'))),
      'word/settings.xml':
        '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:documentProtection w:edit="readOnly" w:enforcement="1"/></w:settings>',
    });
    const cleanSettings = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}'))),
      'word/settings.xml':
        '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>',
    });

    expect((await inspectTemplate(protectedTemplate)).health).toEqual(['protected']);
    expect((await inspectTemplate(cleanSettings)).health).toEqual([]);
  });

  it('flags macros and embedded objects or active content', async () => {
    const withMacro = await buildDocx(
      { 'word/document.xml': docXml(para(run('Dear {{Name}}'))) },
      { 'word/vbaProject.bin': new Uint8Array([1, 2, 3]) },
    );
    const withEmbedding = await buildDocx(
      { 'word/document.xml': docXml(para(run('Dear {{Name}}'))) },
      { 'word/embeddings/oleObject1.bin': new Uint8Array([4, 5, 6]) },
    );
    const withAltChunk = await buildDocx({
      'word/document.xml': docXml(para('<w:altChunk r:id="rId1"/>')),
    });

    expect((await inspectTemplate(withMacro)).health).toEqual(['macros']);
    expect((await inspectTemplate(withEmbedding)).health).toEqual(['embedded']);
    expect((await inspectTemplate(withAltChunk)).health).toEqual(['embedded']);
  });

  it('lists findings in a stable order', async () => {
    const template = await buildDocx(
      {
        'word/document.xml': docXml(
          para(
            '<w:p><w:ins w:id="1" w:author="Ada"><w:r><w:t>New {{Name}}</w:t></w:r></w:ins></w:p><w:p><w:r><w:instrText> MERGEFIELD ClientName </w:instrText></w:r></w:p>',
          ),
        ),
        'word/comments.xml':
          '<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="1" w:author="Ada"><w:p><w:r><w:t>Check this</w:t></w:r></w:p></w:comment></w:comments>',
        'word/settings.xml':
          '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:documentProtection w:edit="readOnly"/></w:settings>',
      },
      {
        'word/vbaProject.bin': new Uint8Array([1]),
        'word/charts/chart1.xml': new Uint8Array([2]),
      },
    );

    const inspection = await inspectTemplate(template);

    expect(inspection.health).toEqual([
      'tracked-changes',
      'comments',
      'merge-fields',
      'protected',
      'macros',
      'embedded',
    ]);
  });
});
