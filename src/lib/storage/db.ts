import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export const DB_NAME = 'legalmerge';
export const DB_VERSION = 1;
export const TEMPLATE_STORE = 'templates';
export const TEMPLATE_ORDER = 'by_createdAt';

/** One saved .docx. The file bytes live in a Blob, not in a string. */
export type StoredTemplate = {
  id: string;
  name: string;
  originalName: string;
  placeholderNames: string[];
  createdAt: number;
  /** Size of the .docx in bytes. Used to show the file size. */
  size: number;
  bytes: Blob;
};

interface LegalMergeSchema extends DBSchema {
  templates: {
    key: string;
    value: StoredTemplate;
    indexes: { by_createdAt: number };
  };
}

let database: Promise<IDBPDatabase<LegalMergeSchema>> | null = null;

/** Open the database once and reuse the connection. */
export function openDatabase(): Promise<IDBPDatabase<LegalMergeSchema>> {
  if (!database) {
    database = openDB<LegalMergeSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const store = db.createObjectStore(TEMPLATE_STORE, { keyPath: 'id' });
        store.createIndex(TEMPLATE_ORDER, 'createdAt');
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
