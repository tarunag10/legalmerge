import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url);
const indexHtml = readFileSync(new URL('index.html', root), 'utf8');
const SITE = 'https://legalmerge.vercel.app/';

function metaContent(attribute: 'property' | 'name', key: string): string | null {
  const tag = new RegExp(`<meta\\s+${attribute}="${key}"\\s+content="([^"]*)"`, 'i').exec(
    indexHtml,
  );
  return tag?.[1] ?? null;
}

function linkHref(rel: string): string | null {
  const tag = new RegExp(`<link\\s+rel="${rel}"\\s+href="([^"]*)"`, 'i').exec(indexHtml);
  return tag?.[1] ?? null;
}

describe('SEO and sharing', () => {
  it('has a title, a description and a canonical link', () => {
    expect(indexHtml).toMatch(/<title>LegalMerge[^<]*<\/title>/);
    expect(metaContent('name', 'description')).toContain('Word template');
    expect(linkHref('canonical')).toBe(SITE);
  });

  it('has Open Graph and Twitter card tags', () => {
    expect(metaContent('property', 'og:type')).toBe('website');
    expect(metaContent('property', 'og:title')).toContain('LegalMerge');
    expect(metaContent('property', 'og:description')).toContain('Word template');
    expect(metaContent('property', 'og:url')).toBe(SITE);
    expect(metaContent('property', 'og:image')).toBe(`${SITE}og-image.png`);
    expect(metaContent('property', 'og:image:width')).toBe('1200');
    expect(metaContent('property', 'og:image:height')).toBe('630');
    expect(metaContent('property', 'og:image:alt')).toContain('LegalMerge');
    expect(metaContent('name', 'twitter:card')).toBe('summary_large_image');
    expect(metaContent('name', 'twitter:image')).toBe(`${SITE}og-image.png`);
  });

  it('ships a 1200x630 PNG share image', () => {
    const png = readFileSync(new URL('public/og-image.png', root));
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });

  it('ships robots.txt and sitemap.xml for the production URL', () => {
    const robots = readFileSync(new URL('public/robots.txt', root), 'utf8');
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain(`Sitemap: ${SITE}sitemap.xml`);

    const sitemap = readFileSync(new URL('public/sitemap.xml', root), 'utf8');
    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemap).toContain(`<loc>${SITE}</loc>`);
  });

  it('has no analytics or third-party scripts', () => {
    expect(indexHtml).not.toMatch(/googletagmanager|google-analytics|\bgtag\b|plausible/i);
    expect(indexHtml).not.toMatch(/<script[^>]+src="https?:/i);
    expect(indexHtml).not.toMatch(/<link[^>]+href="https?:[^"]*(?:fonts|cdn)/i);
  });

  it('pins Node 20 for the Vercel build', () => {
    const nvmrc = readFileSync(new URL('.nvmrc', root), 'utf8').trim();
    expect(nvmrc).toBe('20');
  });
});
