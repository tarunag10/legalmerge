import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type RGBA = [number, number, number, number];

const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`Missing block ${selector}`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const body = css.slice(open + 1, close);
  const tokens: Record<string, string> = {};
  for (const match of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

const themes: Record<'light' | 'dark', Record<string, string>> = {
  light: block(':root'),
  dark: block('.dark'),
};

function parseColor(value: string): RGBA {
  const text = value.trim();
  if (text.startsWith('#')) {
    let hex = text.slice(1);
    if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
      1,
    ];
  }
  const match = text.match(/rgba?\(([^)]+)\)/);
  if (!match) throw new Error(`Cannot read color ${value}`);
  const parts = match[1].split(',').map((part) => Number(part.trim()));
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
}

function over(top: RGBA, base: RGBA): RGBA {
  const alpha = top[3];
  return [
    top[0] * alpha + base[0] * (1 - alpha),
    top[1] * alpha + base[1] * (1 - alpha),
    top[2] * alpha + base[2] * (1 - alpha),
    1,
  ];
}

function luminance(color: RGBA): number {
  const channel = (value: number) => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color[0]) + 0.7152 * channel(color[1]) + 0.0722 * channel(color[2]);
}

function ratio(foreground: RGBA, background: RGBA): number {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function token(theme: 'light' | 'dark', name: string): string {
  const value = themes[theme][`--${name}`];
  if (!value) throw new Error(`Missing token --${name} in ${theme}`);
  return value;
}

/** Contrast of a foreground token on a background token, with the background laid over a base. */
function contrast(
  theme: 'light' | 'dark',
  foreground: string,
  background: string,
  base = 'surface',
): number {
  const baseColor = parseColor(token(theme, base));
  const bgToken = parseColor(token(theme, background));
  const bg = bgToken[3] < 1 ? over(bgToken, baseColor) : bgToken;
  const fgToken = parseColor(token(theme, foreground));
  const fg = fgToken[3] < 1 ? over(fgToken, bg) : fgToken;
  return ratio(fg, bg);
}

const REQUIRED_COLORS = [
  'bg',
  'surface',
  'surface-2',
  'surface-3',
  'text',
  'text-2',
  'text-muted',
  'text-faint',
  'border',
  'border-strong',
  'accent',
  'accent-hover',
  'accent-text',
  'accent-soft',
  'danger',
  'danger-soft',
  'ok',
  'ok-soft',
  'warn',
  'warn-soft',
];

describe('design tokens', () => {
  it('defines every colour token in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const name of REQUIRED_COLORS) {
        expect(themes[theme][`--${name}`], `${theme} --${name}`).toBeTruthy();
      }
    }
  });

  it('maps the semantic tokens for Tailwind utilities', () => {
    for (const name of ['bg', 'surface', 'surface-2', 'text', 'text-muted', 'border', 'accent']) {
      expect(css).toContain(`--color-${name}: var(--${name});`);
    }
  });

  for (const theme of ['light', 'dark'] as const) {
    describe(theme, () => {
      it('keeps every text colour at 4.5:1 or more on every surface', () => {
        for (const fg of ['text', 'text-2', 'text-muted', 'text-faint']) {
          for (const bg of ['bg', 'surface', 'surface-2', 'surface-3']) {
            expect(contrast(theme, fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      });

      it('keeps coloured text and status labels at 4.5:1 or more', () => {
        expect(contrast(theme, 'accent', 'surface')).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme, 'accent', 'accent-soft', 'bg')).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme, 'accent', 'accent-soft', 'surface')).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme, 'accent-text', 'accent')).toBeGreaterThanOrEqual(4.5);
        for (const name of ['ok', 'warn', 'danger'] as const) {
          expect(contrast(theme, name, 'surface'), `${name} on surface`).toBeGreaterThanOrEqual(
            4.5,
          );
          expect(
            contrast(theme, name, `${name}-soft`, 'surface'),
            `${name} on soft`,
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            contrast(theme, name, `${name}-soft`, 'bg'),
            `${name} on soft over bg`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      });

      it('keeps primary button text and control borders at 3:1 or more', () => {
        expect(contrast(theme, 'text', 'surface')).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme, 'surface', 'text')).toBeGreaterThanOrEqual(10);
        for (const bg of ['surface', 'surface-2', 'surface-3']) {
          expect(contrast(theme, 'border-strong', bg), `border on ${bg}`).toBeGreaterThanOrEqual(3);
        }
        expect(contrast(theme, 'accent', 'surface')).toBeGreaterThanOrEqual(3);
      });
    });
  }
});
