// Run the built CLI against the fixture pairs marked `cli` in the golden
// manifest and compare every output hash, the report and strict mode.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'packages/cli/dist/bin.js');
const MANIFEST = join(ROOT, 'fixtures/golden/manifest.json');

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function runCli(args) {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: 'utf8' });
  if (result.error) throw result.error;
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'));
const cliPairs = manifest.pairs.filter((pair) => pair.cli);
if (cliPairs.length === 0) throw new Error('No CLI fixture pairs found in the golden manifest.');

let pairCount = 0;
let documentCount = 0;

for (const pair of cliPairs) {
  const out = await mkdtemp(join(tmpdir(), 'legalmerge-cli-'));
  try {
    const result = runCli([
      'merge',
      '--template',
      join(ROOT, 'fixtures', pair.template),
      '--data',
      join(ROOT, 'fixtures', pair.data),
      '--out',
      out,
      '--pattern',
      pair.options.fileNamePattern,
      '--missing',
      pair.options.missing,
      '--report',
    ]);
    if (result.code !== 0) {
      throw new Error(`CLI failed for ${pair.name} (exit ${result.code}): ${result.stderr}`);
    }

    const files = (await readdir(out)).filter((name) => name !== 'merge-report.json').sort();
    const actual = [];
    for (const fileName of files) {
      actual.push({ fileName, sha256: sha256(await readFile(join(out, fileName))) });
    }

    if (pair.outputs) {
      const expected = [...pair.outputs].sort((a, b) => a.fileName.localeCompare(b.fileName));
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`Output hashes differ from the golden manifest for ${pair.name}.`);
      }
    } else {
      const digest = sha256(JSON.stringify(actual));
      if (digest !== pair.outputDigest) {
        throw new Error(`Output digest differs from the golden manifest for ${pair.name}.`);
      }
    }

    const report = JSON.parse(await readFile(join(out, 'merge-report.json'), 'utf8'));
    if (
      report.summary.documentCount !== pair.documentCount ||
      report.dataset.rowCount !== pair.rowCount ||
      report.template.sha256 !== pair.templateSha256 ||
      report.dataset.sha256 !== pair.datasetRowsSha256
    ) {
      throw new Error(`Report fields do not match the golden manifest for ${pair.name}.`);
    }

    const zip = new JSZip();
    for (const fileName of files) {
      zip.file(fileName, await readFile(join(out, fileName)));
    }
    const zipPath = join(out, 'documents.zip');
    await writeFile(zipPath, await zip.generateAsync({ type: 'nodebuffer' }));
    const verified = runCli([
      'verify',
      '--report',
      join(out, 'merge-report.json'),
      '--zip',
      zipPath,
    ]);
    if (verified.code !== 0 || !verified.stdout.includes(`Verified ${actual.length} document`)) {
      throw new Error(
        `CLI verify failed for ${pair.name} (exit ${verified.code}): ${verified.stderr}`,
      );
    }

    pairCount += 1;
    documentCount += actual.length;
    console.log(`CLI ${pair.name}: ${actual.length} document(s) match golden hashes and verify.`);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}

// Strict mode must exit 1 when a placeholder has no column.
const missing = manifest.pairs.find((pair) => pair.name === 'missing-placeholder');
if (!missing) throw new Error('Missing the missing-placeholder pair in the golden manifest.');
const strictOut = await mkdtemp(join(tmpdir(), 'legalmerge-cli-strict-'));
try {
  const result = runCli([
    'merge',
    '--template',
    join(ROOT, 'fixtures', missing.template),
    '--data',
    join(ROOT, 'fixtures', missing.data),
    '--out',
    strictOut,
    '--pattern',
    missing.options.fileNamePattern,
    '--strict',
  ]);
  if (result.code !== 1 || !result.stderr.includes('Strict mode')) {
    throw new Error(
      `Expected strict mode exit 1 for ${missing.name}, got exit ${result.code}: ${result.stderr}`,
    );
  }
  console.log('CLI missing-placeholder --strict: exit 1 as expected.');
} finally {
  await rm(strictOut, { recursive: true, force: true });
}

console.log(
  `CLI fixture eval passed: ${pairCount} pairs, ${documentCount} documents with golden hashes.`,
);
