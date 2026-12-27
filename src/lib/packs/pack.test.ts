import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { declareZipSize, renameZipEntry } from '../__fixtures__/zipBytes';
import { buildDocx, docXml, para, run } from '../docx/__fixtures__/docxBuilder';
import { AppError } from '../errors';
import { buildSampleTemplate } from '../sample/project';
import {
  PACK_MAX_MANIFEST_BYTES,
  PACK_MAX_PLACEHOLDERS,
  PACK_MAX_README_BYTES,
  PACK_SAMPLE_NAME,
  buildTemplatePack,
  packFileName,
  readTemplatePack,
  validatePackManifest,
  type PackManifestFields,
} from './pack';

const MANIFEST: PackManifestFields = {
  name: 'Engagement letter',
  version: '1.0.0',
  licence: 'All rights reserved',
  author: 'Ada Example',
  testsRun: 'Merged 3 rows with no issues.',
};

const SAMPLE_PLACEHOLDERS = ['ClientName', 'Matter', 'Reference'];
const SAMPLE_CSV = 'ClientName,Matter,Reference\nAda,Lease,AD-1\nBo,Sale,BO-2\n';

function manifestJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    packVersion: 1,
    ...MANIFEST,
    placeholders: SAMPLE_PLACEHOLDERS,
    ...overrides,
  });
}

async function makeZip(files: Record<string, string | Uint8Array>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: 'uint8array' });
}

async function packZip(overrides: Record<string, string | Uint8Array | null> = {}) {
  const template = await buildSampleTemplate();
  const files: Record<string, string | Uint8Array> = {
    'pack.json': manifestJson(),
    'template.docx': template,
  };
  for (const [name, content] of Object.entries(overrides)) {
    if (content === null) delete files[name];
    else files[name] = content;
  }
  return makeZip(files);
}

async function expectPackError(promise: Promise<unknown>, code: string, detail: string) {
  await expect(promise).rejects.toBeInstanceOf(AppError);
  await promise.then(
    () => {
      throw new Error('Expected the pack to be rejected.');
    },
    (error: AppError) => {
      expect(error.code).toBe(code);
      expect(error.message).toContain(detail);
      expect(error.hint).not.toBe('');
    },
  );
}

