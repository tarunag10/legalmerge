// Bundle the CLI and the shared engine into one Node script.
import { readFileSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = join(root, 'packages/cli/dist/bin.js');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

await build({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  entryPoints: [join(root, 'packages/cli/src/bin.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  packages: 'external',
  banner: { js: '#!/usr/bin/env node' },
  logLevel: 'info',
});

await chmod(outfile, 0o755);
