import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDatabase, DB_NAME } from './db';
import {
  clearLegacyStorage,
  importLegacyDataFiles,
  importLegacyTemplates,
  LEGACY_DATA_FILE_KEY,
  LEGACY_TEMPLATE_KEY,
  migrateLocalStorageDataFiles,
  migrateLocalStorageTemplates,
} from './migrate';
import { listDataFiles, listTemplates, readDataFile } from './repositories';

const DOCX_BYTES = new Uint8Array([80, 75, 3, 4, 9, 9, 9]);

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function legacyList(): string {
  return JSON.stringify([
    {
      id: 'old-1',
      name: 'Old letter',
      originalName: 'letter.docx',
      content: base64(DOCX_BYTES),
      placeholderNames: ['ClientName', 'CaseNumber'],
      createdAt: 1234,
    },
  ]);
}

function legacyDataList(): string {
  return JSON.stringify([
    {
      id: 'data-1',
      name: 'Data_100',
      columns: ['ClientName', 'CaseNumber'],
      createdAt: 4321,
      rows: [
        { ClientName: 'Ada', CaseNumber: 'A-1', NotAColumn: 'drop me' },
        { ClientName: 'Bob', CaseNumber: 'B-2' },
      ],
    },
  ]);
}

function fakeLocalStorage(entries: Record<string, string>): Map<string, string> {
  const store = new Map<string, string>(Object.entries(entries));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  return store;
}

async function reset(): Promise<void> {
  await closeDatabase();
  await deleteDB(DB_NAME);
}

beforeEach(reset);
afterEach(async () => {
  vi.unstubAllGlobals();
  await closeDatabase();
});

describe('importLegacyTemplates', () => {
  it('moves a legacy template into IndexedDB with its bytes intact', async () => {
    const imported = await importLegacyTemplates(legacyList());
    const saved = await listTemplates();

    expect(imported).toBe(1);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      id: 'old-1',
      name: 'Old letter',
      originalName: 'letter.docx',
      placeholderNames: ['ClientName', 'CaseNumber'],
      createdAt: 1234,
      size: DOCX_BYTES.length,
    });

    const bytes = new Uint8Array(await saved[0]!.bytes.arrayBuffer());
    expect(Array.from(bytes)).toEqual(Array.from(DOCX_BYTES));
  });

  it('does not copy the same template twice', async () => {
    expect(await importLegacyTemplates(legacyList())).toBe(1);
    expect(await importLegacyTemplates(legacyList())).toBe(0);
    expect(await listTemplates()).toHaveLength(1);
  });

  it('ignores an empty, broken or unrelated value', async () => {
    expect(await importLegacyTemplates(null)).toBe(0);
    expect(await importLegacyTemplates('not json')).toBe(0);
    expect(await importLegacyTemplates('{"templates":[]}')).toBe(0);
    expect(await listTemplates()).toEqual([]);
  });

  it('skips an entry that has no file', async () => {
    const raw = JSON.stringify([{ id: 'x', name: 'No file', content: '' }]);

    expect(await importLegacyTemplates(raw)).toBe(0);
  });
});

