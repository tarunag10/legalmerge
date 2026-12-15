import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'packages/cli/src/**/*.test.ts'],
    // The perf test runs in its own pass without coverage overhead (test:perf).
    exclude: ['**/node_modules/**', '**/dist/**', 'src/lib/evals/perf.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/lib/**/*.ts'],
      exclude: ['src/lib/**/*.test.ts', 'src/lib/**/__fixtures__/**'],
      reporter: ['text'],
      thresholds: {
        statements: 85,
        branches: 80,
        functions: 90,
        lines: 85,
      },
    },
  },
});
