import { describe, expect, it } from 'vitest';
import {
  LEGACY_THEME_KEY,
  THEME_STORAGE_KEY,
  nextThemePreference,
  parseThemePreference,
  readStoredTheme,
  resolveTheme,
  themeLabel,
  themeToggleLabel,
} from './theme';

function storage(values: Record<string, string>) {
  return { getItem: (key: string) => values[key] ?? null };
}

describe('theme preference', () => {
  it('accepts system, light and dark, and treats other values as system', () => {
    expect(parseThemePreference('system')).toBe('system');
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('sepia')).toBe('system');
    expect(parseThemePreference(null)).toBe('system');
  });

  it('reads the saved tri-state value first', () => {
    expect(readStoredTheme(storage({ [THEME_STORAGE_KEY]: 'dark' }))).toBe('dark');
    expect(readStoredTheme(storage({ [THEME_STORAGE_KEY]: 'light' }))).toBe('light');
    expect(readStoredTheme(storage({ [THEME_STORAGE_KEY]: 'system' }))).toBe('system');
  });

  it('falls back to the old dark-mode key', () => {
    expect(readStoredTheme(storage({ [LEGACY_THEME_KEY]: 'true' }))).toBe('dark');
    expect(readStoredTheme(storage({ [LEGACY_THEME_KEY]: 'false' }))).toBe('light');
    expect(readStoredTheme(storage({}))).toBe('system');
    expect(readStoredTheme(null)).toBe('system');
  });

  it('resolves system with the system setting', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('cycles through the three states and back', () => {
    expect(nextThemePreference('system')).toBe('light');
    expect(nextThemePreference('light')).toBe('dark');
    expect(nextThemePreference('dark')).toBe('system');
  });

  it('names the current and next state for the theme button', () => {
    expect(themeLabel('system')).toBe('System');
    expect(themeToggleLabel('system', 'dark')).toBe('Theme: System (dark). Switch to Light.');
    expect(themeToggleLabel('light', 'light')).toBe('Theme: Light (light). Switch to Dark.');
    expect(themeToggleLabel('dark', 'dark')).toBe('Theme: Dark (dark). Switch to System.');
  });
});
