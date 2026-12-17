/** Shared limits and path checks for every ZIP the app reads. */
export const MAX_ZIP_ENTRIES = 20_000;
export const MAX_ZIP_BYTES = 200 * 1024 * 1024;

export function hasControlCharacters(name: string): boolean {
  for (let index = 0; index < name.length; index += 1) {
    const code = name.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * True for a ZIP entry name that can escape the target folder or confuse a
 * file system: empty, absolute, backslash, control characters or `..` parts.
 */
export function isUnsafeZipPath(name: string): boolean {
  if (!name || name === '.' || name === '..') return true;
  if (name.startsWith('/') || name.startsWith('\\')) return true;
  if (name.includes('\\') || hasControlCharacters(name)) return true;
  return name.split('/').some((part) => part === '..');
}
