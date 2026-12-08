import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { closeDatabase, DB_NAME, type StoredTemplate } from './db';
import {
  clearTemplates,
  deleteTemplate,
  getTemplate,
  listTemplates,
  putTemplate,
  toStorageError,
} from './repositories';

function template(id: string, createdAt: number, bytes = new Uint8Array([1, 2, 3, 4])): StoredTemplate {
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

describe('toStorageError', () => {
  it('reports a full profile as a quota problem', () => {
    const error = toStorageError(new DOMException('full', 'QuotaExceededError'));

    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe('STORAGE_QUOTA');
    expect(error.hint).toMatch(/Delete templates/);
  });

  it('reports a blocked profile', () => {
    expect(toStorageError(new DOMException('blocked', 'SecurityError')).code).toBe('STORAGE_BLOCKED');
  });

  it('keeps an AppError as it is', () => {
    const original = new AppError('STORAGE_QUOTA', 'full');
    expect(toStorageError(original)).toBe(original);
  });

  it('reports an unknown failure as a read problem', () => {
    expect(toStorageError(new Error('boom')).code).toBe('STORAGE_FAILED');
  });
});
