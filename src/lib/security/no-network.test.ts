import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  NETWORK_ALLOWLIST,
  findNetworkUse,
  findRemoteResourceUse,
  findTrackingUse,
} from './no-network';

const root = fileURLToPath(new URL('../../../', import.meta.url));

function sourceFiles(): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '__fixtures__') continue;
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx|css)$/.test(entry.name)) continue;
      if (/\.test\.tsx?$/.test(entry.name)) continue;
      files.push(full);
    }
  };
  walk(join(root, 'src'));
  return files;
}

function appSourceEntries(): { file: string; source: string }[] {
  const entries = sourceFiles().map((full) => ({
    file: relative(root, full).replaceAll('\\', '/'),
    source: readFileSync(full, 'utf8'),
  }));
  entries.push({ file: 'index.html', source: readFileSync(join(root, 'index.html'), 'utf8') });
  return entries;
}

function allowed(file: string, rule: string): boolean {
  return NETWORK_ALLOWLIST.some((entry) => entry.file === file && entry.rule === rule);
}

describe('network guard', () => {
  it('has no exceptions today', () => {
    expect(NETWORK_ALLOWLIST).toEqual([]);
  });

  it('flags every network API', () => {
    const samples: [string, string][] = [
      [`fetch('/api/data')`, 'fetch'],
      ['window.fetch(url)', 'fetch'],
      ['const request = new XMLHttpRequest();', 'xhr'],
      [`navigator.sendBeacon('/log', body)`, 'beacon'],
      ['const socket = new WebSocket(url);', 'websocket'],
      ['const events = new EventSource(url);', 'eventsource'],
      [`importScripts('worker.js')`, 'import-scripts'],
      [`navigator.serviceWorker.register('/sw.js')`, 'service-worker'],
    ];
    for (const [source, rule] of samples) {
      expect(
        findNetworkUse(source).map((match) => match.rule),
        source,
      ).toContain(rule);
    }
    expect(findNetworkUse('const value = myfetch(1);')).toEqual([]);
  });

  it('flags remote resources, third-party fonts and tracking', () => {
    const remoteSamples = [
      `import x from 'https://cdn.example.test/lib.js';`,
      `@import url("https://fonts.googleapis.com/css2?family=Inter");`,
      `background: url(https://cdn.example.test/bg.png);`,
      `<script src="https://cdn.example.test/app.js"></script>`,
      `<link rel="stylesheet" href="https://fonts.example.test/font.css">`,
      `<img src="https://cdn.example.test/logo.png" alt="">`,
    ];
    for (const source of remoteSamples) {
      expect(findRemoteResourceUse(source).length, source).toBeGreaterThan(0);
    }
    expect(
      findRemoteResourceUse('<link rel="canonical" href="https://legalmerge.vercel.app/">'),
    ).toEqual([]);

    const trackingSamples = [
      `const s = document.createElement('script'); s.src = 'https://www.googletagmanager.com/gtm.js';`,
      `window.gtag('config', 'G-123');`,
      `https://plausible.io/js/script.js`,
    ];
    for (const source of trackingSamples) {
      expect(findTrackingUse(source).length, source).toBeGreaterThan(0);
    }
  });

  it('fails when a fetch is added to the app source', () => {
    const main = readFileSync(join(root, 'src', 'main.tsx'), 'utf8');
    expect(findNetworkUse(`${main}\nfetch('/api/upload');`).map((match) => match.rule)).toContain(
      'fetch',
    );
  });

  it('finds no network use in the app source', () => {
    const violations = appSourceEntries().flatMap(({ file, source }) =>
      findNetworkUse(source)
        .filter((match) => !allowed(file, match.rule))
        .map((match) => `${file}:${match.line} [${match.rule}] ${match.text}`),
    );
    expect(violations).toEqual([]);
  });

  it('finds no remote resources, fonts or tracking in the app source', () => {
    const violations = appSourceEntries().flatMap(({ file, source }) => [
      ...findRemoteResourceUse(source).map(
        (match) => `${file}:${match.line} [${match.rule}] ${match.text}`,
      ),
      ...findTrackingUse(source).map(
        (match) => `${file}:${match.line} [${match.rule}] ${match.text}`,
      ),
    ]);
    expect(violations).toEqual([]);
  });
});
