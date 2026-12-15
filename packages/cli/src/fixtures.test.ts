import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runCli } from './run';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

type GoldenOutput = { fileName: string; sha256: string };
type GoldenPair = {
  name: string;
  template: string;
  templateSha256: string;
  data: string;
  dataSha256: string;
  datasetRowsSha256: string;
  options: { missing: string; fileNamePattern: string };
  rowCount: number;
  documentCount: number;
  outputs?: GoldenOutput[];
};
type Manifest = { pairs: GoldenPair[] };

const manifest = JSON.parse(
  readFileSync(join(ROOT, 'fixtures/golden/manifest.json'), 'utf8'),
) as Manifest;

function pair(name: string): GoldenPair {
  const found = manifest.pairs.find((entry) => entry.name === name);
  if (!found) throw new Error(`No golden pair ${name}`);
  return found;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function run(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(args, {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe('CLI against golden fixtures', () => {
  it('writes the same documents and report as the golden manifest', async () => {
    const golden = pair('plain-letter');
    const dir = mkdtempSync(join(tmpdir(), 'legalmerge-cli-fixture-'));

    try {
      const result = await run([
        'merge',
        '--template',
        join(ROOT, 'fixtures', golden.template),
        '--data',
        join(ROOT, 'fixtures', golden.data),
        '--out',
        dir,
        '--pattern',
        golden.options.fileNamePattern,
        '--report',
      ]);
      expect(result.code).toBe(0);
      expect(result.err).toBe('');
      expect(result.out).toContain(`Merged ${golden.rowCount} rows`);

      const files = readdirSync(dir)
        .filter((name) => name !== 'merge-report.json')
        .sort();
      const actual = files.map((fileName) => ({
        fileName,
        sha256: sha256(new Uint8Array(readFileSync(join(dir, fileName)))),
      }));
      const expected = [...(golden.outputs ?? [])].sort((a, b) =>
        a.fileName.localeCompare(b.fileName),
      );
      expect(actual).toEqual(expected);

      const report = JSON.parse(readFileSync(join(dir, 'merge-report.json'), 'utf8')) as {
        template: { sha256: string };
        dataset: { sha256: string; rowCount: number };
        summary: { documentCount: number };
      };
      expect(report.template.sha256).toBe(golden.templateSha256);
      expect(report.dataset.sha256).toBe(golden.datasetRowsSha256);
      expect(report.dataset.rowCount).toBe(golden.rowCount);
      expect(report.summary.documentCount).toBe(golden.documentCount);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 in strict mode for the missing-placeholder fixture', async () => {
    const golden = pair('missing-placeholder');
    const dir = mkdtempSync(join(tmpdir(), 'legalmerge-cli-strict-'));

    try {
      const result = await run([
        'merge',
        '--template',
        join(ROOT, 'fixtures', golden.template),
        '--data',
        join(ROOT, 'fixtures', golden.data),
        '--out',
        dir,
        '--pattern',
        golden.options.fileNamePattern,
        '--strict',
      ]);
      expect(result.code).toBe(1);
      expect(result.err).toContain('Strict mode');
      expect(result.out).toContain('Unresolved placeholders: Amount, Date, Reference');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
