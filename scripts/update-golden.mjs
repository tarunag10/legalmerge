// Regenerate fixtures/golden/manifest.json and the text snapshots.
// Run with `npm run golden:update`, then review `git diff fixtures/golden`.
import { spawnSync } from 'node:child_process';

const result = spawnSync('npx', ['vitest', 'run', 'src/lib/evals/golden.test.ts'], {
  stdio: 'inherit',
  env: { ...process.env, UPDATE_GOLDEN: '1' },
  shell: process.platform === 'win32',
});

process.exit(result.status ?? 1);
