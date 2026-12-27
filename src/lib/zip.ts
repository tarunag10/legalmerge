/** Shared limits and path checks for every ZIP the app reads. */
export const MAX_ZIP_ENTRIES = 20_000;
export const MAX_ZIP_BYTES = 200 * 1024 * 1024;

export type ZipLimits = {
  /** Largest number of file entries the archive may hold. */
  maxEntries: number;
  /** Largest total uncompressed size, in bytes, that may be read. */
  maxBytes: number;
};

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxEntries: MAX_ZIP_ENTRIES,
  maxBytes: MAX_ZIP_BYTES,
};

export function hasControlCharacters(name: string): boolean {
  for (let index = 0; index < name.length; index += 1) {
    const code = name.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * True for a ZIP entry name that can escape the target folder or confuse a
 * file system: empty, absolute, backslash, control characters or `..` parts.
 */
export function isUnsafeZipPath(name: string): boolean {
  if (!name || name === '.' || name === '..') return true;
  if (name.startsWith('/') || name.startsWith('\\')) return true;
  if (name.includes('\\') || hasControlCharacters(name)) return true;
  return name.split('/').some((part) => part === '..');
}

/**
 * True when the archive entry name is unsafe, or when JSZip had to rename the
 * entry on load. JSZip turns `../evil.xml` into `evil.xml` and keeps the
 * original in `unsafeOriginalName`, so checking the loaded key alone misses a
 * traversal name. A renamed entry could also shadow another part of the file.
 */
export function hasUnsafeZipName(
  name: string,
  entry?: { unsafeOriginalName?: string } | null,
): boolean {
  if (isUnsafeZipPath(name)) return true;
  const original = entry?.unsafeOriginalName;
  return typeof original === 'string' && isUnsafeZipPath(original);
}

/**
 * The size JSZip read from the archive header for an entry, or null when it is
 * absent or not a number. It is only a hint: a hostile file can declare a small
 * size and hide a large one, so the bytes read are also counted.
 */
export function declaredEntrySize(entry: unknown): number | null {
  const data = (entry as { _data?: { uncompressedSize?: unknown } } | null)?._data;
  const size = data?.uncompressedSize;
  return typeof size === 'number' && Number.isFinite(size) && size >= 0 ? size : null;
}

/** The part of JSZip's stream helper this module uses. */
type ZipStream = {
  on(event: 'data', cb: (chunk: Uint8Array) => void): ZipStream;
  on(event: 'error', cb: (error: Error) => void): ZipStream;
  on(event: 'end', cb: () => void): ZipStream;
  pause(): ZipStream;
  resume(): ZipStream;
};

/**
 * The decompressed bytes of one entry. Returns null and stops inflating as
 * soon as the output passes `limit`, so a forged header cannot make the app
 * allocate more than the budget. The stream is paused before the promise
 * settles, so no more chunks are produced after a refusal.
 */
export async function readZipEntry(entry: unknown, limit: number): Promise<Uint8Array | null> {
  if (limit < 0) return null;
  const stream = (entry as { internalStream(type: 'uint8array'): ZipStream }).internalStream(
    'uint8array',
  );
  return new Promise<Uint8Array | null>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let settled = false;

    stream
      .on('data', (chunk: Uint8Array) => {
        if (settled) return;
        total += chunk.length;
        if (total > limit) {
          settled = true;
          stream.pause();
          resolve(null);
          return;
        }
        chunks.push(chunk);
      })
      .on('error', (error: Error) => {
        if (settled) return;
        settled = true;
        reject(error);
      })
      .on('end', () => {
        if (settled) return;
        settled = true;
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
        resolve(bytes);
      })
      .resume();
  });
}
