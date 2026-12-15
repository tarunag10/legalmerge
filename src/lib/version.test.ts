import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMergeReport } from './merge/report';
import { APP_VERSION } from './version';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

describe('APP_VERSION', () => {
  it('matches the version in package.json and follows semver', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('goes into every merge report', async () => {
    const report = await buildMergeReport({
      template: { fileName: 'letter.docx', bytes: 1, sha256: 'a'.repeat(64) },
      dataset: { fileName: 'data.csv', rowCount: 0, sha256: 'b'.repeat(64) },
      options: { missing: 'keep', fileNamePattern: 'Document_{{Index}}' },
      outputs: [],
    });
    expect(report.appVersion).toBe(APP_VERSION);
  });
});
