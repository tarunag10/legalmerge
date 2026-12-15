// Enforce the initial bundle budget: 300 kB gzip for the scripts and styles
// that load with index.html. Lazy chunks (the Excel reader) are not counted.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const LIMIT_BYTES = 300 * 1024;
const indexPath = join(DIST, 'index.html');

if (!existsSync(indexPath)) {
  console.error('dist/index.html is missing. Run npm run build first.');
  process.exit(1);
}

const html = readFileSync(indexPath, 'utf8');
const assets = new Set();

for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) {
  assets.add(match[1]);
}
for (const match of html.matchAll(/<link\b[^>]*>/g)) {
  const tag = match[0];
  const href = /href="([^"]+)"/.exec(tag)?.[1];
  if (href && /rel="(?:stylesheet|modulepreload)"/.test(tag)) assets.add(href);
}

if (assets.size === 0) {
  console.error('No initial scripts or styles found in dist/index.html.');
  process.exit(1);
}

let total = 0;
for (const asset of [...assets].sort()) {
  const path = join(DIST, asset.replace(/^\//, ''));
  if (!existsSync(path)) {
    console.error(`Missing built asset: ${asset}`);
    process.exit(1);
  }
  const raw = readFileSync(path);
  const gzip = gzipSync(raw, { level: 9 }).length;
  total += gzip;
  console.log(
    `${asset}: ${(raw.length / 1024).toFixed(1)} kB raw, ${(gzip / 1024).toFixed(1)} kB gzip`,
  );
}

console.log(`Initial bundle: ${(total / 1024).toFixed(1)} kB gzip (limit 300 kB gzip)`);
if (total > LIMIT_BYTES) {
  console.error(
    `Bundle budget exceeded: ${(total / 1024).toFixed(1)} kB gzip is over 300 kB gzip.`,
  );
  process.exit(1);
}
