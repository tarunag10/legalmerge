export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'legalmerge_theme';
export const LEGACY_THEME_KEY = 'legalmerge_darkmode';

const PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark'];

/** Turn any stored value into a valid theme preference. Unknown values mean system. */
export function parseThemePreference(value: string | null | undefined): ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

type ThemeStorage = { getItem(key: string): string | null };

/** Read the saved preference. Old binary dark-mode values are read once, as a fallback. */
export function readStoredTheme(storage?: ThemeStorage | null): ThemePreference {
  if (!storage) return 'system';
  const stored = storage.getItem(THEME_STORAGE_KEY);
  if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  const legacy = storage.getItem(LEGACY_THEME_KEY);
  if (legacy === 'true') return 'dark';
  if (legacy === 'false') return 'light';
  return 'system';
}

/** Pick the theme to show, using the system setting when the preference is system. */
export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

/** The order for the theme button: system, then light, then dark, then system again. */
export function nextThemePreference(preference: ThemePreference): ThemePreference {
  const index = PREFERENCES.indexOf(preference);
  return PREFERENCES[(index + 1) % PREFERENCES.length] ?? 'system';
}

export function themeLabel(preference: ThemePreference): string {
  if (preference === 'system') return 'System';
  if (preference === 'dark') return 'Dark';
  return 'Light';
}

/** Name for the theme button, so a screen reader knows the current and next state. */
export function themeToggleLabel(preference: ThemePreference, resolved: ResolvedTheme): string {
  return `Theme: ${themeLabel(preference)} (${resolved}). Switch to ${themeLabel(
    nextThemePreference(preference),
  )}.`;
}
