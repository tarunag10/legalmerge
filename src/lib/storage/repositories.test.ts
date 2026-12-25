import 'fake-indexeddb/auto';
import { deleteDB, openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { closeDatabase, DB_NAME, type StoredDataFile, type StoredTemplate } from './db';
import {
  clearAllSaved,
  clearDataFiles,
  clearTemplates,
  createDataFile,
  deleteDataFile,
  deleteTemplate,
  getDataFile,
  getTemplate,
  listDataFiles,
  listTemplates,
  putDataFile,
  putTemplate,
  readDataFile,
  toStorageError,
} from './repositories';

function template(
  id: string,
  createdAt: number,
  bytes = new Uint8Array([1, 2, 3, 4]),
): StoredTemplate {
  return {
    id,
    name: `Template ${id}`,
    originalName: `${id}.docx`,
    placeholderNames: ['ClientName'],
    createdAt,
    size: bytes.length,
    bytes: new Blob([new Uint8Array(bytes)]),
  };
}

function dataFile(id: string, createdAt: number, rowCount = 2): StoredDataFile {
  const rows = Array.from({ length: rowCount }, (_, index) => ({
    ClientName: `Client ${index}`,
    CaseNumber: `C-${index}`,
  }));
  return createDataFile({
    id,
    name: `Data ${id}`,
    columns: ['ClientName', 'CaseNumber'],
    rows,
    createdAt,
  });
}

async function reset(): Promise<void> {
  await closeDatabase();
  await deleteDB(DB_NAME);
}

beforeEach(reset);
afterEach(closeDatabase);

describe('template storage', () => {
  it('saves a template and lists the newest first', async () => {
    await putTemplate(template('a', 100));
    await putTemplate(template('c', 300));
    await putTemplate(template('b', 200));

    const saved = await listTemplates();

    expect(saved.map((item) => item.id)).toEqual(['c', 'b', 'a']);
    expect(saved[0]).toMatchObject({ name: 'Template c', originalName: 'c.docx', size: 4 });
  });

  it('replaces a template with the same id', async () => {
    await putTemplate(template('a', 100));
    await putTemplate({ ...template('a', 100), name: 'Renamed' });

    const saved = await listTemplates();

    expect(saved).toHaveLength(1);
    expect(saved[0]?.name).toBe('Renamed');
  });

  it('reads one template, deletes one and clears all', async () => {
    await putTemplate(template('a', 100));
    await putTemplate(template('b', 200));

    expect((await getTemplate('a'))?.name).toBe('Template a');
    expect(await getTemplate('missing')).toBeUndefined();

    await deleteTemplate('a');
    expect((await listTemplates()).map((item) => item.id)).toEqual(['b']);

    await clearTemplates();
    expect(await listTemplates()).toEqual([]);
  });

  it('keeps the whole file, not a shortened copy', async () => {
    const large = new Uint8Array(3 * 1024 * 1024);
    for (let i = 0; i < large.length; i += 1) large[i] = i % 251;

    await putTemplate(template('big', 500, large));
    const saved = await getTemplate('big');
    const bytes = new Uint8Array(await saved!.bytes.arrayBuffer());

    expect(bytes.length).toBe(large.length);
    expect(saved?.size).toBe(large.length);
    expect(bytes[0]).toBe(0);
    expect(bytes[large.length - 1]).toBe(large[large.length - 1]);
  });
});

describe('data file storage', () => {
  it('saves a data file and lists the newest first', async () => {
    await putDataFile(dataFile('a', 100, 2));
    await putDataFile(dataFile('c', 300, 5));
    await putDataFile(dataFile('b', 200, 3));

    const saved = await listDataFiles();

    expect(saved.map((file) => file.id)).toEqual(['c', 'b', 'a']);
    expect(saved[0]).toMatchObject({
      name: 'Data c',
      rowCount: 5,
      columns: ['ClientName', 'CaseNumber'],
    });
  });

  it('reads the rows back in order', async () => {
    await putDataFile(dataFile('a', 100, 3));

    const rows = await readDataFile('a');

    expect(rows).toHaveLength(3);
    expect(rows?.[0]).toEqual({ ClientName: 'Client 0', CaseNumber: 'C-0' });
    expect(rows?.[2]).toEqual({ ClientName: 'Client 2', CaseNumber: 'C-2' });
    expect(await readDataFile('missing')).toBeUndefined();
  });

  it('deletes one file and clears all', async () => {
    await putDataFile(dataFile('a', 100));
    await putDataFile(dataFile('b', 200));

    expect((await getDataFile('a'))?.rowCount).toBe(2);

    await deleteDataFile('a');
    expect((await listDataFiles()).map((file) => file.id)).toEqual(['b']);

    await clearDataFiles();
    expect(await listDataFiles()).toEqual([]);
  });

  it('keeps a big set, well past the old localStorage limit', async () => {
    const rows = Array.from({ length: 20_000 }, (_, index) => ({
      ClientName: `Client ${index}`,
      CaseNumber: `C-${index}`,
      Note: 'A longer note so the JSON is more than a few megabytes in total.',
    }));
    const big = createDataFile({
      id: 'big',
      name: 'Big set',
      columns: ['ClientName', 'CaseNumber', 'Note'],
      rows,
      createdAt: 900,
    });

    await putDataFile(big);
    const saved = await readDataFile('big');

    expect(big.rowCount).toBe(20_000);
    expect(saved).toHaveLength(20_000);
    expect(saved?.[19_999]).toMatchObject({ ClientName: 'Client 19999', CaseNumber: 'C-19999' });
  });

  it('reports a failed save instead of losing it without a word', async () => {
    const broken = { ...dataFile('a', 100), rows: () => undefined } as unknown as StoredDataFile;

    let error: unknown;
    try {
      await putDataFile(broken);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('STORAGE_FAILED');
  });
});

describe('clearAllSaved', () => {
  it('removes every template and every data file', async () => {
    await putTemplate(template('a', 100));
    await putTemplate(template('b', 200));
    await putDataFile(dataFile('c', 300));

    await clearAllSaved();

    expect(await listTemplates()).toEqual([]);
    expect(await listDataFiles()).toEqual([]);
    expect(await getTemplate('a')).toBeUndefined();
    expect(await getDataFile('c')).toBeUndefined();
  });
});

describe('database upgrade', () => {
  it('keeps templates saved by version 1 and adds the data-file store', async () => {
    const old = await openDB(DB_NAME, 1, {
      upgrade(db) {
        const store = db.createObjectStore('templates', { keyPath: 'id' });
        store.createIndex('by_createdAt', 'createdAt');
      },
    });
    await old.put('templates', template('old', 100));
    await old.close();

    expect((await listTemplates()).map((item) => item.id)).toEqual(['old']);

    await putDataFile(dataFile('a', 200));

    expect((await listDataFiles()).map((file) => file.id)).toEqual(['a']);
    expect((await listTemplates()).map((item) => item.id)).toEqual(['old']);
  });
});

describe('toStorageError', () => {
  it('reports a full profile as a quota problem', () => {
    const error = toStorageError(new DOMException('full', 'QuotaExceededError'));

    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe('STORAGE_QUOTA');
    expect(error.hint).toMatch(/Delete saved templates or data files/);
  });

  it('reports a blocked profile', () => {
    expect(toStorageError(new DOMException('blocked', 'SecurityError')).code).toBe(
      'STORAGE_BLOCKED',
    );
  });

  it('keeps an AppError as it is', () => {
    const original = new AppError('STORAGE_QUOTA', 'full');
    expect(toStorageError(original)).toBe(original);
  });

  it('reports an unknown failure as a read problem', () => {
    expect(toStorageError(new Error('boom')).code).toBe('STORAGE_FAILED');
  });
});
