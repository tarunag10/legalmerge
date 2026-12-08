import JSZip from 'jszip';
import { AppError } from '../errors';

/** Parts that can hold placeholders. Text boxes live inside document.xml. */
const MERGEABLE_PART = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i;

const MAX_ENTRIES = 20_000;
const MAX_TOTAL_BYTES = 200 * 1024 * 1024;

/** Fixed timestamp, so the same input always produces the same bytes. */
const FIXED_DATE = new Date(Date.UTC(1980, 0, 1));

export type DocxPackage = {
  names: string[];
  entries: Map<string, Uint8Array>;
  /** Mergeable parts, body first. */
  parts: string[];
};

function partRank(name: string): number {
  return /^word\/document\.xml$/i.test(name) ? 0 : 1;
}

export async function openDocx(bytes: Uint8Array): Promise<DocxPackage> {
  if (!bytes || bytes.length === 0) {
    throw new AppError(
      'DOCX_INVALID',
      'That file is empty.',
      'Choose a .docx file saved from Word.',
    );
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new AppError(
      'DOCX_INVALID',
      'That file is not a Word .docx package.',
      'Open it in Word and use File > Save As > .docx.',
    );
  }

  const names: string[] = [];
  const entries = new Map<string, Uint8Array>();
  let total = 0;

  for (const name of Object.keys(zip.files)) {
    const entry = zip.files[name];
    if (!entry || entry.dir) continue;

    const data = await entry.async('uint8array');
    total += data.length;
    names.push(name);
    entries.set(name, data);

    if (names.length > MAX_ENTRIES || total > MAX_TOTAL_BYTES) {
      throw new AppError(
        'DOCX_TOO_LARGE',
        'That file is too large to process in the browser.',
        'Use a smaller template.',
      );
    }
  }

  if (!entries.has('word/document.xml')) {
    throw new AppError(
      'DOCX_INVALID',
      'That file has no Word document body.',
      'Choose a real .docx file, not a renamed .doc or PDF.',
    );
  }

  const parts = names
    .filter((name) => MERGEABLE_PART.test(name))
    .sort((a, b) => partRank(a) - partRank(b) || a.localeCompare(b));

  return { names, entries, parts };
}

export function readPart(pkg: DocxPackage, name: string): string {
  const bytes = pkg.entries.get(name);
  if (!bytes) return '';
  return new TextDecoder().decode(bytes);
}

/**
 * Build a new .docx from the loaded package, with the given parts replaced.
 * Every other entry is copied unchanged, so images and styles survive.
 */
export async function buildDocx(
  pkg: DocxPackage,
  replacedParts: Map<string, string>,
): Promise<Uint8Array> {
  const zip = new JSZip();
  const names = [...pkg.names].sort((a, b) => a.localeCompare(b));

  for (const name of names) {
    const patched = replacedParts.get(name);
    if (patched !== undefined) {
      zip.file(name, patched, { date: FIXED_DATE, createFolders: false });
      continue;
    }
    const data = pkg.entries.get(name);
    if (data) zip.file(name, data, { date: FIXED_DATE, createFolders: false, binary: true });
  }

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    platform: 'DOS',
  });
}
