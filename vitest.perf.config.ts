import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/lib/evals/perf.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
  },
});
