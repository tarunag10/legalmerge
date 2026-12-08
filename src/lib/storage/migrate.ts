import type { DatasetRow } from '../data/dataset';
import {
  createDataFile,
  listDataFiles,
  listTemplates,
  putDataFile,
  putTemplate,
  toStorageError,
} from './repositories';

/** Keys that older versions of the app used for templates and data files. */
export const LEGACY_TEMPLATE_KEY = 'legalmerge_templates';
export const LEGACY_DATA_FILE_KEY = 'legalmerge_datafiles';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

type LegacyTemplate = {
  id?: unknown;
  name?: unknown;
  originalName?: unknown;
  content?: unknown;
  placeholderNames?: unknown;
  createdAt?: unknown;
};

type LegacyDataFile = {
  id?: unknown;
  name?: unknown;
  columns?: unknown;
  rows?: unknown;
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

function parseList(raw: string | null): unknown[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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

/** Keep only the column values of an old row, as text. */
function cleanRows(rows: unknown[], columns: string[]): DatasetRow[] {
  const clean: DatasetRow[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record: DatasetRow = {};
    let filled = false;
    for (const column of columns) {
      const value = String((row as Record<string, unknown>)[column] ?? '').trim();
      record[column] = value;
      if (value) filled = true;
    }
    if (filled) clean.push(record);
  }
  return clean;
}

/**
 * Move data files from an old localStorage value into IndexedDB. A file that is
 * already saved is skipped, so this can run on every start.
 */
export async function importLegacyDataFiles(raw: string | null): Promise<number> {
  const list = parseList(raw);
  if (list.length === 0) return 0;

  const existing = new Set((await listDataFiles()).map((file) => file.id));
  let imported = 0;

  for (const item of list as LegacyDataFile[]) {
    if (!item || typeof item !== 'object') continue;

    const id = text(item.id, '') || `legacy_data_${imported}`;
    if (existing.has(id)) continue;
    if (!Array.isArray(item.rows) || item.rows.length === 0) continue;

    const columns = Array.isArray(item.columns)
      ? item.columns.map((column) => String(column)).filter((column) => column)
      : Object.keys((item.rows[0] ?? {}) as Record<string, unknown>);
    if (columns.length === 0) continue;

    const rows = cleanRows(item.rows, columns);
    if (rows.length === 0) continue;

    await putDataFile(
      createDataFile({
        id,
        name: text(item.name, 'Saved data'),
        columns,
        rows,
        createdAt: Number(item.createdAt) || Date.now(),
      }),
    );

    existing.add(id);
    imported += 1;
  }

  return imported;
}

/** Read one old key. A browser that blocks storage gives null. */
function readLegacy(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function removeLegacy(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // The files are saved; a leftover key is harmless.
  }
}

/** Remove both old keys. "Delete all" uses this to leave a clean profile. */
export function clearLegacyStorage(): void {
  removeLegacy(LEGACY_TEMPLATE_KEY);
  removeLegacy(LEGACY_DATA_FILE_KEY);
}

/**
 * One-time move of the old `localStorage` templates. The old key is removed
 * only after every template is stored, so a failed move loses nothing.
 */
export async function migrateLocalStorageTemplates(): Promise<number> {
  const raw = readLegacy(LEGACY_TEMPLATE_KEY);
  if (!raw) return 0;

  let imported: number;
  try {
    imported = await importLegacyTemplates(raw);
  } catch (error) {
    throw toStorageError(error);
  }
  removeLegacy(LEGACY_TEMPLATE_KEY);
  return imported;
}

/**
 * One-time move of the old `localStorage` data files. The old key is removed
 * only after every file is stored, so a failed move loses nothing.
 */
export async function migrateLocalStorageDataFiles(): Promise<number> {
  const raw = readLegacy(LEGACY_DATA_FILE_KEY);
  if (!raw) return 0;

  let imported: number;
  try {
    imported = await importLegacyDataFiles(raw);
  } catch (error) {
    throw toStorageError(error);
  }
  removeLegacy(LEGACY_DATA_FILE_KEY);
  return imported;
}