describe('buildTemplatePack and readTemplatePack', () => {
  it('round-trips the template, manifest, sample data and README', async () => {
    const template = await buildSampleTemplate();
    const zip = await buildTemplatePack({
      template,
      manifest: MANIFEST,
      sampleCsv: SAMPLE_CSV,
    });

    const pack = await readTemplatePack(zip);
    expect(pack.manifest).toEqual({
      packVersion: 1,
      ...MANIFEST,
      placeholders: SAMPLE_PLACEHOLDERS,
    });
    expect(pack.detectedPlaceholders).toEqual(SAMPLE_PLACEHOLDERS);
    expect(pack.template).toEqual(template);
    expect(pack.sample).toEqual({ columns: ['ClientName', 'Matter', 'Reference'], rowCount: 2 });
    expect(pack.readme).toContain('# Engagement letter');
    expect(pack.readme).toContain('- {{ClientName}}');
    expect(pack.readme).toContain('Merged 3 rows with no issues.');
  });

  it('round-trips a data rule table in pack.json and the README', async () => {
    const template = await buildSampleTemplate();
    const rules = [
      { kind: 'required' as const, column: 'ClientName', level: 'block' as const },
      { kind: 'unique' as const, column: 'Reference', level: 'warn' as const },
    ];
    const zip = await buildTemplatePack({ template, manifest: MANIFEST, rules });
    const inner = await JSZip.loadAsync(zip);
    const manifest = JSON.parse(await inner.file('pack.json')!.async('string')) as Record<
      string,
      unknown
    >;
    expect(manifest.rules).toEqual(rules);

    const pack = await readTemplatePack(zip);
    expect(pack.manifest.rules).toEqual(rules);
    expect(pack.readme).toContain('## Data rules');
    expect(pack.readme).toContain('- required ClientName (block)');
    expect(pack.readme).toContain('- unique Reference (warn)');
  });

  it('leaves out the rules field when a pack has no rules', async () => {
    const template = await buildSampleTemplate();
    const zip = await buildTemplatePack({ template, manifest: MANIFEST, rules: [] });
    const pack = await readTemplatePack(zip);
    expect(pack.manifest.rules).toBeUndefined();
    expect('rules' in pack.manifest).toBe(false);
    expect(pack.readme).not.toContain('## Data rules');
  });

  it('rejects a bad rule table in pack.json', async () => {
    await expectPackError(
      readTemplatePack(await packZip({ 'pack.json': manifestJson({ rules: 'required' }) })),
      'PACK_INVALID',
      'pack.json rules cannot be used',
    );
    await expectPackError(
      readTemplatePack(
        await packZip({ 'pack.json': manifestJson({ rules: [{ kind: 'date', column: 'X' }] }) }),
      ),
      'PACK_INVALID',
      'needs a format',
    );
  });

  it('reads rules from pack.json and treats an empty list as no rules', async () => {
    const withRules = await readTemplatePack(
      await packZip({
        'pack.json': manifestJson({
          rules: [{ kind: 'pattern', column: 'Reference', pattern: '^[A-Z]{2}-\\d$' }],
        }),
      }),
    );
    expect(withRules.manifest.rules).toEqual([
      { kind: 'pattern', column: 'Reference', level: 'warn', pattern: '^[A-Z]{2}-\\d$' },
    ]);

    const emptyRules = await readTemplatePack(
      await packZip({ 'pack.json': manifestJson({ rules: [] }) }),
    );
    expect(emptyRules.manifest.rules).toBeUndefined();
  });

  it('gives the same bytes for the same input', async () => {
    const template = await buildSampleTemplate();
    const first = await buildTemplatePack({ template, manifest: MANIFEST });
    const second = await buildTemplatePack({ template, manifest: MANIFEST });
    expect(first).toEqual(second);
  });

  it('leaves out sample.csv when none is given and keeps a custom README', async () => {
    const template = await buildSampleTemplate();
    const zip = await buildTemplatePack({
      template,
      manifest: MANIFEST,
      readme: '# Custom notes\n',
    });
    const inner = await JSZip.loadAsync(zip);
    expect(inner.file(PACK_SAMPLE_NAME)).toBeNull();

    const pack = await readTemplatePack(zip);
    expect(pack.sample).toBeNull();
    expect(pack.readme).toBe('# Custom notes\n');
  });

  it('rejects a bad sample CSV and a bad template on build', async () => {
    const template = await buildSampleTemplate();
    await expectPackError(
      buildTemplatePack({ template, manifest: MANIFEST, sampleCsv: ',,\n1,2,3\n' }),
      'PACK_INVALID',
      'sample.csv cannot be used',
    );

    const notDocx = new TextEncoder().encode('plain text');
    await expect(
      buildTemplatePack({ template: notDocx, manifest: MANIFEST }),
    ).rejects.toMatchObject({ code: 'DOCX_INVALID' });

    const badManifest = { ...MANIFEST, author: '' };
    await expectPackError(
      buildTemplatePack({ template, manifest: badManifest }),
      'PACK_INVALID',
      '"author"',
    );
  });

  it('rejects a README or sample that is too large on build', async () => {
    const template = await buildSampleTemplate();
    await expectPackError(
      buildTemplatePack({
        template,
        manifest: MANIFEST,
        readme: 'x'.repeat(PACK_MAX_README_BYTES + 1),
      }),
      'PACK_INVALID',
      'README.md is too large',
    );
    await expectPackError(
      buildTemplatePack({
        template,
        manifest: MANIFEST,
        sampleCsv: 'a\n' + 'x'.repeat(5 * 1024 * 1024),
      }),
      'PACK_INVALID',
      'sample.csv',
    );
  });
});

