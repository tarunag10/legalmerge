/**
 * Scanners for the privacy guard tests. The app must not call the network
 * and must not load remote scripts, fonts, images or tracking code.
 */

export type GuardMatch = {
  rule: string;
  line: number;
  text: string;
};

export type AllowEntry = {
  /** Path from the project root, with forward slashes. */
  file: string;
  rule: string;
  reason: string;
};

/**
 * Network calls that are allowed in the app source. Empty today: the whole
 * app runs in the browser and makes no request after the page loads.
 */
export const NETWORK_ALLOWLIST: readonly AllowEntry[] = [];

// The words are split so this file does not match its own rules.
const NETWORK_RULES: readonly { name: string; pattern: RegExp }[] = [
  { name: 'fetch', pattern: new RegExp('\\bfet' + 'ch\\s*\\(', 'g') },
  { name: 'xhr', pattern: new RegExp('\\bXML' + 'Http' + 'Request\\b', 'g') },
  { name: 'beacon', pattern: new RegExp('\\bsend' + 'Beacon\\b', 'g') },
  { name: 'websocket', pattern: new RegExp('\\bWeb' + 'Socket\\b', 'g') },
  { name: 'eventsource', pattern: new RegExp('\\bEvent' + 'Source\\b', 'g') },
  { name: 'import-scripts', pattern: new RegExp('\\bimport' + 'Scripts\\s*\\(', 'g') },
  {
    name: 'service-worker',
    pattern: new RegExp('serviceWorker\\s*\\.\\s*reg' + 'ister', 'g'),
  },
];

const REMOTE_RULES: readonly { name: string; pattern: RegExp }[] = [
  {
    name: 'remote-import',
    pattern: /(?:from\s+|import\s*\(|require\s*\()\s*['"]https?:\/\//gi,
  },
  { name: 'remote-css-import', pattern: /@import\s+(?:url\()?\s*['"]?https?:\/\//gi },
  { name: 'remote-css-url', pattern: /url\(\s*['"]?https?:\/\//gi },
  { name: 'remote-script', pattern: /<script\b[^>]*\bsrc\s*=\s*['"]https?:\/\//gi },
  {
    name: 'remote-link',
    // A canonical link points to this site and does not load a resource.
    pattern: /<link\b(?![^>]*\brel\s*=\s*['"]canonical['"])[^>]*\bhref\s*=\s*['"]https?:\/\//gi,
  },
  { name: 'remote-image', pattern: /<img\b[^>]*\bsrc\s*=\s*['"]https?:\/\//gi },
  { name: 'remote-font', pattern: /@font-face[\s\S]{0,400}?https?:\/\//gi },
];

const TRACKING_RULES: readonly { name: string; pattern: RegExp }[] = [
  {
    name: 'analytics',
    pattern: new RegExp(
      'google-analy' +
        'tics|googletag' +
        'manager|\\bgt' +
        'ag\\s*\\(|plausible\\.' +
        'io|posth' +
        'og|mixpan' +
        'el|segment\\.' +
        'io|hotj' +
        'ar|sentry\\.' +
        'io',
      'gi',
    ),
  },
];

function lineAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function excerptAt(source: string, index: number): string {
  const start = source.lastIndexOf('\n', index) + 1;
  const endBreak = source.indexOf('\n', index);
  const end = endBreak === -1 ? source.length : endBreak;
  const line = source.slice(start, end).trim();
  return line.length > 160 ? `${line.slice(0, 157)}...` : line;
}

function scan(source: string, rules: readonly { name: string; pattern: RegExp }[]): GuardMatch[] {
  const matches: GuardMatch[] = [];
  for (const rule of rules) {
    rule.pattern.lastIndex = 0;
    let found = rule.pattern.exec(source);
    while (found) {
      matches.push({
        rule: rule.name,
        line: lineAt(source, found.index),
        text: excerptAt(source, found.index),
      });
      if (found[0].length === 0) rule.pattern.lastIndex += 1;
      found = rule.pattern.exec(source);
    }
  }
  return matches.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}

/** Network calls in one source file. */
export function findNetworkUse(source: string): GuardMatch[] {
  return scan(source, NETWORK_RULES);
}

/** Remote scripts, styles, fonts and images in one source file. */
export function findRemoteResourceUse(source: string): GuardMatch[] {
  return scan(source, REMOTE_RULES);
}

/** Analytics and tracking code in one source file. */
export function findTrackingUse(source: string): GuardMatch[] {
  return scan(source, TRACKING_RULES);
}
