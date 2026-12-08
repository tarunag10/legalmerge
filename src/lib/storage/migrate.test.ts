import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDatabase, DB_NAME } from './db';
import { importLegacyTemplates, LEGACY_TEMPLATE_KEY, migrateLocalStorageTemplates } from './migrate';
import { listTemplates } from './repositories';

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

describe('migrateLocalStorageTemplates', () => {
  it('moves the old key once and removes it', async () => {
    const store = new Map<string, string>([[LEGACY_TEMPLATE_KEY, legacyList()]]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });

    expect(await migrateLocalStorageTemplates()).toBe(1);
    expect(store.has(LEGACY_TEMPLATE_KEY)).toBe(false);
    expect(await listTemplates()).toHaveLength(1);

    expect(await migrateLocalStorageTemplates()).toBe(0);
  });

  it('does nothing when the old key is absent', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });

    expect(await migrateLocalStorageTemplates()).toBe(0);
  });
});
