import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDocx, readPart } from '../../../src/lib/docx/package';
import { extractText } from '../../../src/lib/docx/text';
import { buildSampleTemplate, SAMPLE_ROWS } from '../../../src/lib/sample/project';
import { runCli } from './run';

async function run(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(args, {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

async function bodyText(path: string): Promise<string> {
  const bytes = new Uint8Array(await readFile(path));
  const pkg = await openDocx(bytes);
  return extractText(readPart(pkg, 'word/document.xml'));
}

describe('legalmerge CLI', () => {
  let dir: string;
  let templatePath: string;
  let dataPath: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'legalmerge-cli-'));
    templatePath = join(dir, 'sample-letter.docx');
    dataPath = join(dir, 'clients.csv');
    await writeFile(templatePath, await buildSampleTemplate());
    const lines = SAMPLE_ROWS.map((row) => `${row['Client Name']},${row.Matter},${row.Reference}`);
    await writeFile(dataPath, ['Client Name,Matter,Reference', ...lines].join('\n') + '\n');
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('shows help with no options', async () => {
    const result = await run([]);
    expect(result.code).toBe(0);
    expect(result.out).toContain('Usage:');
    expect(result.out).toContain('--strict');
  });

  it('reports missing required options', async () => {
    const result = await run(['merge', '--template', templatePath, '--data', dataPath]);
    expect(result.code).toBe(1);
    expect(result.err).toContain('Missing --out');
    expect(result.err).toContain('Usage:');
  });

  it('merges three rows, writes the documents and the default report', async () => {
    const outDir = join(dir, 'out-happy');
    const result = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      outDir,
      '--pattern',
      '{{ClientName}}_{{Index}}',
      '--report',
    ]);

    expect(result.code).toBe(0);
    expect(result.err).toBe('');
    expect(result.out).toContain('Merged 3 rows');
    expect(result.out).toContain('Preflight: ready.');

    const files = (await readdir(outDir)).sort();
    expect(files).toEqual([
      'Daniel Okafor_3.docx',
      'Priya Shah_1.docx',
      'Zoë Martin_2.docx',
      'merge-report.json',
    ]);

    const text = await bodyText(join(outDir, 'Priya Shah_1.docx'));
    expect(text).toContain('Dear Priya Shah,');
    expect(text).toContain('Sale & purchase of 12 Oak Lane');
    expect(text).toContain('PS-2026-014');

    const report = JSON.parse(await readFile(join(outDir, 'merge-report.json'), 'utf8'));
    expect(report.reportVersion).toBe(1);
    expect(report.generatedAt).toBeNull();
    expect(report.template.fileName).toBe('sample-letter.docx');
    expect(report.dataset.fileName).toBe('clients.csv');
    expect(report.dataset.rowCount).toBe(3);
    expect(report.template.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(report.summary.status).toBe('ok');
    expect(report.summary.documentCount).toBe(3);
    expect(report.summary.unresolvedPlaceholders).toEqual([]);
    expect(report.outputs).toHaveLength(3);
    expect(report.preflight).toEqual({ status: 'ok', warnings: [] });
  });

  it('gives identical bytes and report on two runs', async () => {
    const args = (outDir: string, reportPath: string) => [
      'merge',
      '--template',
      templatePath,
      '--data',
      dataPath,
      '--out',
      outDir,
      '--pattern',
      '{{ClientName}}_{{Index}}',
      '--report',
      reportPath,
    ];
    const outA = join(dir, 'out-a');
    const outB = join(dir, 'out-b');
    const reportA = join(dir, 'report-a.json');
    const reportB = join(dir, 'report-b.json');

    expect((await run(args(outA, reportA))).code).toBe(0);
    expect((await run(args(outB, reportB))).code).toBe(0);

    for (const fileName of ['Priya Shah_1.docx', 'Zoë Martin_2.docx', 'Daniel Okafor_3.docx']) {
      expect(await readFile(join(outA, fileName))).toEqual(await readFile(join(outB, fileName)));
    }
    expect(await readFile(reportA, 'utf8')).toBe(await readFile(reportB, 'utf8'));
  });

  it('keeps an unmatched placeholder by default and exits 1 with --strict', async () => {
    const noRef = join(dir, 'no-ref.csv');
    await writeFile(noRef, 'Client Name,Matter\nPriya Shah,Lease renewal\n');

    const looseOut = join(dir, 'out-loose');
    const loose = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      noRef,
      '--out',
      looseOut,
      '--pattern',
      '{{ClientName}}_{{Index}}',
    ]);
    expect(loose.code).toBe(0);
    expect(loose.out).toContain('Preflight: 1 warning.');
    expect(loose.out).toContain('Unresolved placeholders: Reference');
    expect(await bodyText(join(looseOut, 'Priya Shah_1.docx'))).toContain('{{Reference}}');

    const strictOut = join(dir, 'out-strict');
    const strict = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      noRef,
      '--out',
      strictOut,
      '--strict',
    ]);
    expect(strict.code).toBe(1);
    expect(strict.err).toContain('Strict mode');
    expect(strict.err).toContain('Reference');
    expect(await readFile(join(strictOut, 'Document_1.docx'))).toBeTruthy();
  });

  it('fails with --missing error when a placeholder has no column', async () => {
    const noRef = join(dir, 'no-ref-error.csv');
    await writeFile(noRef, 'Client Name,Matter\nPriya Shah,Lease renewal\n');
    const outDir = join(dir, 'out-error');

    const result = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      noRef,
      '--out',
      outDir,
      '--missing',
      'error',
    ]);

    expect(result.code).toBe(1);
    expect(result.err).toContain('{{Reference}}');
    await expect(readdir(outDir)).rejects.toThrow();
  });

  it('uses manual --map pairs and rejects bad pairs', async () => {
    const renamed = join(dir, 'renamed.csv');
    await writeFile(
      renamed,
      [
        'Name,Subject,Ref',
        'Priya Shah,Lease renewal,PS-1',
        'Daniel Okafor,Contract review,DO-2',
      ].join('\n') + '\n',
    );
    const outDir = join(dir, 'out-map');

    const mapped = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      renamed,
      '--out',
      outDir,
      '--pattern',
      '{{ClientName}}_{{Index}}',
      '--map',
      'ClientName=Name',
      '--map',
      'Matter=Subject',
      '--map',
      'Reference=Ref',
    ]);
    expect(mapped.code).toBe(0);
    expect(mapped.out).toContain('Preflight: ready.');
    const text = await bodyText(join(outDir, 'Priya Shah_1.docx'));
    expect(text).toContain('Dear Priya Shah,');
    expect(text).toContain('Lease renewal');
    expect(text).toContain('PS-1');

    const badPlaceholder = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      renamed,
      '--out',
      join(dir, 'out-bad'),
      '--map',
      'Missing=Name',
    ]);
    expect(badPlaceholder.code).toBe(1);
    expect(badPlaceholder.err).toContain('{{Missing}}');

    const badColumn = await run([
      'merge',
      '--template',
      templatePath,
      '--data',
      renamed,
      '--out',
      join(dir, 'out-bad'),
      '--map',
      'ClientName=Nope',
    ]);
    expect(badColumn.code).toBe(1);
    expect(badColumn.err).toContain('"Nope"');
  });

  it('rejects a file that is not there', async () => {
    const result = await run([
      'merge',
      '--template',
      join(dir, 'missing.docx'),
      '--data',
      dataPath,
      '--out',
      join(dir, 'out-missing'),
    ]);
    expect(result.code).toBe(1);
    expect(result.err).toContain('Cannot read the template');
  });
});
