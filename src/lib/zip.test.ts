import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { declareZipSize, renameZipEntry } from './__fixtures__/zipBytes';
import { declaredEntrySize, hasUnsafeZipName, isUnsafeZipPath, readZipEntry } from './zip';

async function makeZip(files: Record<string, string>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [name, text] of Object.entries(files)) zip.file(name, text);
  return zip.generateAsync({ type: 'uint8array' });
}

describe('isUnsafeZipPath', () => {
  it('accepts a normal part name', () => {
    expect(isUnsafeZipPath('word/document.xml')).toBe(false);
  });

  it('rejects empty, absolute, backslash, control and parent names', () => {
    for (const name of ['', '.', '..', '/a', '\\a', 'a\\b', 'a/../b', 'a\u0007b', 'a\u007fb']) {
      expect(isUnsafeZipPath(name), name).toBe(true);
    }
  });
});

describe('hasUnsafeZipName', () => {
  it('uses the renamed original name from JSZip', async () => {
    const bytes = renameZipEntry(
      await makeZip({ 'aa/evil.xml': 'x' }),
      'aa/evil.xml',
      '../evil.xml',
    );
    const zip = await JSZip.loadAsync(bytes);
    const entry = zip.files['evil.xml']!;
    expect(entry.name).toBe('evil.xml');
    expect(entry.unsafeOriginalName).toBe('../evil.xml');
    expect(hasUnsafeZipName(entry.name, entry)).toBe(true);
  });

  it('accepts a name with no rename and no unsafe parts', () => {
    expect(hasUnsafeZipName('word/document.xml', undefined)).toBe(false);
    expect(hasUnsafeZipName('word/document.xml', { unsafeOriginalName: 'word/document.xml' })).toBe(
      false,
    );
  });
});

describe('declaredEntrySize', () => {
  it('reads the size from the header and keeps a forged size', async () => {
    const bytes = declareZipSize(await makeZip({ 'a.txt': 'hello' }), 999_999_999);
    const zip = await JSZip.loadAsync(bytes);
    expect(declaredEntrySize(zip.files['a.txt'])).toBe(999_999_999);
  });

  it('returns null for a value that is not a size', () => {
    expect(declaredEntrySize(null)).toBeNull();
    expect(declaredEntrySize({ _data: { uncompressedSize: 'x' } })).toBeNull();
    expect(declaredEntrySize({ _data: { uncompressedSize: -1 } })).toBeNull();
  });
});

describe('readZipEntry', () => {
  it('returns the bytes when they fit the budget', async () => {
    const zip = await JSZip.loadAsync(await makeZip({ 'a.txt': 'hello' }));
    const bytes = await readZipEntry(zip.files['a.txt'], 5);
    expect(new TextDecoder().decode(bytes ?? new Uint8Array())).toBe('hello');
  });

  it('stops when the output passes the budget', async () => {
    const zip = await JSZip.loadAsync(await makeZip({ 'a.txt': 'hello' }));
    expect(await readZipEntry(zip.files['a.txt'], 4)).toBeNull();
    expect(await readZipEntry(zip.files['a.txt'], 0)).toBeNull();
    expect(await readZipEntry(zip.files['a.txt'], -1)).toBeNull();
  });

  it('stops a large entry early, before reading all of it', async () => {
    const big = new Uint8Array(4 * 1024 * 1024);
    for (let index = 0; index < big.length; index += 1) big[index] = (index * 7) % 251;
    const zip = new JSZip();
    zip.file('big.bin', big);
    const loaded = await JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }));
    expect(await readZipEntry(loaded.files['big.bin'], 1024)).toBeNull();
    expect((await readZipEntry(loaded.files['big.bin'], big.length))?.length).toBe(big.length);
  });
});