describe('readTemplatePack checks', () => {
  it('rejects an empty file and a file that is not a ZIP', async () => {
    await expectPackError(readTemplatePack(new Uint8Array()), 'PACK_INVALID', 'empty');
    await expectPackError(
      readTemplatePack(new TextEncoder().encode('not a zip')),
      'PACK_INVALID',
      'not a ZIP',
    );
  });

  it('rejects a pack with a missing required file', async () => {
    await expectPackError(
      readTemplatePack(await packZip({ 'pack.json': null })),
      'PACK_INVALID',
      'no pack.json',
    );
    await expectPackError(
      readTemplatePack(await packZip({ 'template.docx': null })),
      'PACK_INVALID',
      'no template.docx',
    );
  });

  it('rejects a pack whose declared size is over the limit', async () => {
    const zip = declareZipSize(await packZip(), 200 * 1024 * 1024 + 1);
    await expectPackError(readTemplatePack(zip), 'PACK_TOO_LARGE', 'too large');
  });

  it('rejects unexpected files, unsafe paths and plain directory entries are ignored', async () => {
    await expectPackError(
      readTemplatePack(await packZip({ 'notes.txt': 'hello' })),
      'PACK_INVALID',
      'unexpected file: "notes.txt"',
    );
    await expectPackError(
      readTemplatePack(await packZip({ '..\\evil.txt': 'evil' })),
      'PACK_INVALID',
      'unsafe entry name',
    );
    await expectPackError(
      readTemplatePack(
        renameZipEntry(
          await makeZip({
            'aa/pack.json': manifestJson(),
            'template.docx': await buildSampleTemplate(),
          }),
          'aa/pack.json',
          '../pack.json',
        ),
      ),
      'PACK_INVALID',
      'unsafe entry name',
    );

    const template = await buildSampleTemplate();
    const zip = new JSZip();
    zip.folder('empty');
    zip.file('pack.json', manifestJson());
    zip.file('template.docx', template);
    const pack = await readTemplatePack(await zip.generateAsync({ type: 'uint8array' }));
    expect(pack.manifest.name).toBe('Engagement letter');
  });

  it('rejects invalid JSON and a too-large pack.json', async () => {
    await expectPackError(
      readTemplatePack(await packZip({ 'pack.json': '{not json' })),
      'PACK_INVALID',
      'not valid JSON',
    );
    const bloat = manifestJson({ bloat: 'x'.repeat(PACK_MAX_MANIFEST_BYTES) });
    await expectPackError(
      readTemplatePack(await packZip({ 'pack.json': bloat })),
      'PACK_INVALID',
      'pack.json in the pack is too large',
    );
  });

  it('rejects placeholders in pack.json that do not match the template', async () => {
    await expectPackError(
      readTemplatePack(
        await packZip({ 'pack.json': manifestJson({ placeholders: ['ClientName'] }) }),
      ),
      'PACK_INVALID',
      'do not match template.docx',
    );
  });

  it('accepts a different order and letter case in the placeholder list', async () => {
    const zip = await packZip({
      'pack.json': manifestJson({ placeholders: ['reference', 'CLIENTNAME', 'Matter'] }),
    });
    const pack = await readTemplatePack(zip);
    expect(pack.detectedPlaceholders).toEqual(SAMPLE_PLACEHOLDERS);
  });

  it('rejects a template.docx that is not a usable Word file', async () => {
    await expectPackError(
      readTemplatePack(await packZip({ 'template.docx': new TextEncoder().encode('plain') })),
      'PACK_INVALID',
      'template.docx in the pack cannot be used',
    );
  });

  it('rejects a sample.csv that cannot be parsed', async () => {
    await expectPackError(
      readTemplatePack(await packZip({ 'sample.csv': ',,\n1,2,3\n' })),
      'PACK_INVALID',
      'sample.csv in the pack cannot be used',
    );
  });

  it('rejects a pack with a template that has no placeholders', async () => {
    const noPlaceholders = await buildDocx({
      'word/document.xml': docXml(para(run('Plain text'))),
    });
    const zip = await makeZip({
      'pack.json': manifestJson(),
      'template.docx': noPlaceholders,
    });
    await expectPackError(readTemplatePack(zip), 'PACK_INVALID', 'do not match template.docx');
  });

  it('long placeholder lists are shortened in the mismatch message', async () => {
    const names = Array.from({ length: 14 }, (_, index) => `Field${index + 1}`);
    await expectPackError(
      readTemplatePack(await packZip({ 'pack.json': manifestJson({ placeholders: names }) })),
      'PACK_INVALID',
      'and 2 more',
    );
  });
});