describe('importLegacyDataFiles', () => {
  it('moves a legacy data file with its rows and column names', async () => {
    const imported = await importLegacyDataFiles(legacyDataList());
    const saved = await listDataFiles();

    expect(imported).toBe(1);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      id: 'data-1',
      name: 'Data_100',
      rowCount: 2,
      columns: ['ClientName', 'CaseNumber'],
      createdAt: 4321,
    });

    const rows = await readDataFile('data-1');
    expect(rows).toHaveLength(2);
    expect(rows?.[0]).toEqual({ ClientName: 'Ada', CaseNumber: 'A-1' });
    expect(rows?.[1]).toEqual({ ClientName: 'Bob', CaseNumber: 'B-2' });
  });

  it('does not copy the same file twice', async () => {
    expect(await importLegacyDataFiles(legacyDataList())).toBe(1);
    expect(await importLegacyDataFiles(legacyDataList())).toBe(0);
    expect(await listDataFiles()).toHaveLength(1);
  });

  it('takes the column names from the first row when the old list has none', async () => {
    const raw = JSON.stringify([{ id: 'x', name: 'No columns', rows: [{ ClientName: 'Ada' }] }]);

    expect(await importLegacyDataFiles(raw)).toBe(1);
    expect((await listDataFiles())[0]?.columns).toEqual(['ClientName']);
  });

  it('ignores an empty, broken or row-less value', async () => {
    expect(await importLegacyDataFiles(null)).toBe(0);
    expect(await importLegacyDataFiles('not json')).toBe(0);
    expect(await importLegacyDataFiles('{"data":[]}')).toBe(0);
    expect(await importLegacyDataFiles(JSON.stringify([{ id: 'x', rows: [] }]))).toBe(0);
    expect(await importLegacyDataFiles(JSON.stringify([{ id: 'x', rows: [{}, {}] }]))).toBe(0);
    expect(await listDataFiles()).toEqual([]);
  });
});

describe('clearLegacyStorage', () => {
  it('removes both old keys and leaves other keys alone', () => {
    const store = fakeLocalStorage({
      [LEGACY_TEMPLATE_KEY]: legacyList(),
      [LEGACY_DATA_FILE_KEY]: legacyDataList(),
      legalmerge_darkmode: 'true',
    });

    clearLegacyStorage();

    expect(store.has(LEGACY_TEMPLATE_KEY)).toBe(false);
    expect(store.has(LEGACY_DATA_FILE_KEY)).toBe(false);
    expect(store.get('legalmerge_darkmode')).toBe('true');
  });

  it('does not throw when the browser blocks storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
    });

    expect(() => clearLegacyStorage()).not.toThrow();
  });
});

describe('migrateLocalStorageTemplates', () => {
  it('moves the old key once and removes it', async () => {
    const store = fakeLocalStorage({ [LEGACY_TEMPLATE_KEY]: legacyList() });

    expect(await migrateLocalStorageTemplates()).toBe(1);
    expect(store.has(LEGACY_TEMPLATE_KEY)).toBe(false);
    expect(await listTemplates()).toHaveLength(1);

    expect(await migrateLocalStorageTemplates()).toBe(0);
  });

  it('does nothing when the old key is absent', async () => {
    fakeLocalStorage({});

    expect(await migrateLocalStorageTemplates()).toBe(0);
  });
});

describe('migrateLocalStorageDataFiles', () => {
  it('moves the old key once and removes only that key', async () => {
    const store = fakeLocalStorage({
      [LEGACY_DATA_FILE_KEY]: legacyDataList(),
      [LEGACY_TEMPLATE_KEY]: legacyList(),
    });

    expect(await migrateLocalStorageDataFiles()).toBe(1);
    expect(store.has(LEGACY_DATA_FILE_KEY)).toBe(false);
    expect(store.has(LEGACY_TEMPLATE_KEY)).toBe(true);
    expect(await listDataFiles()).toHaveLength(1);

    expect(await migrateLocalStorageDataFiles()).toBe(0);
  });

  it('does nothing when the old key is absent', async () => {
    fakeLocalStorage({});

    expect(await migrateLocalStorageDataFiles()).toBe(0);
  });

  it('leaves the old key in place when the move fails', async () => {
    const store = fakeLocalStorage({
      [LEGACY_DATA_FILE_KEY]: JSON.stringify([
        { id: 'x', name: 'Broken', columns: ['A'], rows: [{ A: 'one' }] },
      ]),
    });
    // A row that cannot be cloned makes the write fail.
    vi.stubGlobal(
      'Blob',
      class {
        constructor() {
          throw new DOMException('full', 'QuotaExceededError');
        }
      },
    );

    await expect(migrateLocalStorageDataFiles()).rejects.toMatchObject({ code: 'STORAGE_QUOTA' });
    expect(store.has(LEGACY_DATA_FILE_KEY)).toBe(true);
  });
});
