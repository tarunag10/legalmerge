import JSZip from 'jszip';

/** Fixed timestamp, so the same documents always make the same ZIP bytes. */
const FIXED_DATE = new Date(Date.UTC(1980, 0, 1));

export type ZipEntry = { fileName: string; bytes: Uint8Array };

/**
 * Build a ZIP from merged documents (and any extra files, such as the report).
 * Entries are sorted by name and every timestamp is fixed, so two runs with the
 * same input give byte-identical ZIP files. That lets CI compare hashes.
 */
export async function buildDocumentsZip(
  documents: ZipEntry[],
  extra: ZipEntry[] = [],
): Promise<Uint8Array> {
  const zip = new JSZip();
  const entries = [...documents, ...extra].sort((a, b) =>
    a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0,
  );
  for (const entry of entries) {
    zip.file(entry.fileName, entry.bytes, {
      date: FIXED_DATE,
      binary: true,
      createFolders: false,
    });
  }
  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    platform: 'DOS',
  });
}
