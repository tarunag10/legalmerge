import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY, INLINE_THEME_SCRIPT_HASH, SECURITY_HEADERS } from './policy';

type VercelConfig = {
  buildCommand?: string;
  installCommand?: string;
  outputDirectory?: string;
  headers?: { source: string; headers: { key: string; value: string }[] }[];
  rewrites?: { source: string; destination: string }[];
};

const vercel = JSON.parse(
  readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8'),
) as VercelConfig;
const indexHtml = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');

const siteHeaders = vercel.headers?.find((entry) => entry.source === '/(.*)')?.headers ?? [];
const headerMap = Object.fromEntries(siteHeaders.map((header) => [header.key, header.value]));

const directive = (name: string): string => {
  const part = CONTENT_SECURITY_POLICY.split(';')
    .map((piece) => piece.trim())
    .find((piece) => piece === name || piece.startsWith(`${name} `));
  return part ?? '';
};

describe('security headers', () => {
  it('sends the same headers as the policy module', () => {
    expect(headerMap).toEqual(SECURITY_HEADERS);
  });

  it('allows only the theme bootstrap inline script', () => {
    const inlineScripts = [
      ...indexHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi),
    ];
    expect(inlineScripts).toHaveLength(1);

    const script = inlineScripts[0]?.[1] ?? '';
    const hash = `sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}`;
    expect(
      INLINE_THEME_SCRIPT_HASH,
      'Update INLINE_THEME_SCRIPT_HASH and the CSP in vercel.json to match index.html.',
    ).toBe(hash);

    const scriptSrc = directive('script-src');
    expect(scriptSrc).toContain(`'${hash}'`);
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).toContain("'self'");
  });

  it('keeps the network and embedding rules tight', () => {
    expect(directive('default-src')).toBe("default-src 'self'");
    expect(directive('connect-src')).toBe("connect-src 'self'");
    expect(directive('img-src')).toBe("img-src 'self' data:");
    expect(directive('font-src')).toBe("font-src 'self'");
    expect(directive('worker-src')).toBe("worker-src 'self'");
    expect(directive('object-src')).toBe("object-src 'none'");
    expect(directive('base-uri')).toBe("base-uri 'self'");
    expect(directive('form-action')).toBe("form-action 'none'");
    expect(directive('frame-ancestors')).toBe("frame-ancestors 'none'");
  });

  it('sets the supporting security headers', () => {
    expect(headerMap['X-Content-Type-Options']).toBe('nosniff');
    expect(headerMap['Referrer-Policy']).toBe('no-referrer');
    expect(headerMap['X-Frame-Options']).toBe('DENY');
    expect(headerMap['Cross-Origin-Opener-Policy']).toBe('same-origin');

    const hsts = headerMap['Strict-Transport-Security'] ?? '';
    expect(hsts).toMatch(/^max-age=\d+/);
    const maxAge = Number(/max-age=(\d+)/.exec(hsts)?.[1] ?? 0);
    expect(maxAge).toBeGreaterThanOrEqual(31536000);

    const permissions = headerMap['Permissions-Policy'] ?? '';
    for (const feature of ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()']) {
      expect(permissions).toContain(feature);
    }
  });

  it('has no catch-all rewrite and pins the Vercel build', () => {
    // The app has no client-side URL routes, so no rewrite is needed.
    expect(vercel.rewrites).toBeUndefined();
    expect(vercel.buildCommand).toBe('npm run build');
    expect(vercel.installCommand).toBe('npm ci');
    expect(vercel.outputDirectory).toBe('dist');
  });
});
