import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { DataRule } from '../rules/rules';

export const DB_NAME = 'legalmerge';
export const DB_VERSION = 2;
export const TEMPLATE_STORE = 'templates';
export const TEMPLATE_ORDER = 'by_createdAt';
export const DATA_FILE_STORE = 'dataFiles';
export const DATA_FILE_ORDER = 'by_createdAt';

/** One saved .docx. The file bytes live in a Blob, not in a string. */
export type StoredTemplate = {
  id: string;
  name: string;
  originalName: string;
  placeholderNames: string[];
  /** Optional data rule table saved with the template. Absent means no rules. */
  rules?: DataRule[];
  createdAt: number;
  /** Size of the .docx in bytes. Used to show the file size. */
  size: number;
  bytes: Blob;
};

/** One saved data set. Rows live in a JSON Blob, so a big set stays small. */
export type StoredDataFile = {
  id: string;
  name: string;
  columns: string[];
  /** Number of rows, kept here so the list does not read the rows. */
  rowCount: number;
  createdAt: number;
  /** JSON text of the rows: an array of objects with column names as keys. */
  rows: Blob;
};

interface LegalMergeSchema extends DBSchema {
  templates: {
    key: string;
    value: StoredTemplate;
    indexes: { by_createdAt: number };
  };
  dataFiles: {
    key: string;
    value: StoredDataFile;
    indexes: { by_createdAt: number };
  };
}

let database: Promise<IDBPDatabase<LegalMergeSchema>> | null = null;

/**
 * Open the database once and reuse the connection. Version 1 had the template
 * store only. Version 2 adds the data-file store. An upgrade keeps the old
 * store, so saved templates survive the move.
 */
export function openDatabase(): Promise<IDBPDatabase<LegalMergeSchema>> {
  if (!database) {
    database = openDB<LegalMergeSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(TEMPLATE_STORE)) {
          const store = db.createObjectStore(TEMPLATE_STORE, { keyPath: 'id' });
          store.createIndex(TEMPLATE_ORDER, 'createdAt');
        }
        if (!db.objectStoreNames.contains(DATA_FILE_STORE)) {
          const store = db.createObjectStore(DATA_FILE_STORE, { keyPath: 'id' });
          store.createIndex(DATA_FILE_ORDER, 'createdAt');
        }
      },
    }).catch((error: unknown) => {
      // Let the next call try again instead of caching a broken connection.
      database = null;
      throw error;
    });
  }
  return database;
}

/** Close the connection. Tests and a full reset use this. */
export async function closeDatabase(): Promise<void> {
  const current = database;
  database = null;
  if (!current) return;
  try {
    const db = await current;
    db.close();
  } catch {
    // The connection never opened, so there is nothing to close.
  }
}