describe('validatePackManifest', () => {
  const valid = {
    packVersion: 1,
    ...MANIFEST,
    placeholders: SAMPLE_PLACEHOLDERS,
  };

  it('accepts a valid manifest and trims its text fields', () => {
    const parsed = validatePackManifest({
      ...valid,
      name: '  Engagement letter  ',
      version: '2.1.0-beta.1',
      testsRun: 'Line one\nLine two',
    });
    expect(parsed.name).toBe('Engagement letter');
    expect(parsed.version).toBe('2.1.0-beta.1');
    expect(parsed.testsRun).toBe('Line one\nLine two');
  });

  it('accepts a two-part version', () => {
    expect(validatePackManifest({ ...valid, version: '1.0' }).version).toBe('1.0');
  });

  const invalidCases: [string, unknown, string][] = [
    ['not an object', null, 'JSON object'],
    ['an array', [], 'JSON object'],
    ['a wrong version tag', { ...valid, packVersion: 2 }, 'packVersion 1'],
    ['a missing name', { ...valid, name: undefined }, '"name"'],
    ['a number as name', { ...valid, name: 12 }, '"name"'],
    ['an empty name', { ...valid, name: '  ' }, '"name"'],
    ['a too-long name', { ...valid, name: 'x'.repeat(121) }, '"name"'],
    ['a control character in name', { ...valid, name: 'A\u0007B' }, 'control characters'],
    ['a bad version', { ...valid, version: 'v1' }, 'must look like'],
    ['a too-long version', { ...valid, version: '1'.repeat(41) }, '"version"'],
    ['a missing licence', { ...valid, licence: undefined }, '"licence"'],
    ['an empty licence', { ...valid, licence: '' }, '"licence"'],
    ['a missing author', { ...valid, author: undefined }, '"author"'],
    ['a missing testsRun', { ...valid, testsRun: undefined }, '"testsRun"'],
    ['a too-long testsRun', { ...valid, testsRun: 'x'.repeat(2001) }, '"testsRun"'],
    [
      'a tab-free control character in testsRun',
      { ...valid, testsRun: 'a\u0007b' },
      'control characters',
    ],
    ['placeholders not a list', { ...valid, placeholders: 'ClientName' }, '"placeholders" list'],
    ['an empty placeholder list', { ...valid, placeholders: [] }, 'at least one placeholder'],
    [
      'too many placeholders',
      {
        ...valid,
        placeholders: Array.from({ length: PACK_MAX_PLACEHOLDERS + 1 }, (_, i) => `F${i}`),
      },
      'more than 500 placeholders',
    ],
    ['a non-string placeholder', { ...valid, placeholders: [1] }, 'must be strings'],
    ['an empty placeholder name', { ...valid, placeholders: [' '] }, 'empty placeholder name'],
    [
      'a too-long placeholder name',
      { ...valid, placeholders: ['x'.repeat(201)] },
      'longer than 200 characters',
    ],
    ['braces in a placeholder', { ...valid, placeholders: ['{{Name}}'] }, 'braces or control'],
    [
      'a duplicate placeholder',
      { ...valid, placeholders: ['ClientName', 'clientname'] },
      'more than once',
    ],
  ];

  for (const [label, raw, detail] of invalidCases) {
    it(`rejects ${label}`, () => {
      expect(() => validatePackManifest(raw)).toThrowError(AppError);
      try {
        validatePackManifest(raw);
      } catch (error) {
        const appError = error as AppError;
        expect(appError.code).toBe('PACK_INVALID');
        expect(appError.message).toContain(detail);
      }
    });
  }
});

describe('packFileName', () => {
  it('makes a safe download name', () => {
    expect(packFileName('Engagement letter')).toBe('Engagement letter-pack.zip');
    expect(packFileName('  ../se:cret  ')).toBe('se_cret-pack.zip');
    expect(packFileName('')).toBe('template-pack.zip');
  });
});
