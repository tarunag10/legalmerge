import { AppError } from '../errors';
import { openDatabase, type StoredTemplate } from './db';

/** Turn a storage failure into a message the user can act on. */
export function toStorageError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  const name = (error as { name?: unknown } | null)?.name;
  if (name === 'QuotaExceededError') {
    return new AppError(
      'STORAGE_QUOTA',
      'The browser has no room left to save that template.',
      'Delete templates you no longer need, then save it again.',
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
    'The saved templates could not be read.',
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

export type { StoredTemplate };
