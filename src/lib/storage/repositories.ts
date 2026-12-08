import type { DatasetRow } from '../data/dataset';
import { AppError } from '../errors';
import { openDatabase, type StoredDataFile, type StoredTemplate } from './db';

/** Turn a storage failure into a message the user can act on. */
export function toStorageError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  const name = (error as { name?: unknown } | null)?.name;
  if (name === 'QuotaExceededError') {
    return new AppError(
      'STORAGE_QUOTA',
      'The browser has no room left to save that file.',
      'Delete saved templates or data files you no longer need, then save it again.',
    );
  }
  if (name === 'SecurityError' || name === 'InvalidStateError' || name === 'NotSupportedError') {
    return new AppError(
      'STORAGE_BLOCKED',
      'This browser will not let the app save files.',
      'Allow site data for this page, or work without saving for now.',
    );
  }
  return new AppError(
    'STORAGE_FAILED',
    'The saved files could not be read.',
    'Reload the page and try again.',
  );
}

/** All saved templates, newest first. */
export async function listTemplates(): Promise<StoredTemplate[]> {
  try {
    const db = await openDatabase();
    const templates = await db.getAllFromIndex('templates', 'by_createdAt');
    return templates.reverse();
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function getTemplate(id: string): Promise<StoredTemplate | undefined> {
  try {
    const db = await openDatabase();
    return await db.get('templates', id);
  } catch (error) {
    throw toStorageError(error);
  }
}

/** Add a template or replace the one with the same id. */
export async function putTemplate(template: StoredTemplate): Promise<void> {
  try {
    const db = await openDatabase();
    await db.put('templates', template);
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function deleteTemplate(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await db.delete('templates', id);
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function clearTemplates(): Promise<void> {
  try {
    const db = await openDatabase();
    await db.clear('templates');
  } catch (error) {
    throw toStorageError(error);
  }
}

/** Make a data-file record. The rows become compact JSON, not one object each. */
export function createDataFile(input: {
  id: string;
  name: string;
  columns: string[];
  rows: DatasetRow[];
  createdAt: number;
}): StoredDataFile {
  return {
    id: input.id,
    name: input.name,
    columns: [...input.columns],
    rowCount: input.rows.length,
    createdAt: input.createdAt,
    rows: new Blob([JSON.stringify(input.rows)], { type: 'application/json' }),
  };
}

/** All saved data files, newest first. Rows are left on disk until needed. */
export async function listDataFiles(): Promise<StoredDataFile[]> {
  try {
    const db = await openDatabase();
    const files = await db.getAllFromIndex('dataFiles', 'by_createdAt');
    return files.reverse();
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function getDataFile(id: string): Promise<StoredDataFile | undefined> {
  try {
    const db = await openDatabase();
    return await db.get('dataFiles', id);
  } catch (error) {
    throw toStorageError(error);
  }
}

/** Add a data file or replace the one with the same id. */
export async function putDataFile(file: StoredDataFile): Promise<void> {
  try {
    const db = await openDatabase();
    await db.put('dataFiles', file);
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function deleteDataFile(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await db.delete('dataFiles', id);
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function clearDataFiles(): Promise<void> {
  try {
    const db = await openDatabase();
    await db.clear('dataFiles');
  } catch (error) {
    throw toStorageError(error);
  }
}

/** Remove every saved template and data file in one step. */
export async function clearAllSaved(): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(['templates', 'dataFiles'], 'readwrite');
    await Promise.all([
      tx.objectStore('templates').clear(),
      tx.objectStore('dataFiles').clear(),
      tx.done,
    ]);
  } catch (error) {
    throw toStorageError(error);
  }
}

/** Read the rows of a saved data file. Use it only when a merge needs them. */
export async function readDataFile(id: string): Promise<DatasetRow[] | undefined> {
  let saved: StoredDataFile | undefined;
  try {
    saved = await getDataFile(id);
    if (!saved) return undefined;
    const parsed: unknown = JSON.parse(await saved.rows.text());
    if (!Array.isArray(parsed)) throw new AppError('STORAGE_FAILED', 'That data file is damaged.');
    return parsed as DatasetRow[];
  } catch (error) {
    throw toStorageError(error);
  }
}

export type { StoredDataFile, StoredTemplate };
