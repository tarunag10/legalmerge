import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseDataBytes } from '../data/file';
import type { MissingBehaviour } from '../docx/merge';
import { runMergeJob } from '../merge/job';
import { ALGORITHM_VERSION } from '../merge/report';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURES = join(ROOT, 'fixtures');
const GOLDEN_DIR = join(FIXTURES, 'golden');
const MANIFEST_PATH = join(GOLDEN_DIR, 'manifest.json');
const UPDATE = process.env.UPDATE_GOLDEN === '1';

type PairSpec = {
  name: string;
  template: string;
  data: string;
  options: { missing: MissingBehaviour; fileNamePattern: string };
  /** Store only a digest for big batches, so the manifest stays readable. */
  digestOnly?: boolean;
  /** The CLI eval script runs this pair through the built CLI. */
  cli?: boolean;
};

const PAIRS: PairSpec[] = [
  {
    name: 'plain-letter',
    template: 'templates/plain-letter.docx',
    data: 'data/clients.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
    cli: true,
  },
  {
    name: 'header-footer-case',
    template: 'templates/header-footer-case.docx',
    data: 'data/clients.csv',
    options: { missing: 'keep', fileNamePattern: '{{Reference}}_{{ClientName}}' },
    cli: true,
  },
  {
    name: 'table',
    template: 'templates/table.docx',
    data: 'data/clients.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'text-box',
    template: 'templates/text-box.docx',
    data: 'data/clients.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'blocks',
    template: 'templates/blocks.docx',
    data: 'data/blocks.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'split-placeholder',
    template: 'templates/split-placeholder.docx',
    data: 'data/clients.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
    cli: true,
  },
  {
    name: 'tracked-changes',
    template: 'templates/tracked-changes.docx',
    data: 'data/clients.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'rtl',
    template: 'templates/rtl.docx',
    data: 'data/clients.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'long-40-pages',
    template: 'templates/long-40-pages.docx',
    data: 'data/one-row.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'quoted-commas',
    template: 'templates/plain-letter.docx',
    data: 'data/quoted-commas.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'utf16',
    template: 'templates/plain-letter.docx',
    data: 'data/utf16.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'bom',
    template: 'templates/plain-letter.docx',
    data: 'data/bom.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'duplicate-headers',
    template: 'templates/plain-letter.docx',
    data: 'data/duplicate-headers.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'dates-currency',
    template: 'templates/plain-letter.docx',
    data: 'data/dates-currency.xlsx',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'missing-placeholder',
    template: 'templates/plain-letter.docx',
    data: 'data/missing-column.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
  },
  {
    name: 'rows-500',
    template: 'templates/plain-letter.docx',
    data: 'data/rows-500.csv',
    options: { missing: 'keep', fileNamePattern: '{{ClientName}}_{{Index}}' },
    digestOnly: true,
    cli: true,
  },
];

function sha256(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function listFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...listFiles(full));
    else found.push(full);
  }
  return found.sort();
}

function fixtureInventory(): Record<string, { sha256: string; bytes: number }> {
  const files = [...listFiles(join(FIXTURES, 'templates')), ...listFiles(join(FIXTURES, 'data'))];
  const inventory: Record<string, { sha256: string; bytes: number }> = {};
  for (const file of files) {
    const bytes = new Uint8Array(readFileSync(file));
    inventory[relative(FIXTURES, file).replaceAll('\\', '/')] = {
      sha256: sha256(bytes),
      bytes: bytes.length,
    };
  }
  return inventory;
}

function snapshotText(outputs: { fileName: string; text: string }[]): string {
  return `${outputs
    .map((output, index) => {
      const number = String(index + 1).padStart(2, '0');
      return `--- ${number} ${output.fileName} ---\n${output.text}`;
    })
    .join('\n\n')}\n`;
}

async function buildGolden() {
  const fixtures = fixtureInventory();
  const pairs = [];
  const snapshots = new Map<string, string>();

  for (const spec of PAIRS) {
    const template = new Uint8Array(readFileSync(join(FIXTURES, spec.template)));
    const dataBytes = new Uint8Array(readFileSync(join(FIXTURES, spec.data)));
    const dataset = await parseDataBytes(dataBytes, basename(spec.data));
    const result = await runMergeJob({
      template,
      rows: dataset.rows,
      options: spec.options,
      meta: {
        templateFileName: basename(spec.template),
        datasetFileName: basename(spec.data),
        generatedAt: null,
      },
    });

    const allOutputs = result.report.outputs.map((output) => ({
      fileName: output.fileName,
      sha256: output.sha256,
    }));

    const snapshotName = spec.digestOnly ? null : `golden/${spec.name}.txt`;
    if (snapshotName) snapshots.set(snapshotName, snapshotText(result.outputs));

    const sortedOutputs = [...allOutputs].sort((a, b) => a.fileName.localeCompare(b.fileName));
    pairs.push({
      name: spec.name,
      template: spec.template,
      templateSha256: sha256(template),
      data: spec.data,
      dataSha256: sha256(dataBytes),
      datasetRowsSha256: result.report.dataset.sha256,
      options: spec.options,
      rowCount: dataset.rows.length,
      documentCount: allOutputs.length,
      issueCounts: result.report.summary.issueCounts,
      unresolvedPlaceholders: result.report.summary.unresolvedPlaceholders,
      ...(spec.digestOnly
        ? {
            outputDigest: sha256(JSON.stringify(sortedOutputs)),
            firstOutput: allOutputs[0] ?? null,
            lastOutput: allOutputs.at(-1) ?? null,
          }
        : { outputs: allOutputs }),
      textSnapshot: snapshotName,
      ...(spec.cli ? { cli: true } : {}),
    });
  }

  return {
    manifest: {
      version: 1,
      algorithmVersion: ALGORITHM_VERSION,
      generator: 'npm run golden:update',
      fixtures,
      pairs,
    },
    snapshots,
  };
}

describe('golden fixtures', () => {
  it(
    'matches fixtures/golden/manifest.json and the text snapshots',
    async () => {
      const { manifest, snapshots } = await buildGolden();

      if (UPDATE) {
        mkdirSync(GOLDEN_DIR, { recursive: true });
        for (const [name, text] of snapshots) {
          writeFileSync(join(FIXTURES, name), text, 'utf8');
        }
        writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
        return;
      }

      expect(
        existsSync(MANIFEST_PATH),
        'Missing fixtures/golden/manifest.json. Run npm run golden:update and review the diff.',
      ).toBe(true);

      const savedText = readFileSync(MANIFEST_PATH, 'utf8');
      const expectedText = `${JSON.stringify(manifest, null, 2)}\n`;
      expect(
        savedText,
        'Golden manifest changed. Run npm run golden:update and review the diff.',
      ).toBe(expectedText);

      for (const [name, text] of snapshots) {
        const path = join(FIXTURES, name);
        expect(existsSync(path), `Missing snapshot ${name}. Run npm run golden:update.`).toBe(true);
        expect(readFileSync(path, 'utf8'), `Snapshot ${name} differs.`).toBe(text);
      }

      const goldenFiles = readdirSync(GOLDEN_DIR)
        .filter((name) => name !== 'manifest.json')
        .map((name) => `golden/${name}`)
        .sort();
      expect(goldenFiles, 'Unexpected file in fixtures/golden.').toEqual(
        [...snapshots.keys()].sort(),
      );
    },
    // This pair rebuilds the whole corpus, including the 500-row batch. Under
    // coverage instrumentation it runs past the 5 second default.
    60_000,
  );
});
