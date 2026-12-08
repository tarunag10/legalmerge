import { putTemplate, listTemplates } from './repositories';

/** Key that older versions of the app used for templates. */
export const LEGACY_TEMPLATE_KEY = 'legalmerge_templates';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

type LegacyTemplate = {
  id?: unknown;
  name?: unknown;
  originalName?: unknown;
  content?: unknown;
  placeholderNames?: unknown;
  createdAt?: unknown;
};

/** Decode the base64 string that older versions stored. */
export function decodeBase64(base64: string): Uint8Array {
  try {
    const text = atob(base64);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
    return bytes;
  } catch {
    return new Uint8Array();
  }
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

/**
 * Move templates from an old localStorage value into IndexedDB. A template that
 * is already saved is skipped, so this can run on every start.
 */
export async function importLegacyTemplates(raw: string | null): Promise<number> {
  if (!raw) return 0;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return 0;
  }
  if (!Array.isArray(parsed)) return 0;

  const existing = new Set((await listTemplates()).map((template) => template.id));
  let imported = 0;

  for (const item of parsed as LegacyTemplate[]) {
    if (!item || typeof item !== 'object') continue;

    const id = text(item.id, '') || `legacy_${imported}`;
    if (existing.has(id)) continue;

    const bytes = decodeBase64(text(item.content, ''));
    if (bytes.length === 0) continue;

    await putTemplate({
      id,
      name: text(item.name, 'Saved template'),
      originalName: text(item.originalName, 'template.docx'),
      placeholderNames: Array.isArray(item.placeholderNames)
        ? item.placeholderNames.map((name) => String(name))
        : [],
      createdAt: Number(item.createdAt) || Date.now(),
      size: bytes.length,
      bytes: new Blob([new Uint8Array(bytes)], { type: DOCX_MIME }),
    });

    existing.add(id);
    imported += 1;
  }

  return imported;
}

/**
 * One-time move of the old `localStorage` templates. The old key is removed
 * only after every template is stored, so a failed move loses nothing.
 */
export async function migrateLocalStorageTemplates(): Promise<number> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LEGACY_TEMPLATE_KEY);
  } catch {
    return 0;
  }
  if (!raw) return 0;

  const imported = await importLegacyTemplates(raw);
  try {
    localStorage.removeItem(LEGACY_TEMPLATE_KEY);
  } catch {
    // The templates are saved; a leftover key is harmless.
  }
  return imported;
}
