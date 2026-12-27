import JSZip from 'jszip';
import { decodeText, parseCsv } from '../data/csv';
import { inspectTemplate } from '../docx/validate';
import { AppError } from '../errors';
import { sanitizeFileNamePart } from '../merge/naming';
import { describeRule, validateDataRules, type DataRule } from '../rules/rules';
import {
  MAX_ZIP_BYTES,
  MAX_ZIP_ENTRIES,
  declaredEntrySize,
  hasUnsafeZipName,
  readZipEntry,
} from '../zip';

export const PACK_FORMAT_VERSION = 1;
export const PACK_MANIFEST_NAME = 'pack.json';
export const PACK_TEMPLATE_NAME = 'template.docx';
export const PACK_SAMPLE_NAME = 'sample.csv';
export const PACK_README_NAME = 'README.md';

export const PACK_MAX_ENTRIES = MAX_ZIP_ENTRIES;
export const PACK_MAX_TOTAL_BYTES = MAX_ZIP_BYTES;
export const PACK_MAX_MANIFEST_BYTES = 64 * 1024;
export const PACK_MAX_README_BYTES = 256 * 1024;
export const PACK_MAX_SAMPLE_BYTES = 5 * 1024 * 1024;
export const PACK_MAX_PLACEHOLDERS = 500;
export const PACK_MAX_NAME_LENGTH = 120;
export const PACK_MAX_VERSION_LENGTH = 40;
export const PACK_MAX_TESTS_LENGTH = 2000;
export const PACK_MAX_PLACEHOLDER_LENGTH = 200;

/** Fixed timestamp, so the same pack input always gives the same bytes. */
const FIXED_DATE = new Date(Date.UTC(1980, 0, 1));

const ALLOWED_ENTRIES = new Set<string>([
  PACK_MANIFEST_NAME,
  PACK_TEMPLATE_NAME,
  PACK_SAMPLE_NAME,
  PACK_README_NAME,
]);

const VERSION_PATTERN = /^\d{1,4}(\.\d{1,4}){0,2}(?:[-+][0-9A-Za-z][0-9A-Za-z.-]{0,30})?$/;

export type TemplatePackManifest = {
  packVersion: number;
  name: string;
  version: string;
  licence: string;
  author: string;
  placeholders: string[];
  testsRun: string;
  /** Optional data rule table. Absent when the pack declares no rules. */
  rules?: DataRule[];
};

export type TemplatePackSample = {
  columns: string[];
  rowCount: number;
};

export type TemplatePack = {
  manifest: TemplatePackManifest;
  template: Uint8Array;
  /** Placeholder names found in template.docx, in template order. */
  detectedPlaceholders: string[];
  sample: TemplatePackSample | null;
  readme: string | null;
};

export type PackManifestFields = Pick<
  TemplatePackManifest,
  'name' | 'version' | 'licence' | 'author' | 'testsRun'
>;

export type BuildTemplatePackInput = {
  template: Uint8Array;
  manifest: PackManifestFields;
  /** Optional data rule table saved in pack.json. */
  rules?: DataRule[];
  /** Optional sample data. It must parse as a CSV file. */
  sampleCsv?: string;
  /** Optional README text. A short one is written when it is missing. */
  readme?: string;
};

function invalidManifest(detail: string): AppError {
  return new AppError('PACK_INVALID', detail, 'Fix pack.json and make the pack again.');
}

function hasDisallowedControl(value: string, allowNewlines: boolean): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x7f) return true;
    if (code <= 0x1f) {
      if (allowNewlines && (code === 0x0a || code === 0x0d || code === 0x09)) continue;
      return true;
    }
  }
  return false;
}

function readManifestText(
  value: unknown,
  field: string,
  max: number,
  allowNewlines = false,
): string {
  if (typeof value !== 'string') {
    throw invalidManifest(`pack.json field "${field}" must be a string.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw invalidManifest(`pack.json field "${field}" is empty.`);
  }
  if (trimmed.length > max) {
    throw invalidManifest(`pack.json field "${field}" is longer than ${max} characters.`);
  }
  if (hasDisallowedControl(trimmed, allowNewlines)) {
    throw invalidManifest(`pack.json field "${field}" has control characters.`);
  }
  return trimmed;
}

/** Check every field of pack.json. Throws AppError('PACK_INVALID') on a bad value. */
export function validatePackManifest(raw: unknown): TemplatePackManifest {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw invalidManifest('pack.json must be a JSON object.');
  }
  const value = raw as Record<string, unknown>;
  if (value.packVersion !== PACK_FORMAT_VERSION) {
    throw invalidManifest('pack.json needs packVersion 1. This app reads version 1.');
  }

  const name = readManifestText(value.name, 'name', PACK_MAX_NAME_LENGTH);
  const version = readManifestText(value.version, 'version', PACK_MAX_VERSION_LENGTH);
  if (!VERSION_PATTERN.test(version)) {
    throw invalidManifest('pack.json field "version" must look like 1.0.0.');
  }
  const licence = readManifestText(value.licence, 'licence', PACK_MAX_NAME_LENGTH);
  const author = readManifestText(value.author, 'author', PACK_MAX_NAME_LENGTH);
  const testsRun = readManifestText(value.testsRun, 'testsRun', PACK_MAX_TESTS_LENGTH, true);

  if (!Array.isArray(value.placeholders)) {
    throw invalidManifest('pack.json needs a "placeholders" list.');
  }
  if (value.placeholders.length === 0) {
    throw invalidManifest('pack.json must list at least one placeholder.');
  }
  if (value.placeholders.length > PACK_MAX_PLACEHOLDERS) {
    throw invalidManifest(`pack.json lists more than ${PACK_MAX_PLACEHOLDERS} placeholders.`);
  }

  const placeholders: string[] = [];
  const seen = new Set<string>();
  for (const item of value.placeholders) {
    if (typeof item !== 'string') {
      throw invalidManifest('pack.json placeholder names must be strings.');
    }
    const trimmed = item.trim();
    if (!trimmed) {
      throw invalidManifest('pack.json has an empty placeholder name.');
    }
    if (trimmed.length > PACK_MAX_PLACEHOLDER_LENGTH) {
      throw invalidManifest(
        `pack.json has a placeholder name longer than ${PACK_MAX_PLACEHOLDER_LENGTH} characters.`,
      );
    }
    if (hasDisallowedControl(trimmed, false) || /[{}]/.test(trimmed)) {
      throw invalidManifest('pack.json has a placeholder name with braces or control characters.');
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      throw invalidManifest(`pack.json lists the placeholder "${trimmed}" more than once.`);
    }
    seen.add(key);
    placeholders.push(trimmed);
  }

  let rules: DataRule[] | undefined;
  if (value.rules !== undefined) {
    let parsedRules: DataRule[];
    try {
      parsedRules = validateDataRules(value.rules);
    } catch (error) {
      const detail = error instanceof AppError ? error.message : 'The rules are not valid.';
      throw invalidManifest(`pack.json rules cannot be used. ${detail}`);
    }
    if (parsedRules.length > 0) rules = parsedRules;
  }

  return {
    packVersion: PACK_FORMAT_VERSION,
    name,
    version,
    licence,
    author,
    placeholders,
    testsRun,
    ...(rules ? { rules } : {}),
  };
}

function placeholderNamesEqual(left: string[], right: string[]): boolean {
  const a = new Set(left.map((name) => name.trim().toLowerCase()));
  const b = new Set(right.map((name) => name.trim().toLowerCase()));
  if (a.size !== b.size) return false;
  for (const name of a) {
    if (!b.has(name)) return false;
  }
  return true;
}

function listNames(names: string[]): string {
  const shown = names.slice(0, 12).join(', ');
  return names.length > 12 ? `${shown}, and ${names.length - 12} more` : shown;
}

function defaultReadme(manifest: TemplatePackManifest): string {
  const placeholders = manifest.placeholders.map((name) => `- {{${name}}}`).join('\n');
  const lines = [
    `# ${manifest.name}`,
    '',
    'Template pack for LegalMerge.',
    '',
    `- Version: ${manifest.version}`,
    `- Licence: ${manifest.licence}`,
    `- Author: ${manifest.author}`,
    '',
    '## Placeholders',
    '',
    placeholders,
    '',
  ];
  if (manifest.rules && manifest.rules.length > 0) {
    lines.push(
      '## Data rules',
      '',
      ...manifest.rules.map((rule) => `- ${describeRule(rule)} (${rule.level})`),
      '',
    );
  }
  lines.push('## Tests run', '', manifest.testsRun, '');
  return lines.join('\n');
}

/** A safe download name for a pack, for example `engagement-letter-pack.zip`. */
export function packFileName(name: string): string {
  const clean = sanitizeFileNamePart(name).replace(/^_+|_+$/g, '');
  return `${clean || 'template'}-pack.zip`;
}

function checkZipEntrySize(name: string, length: number, max: number, label: string): void {
  if (length > max) {
    throw new AppError(
      'PACK_INVALID',
      `${label} in the pack is too large. Keep it under ${Math.round(max / 1024)} KB.`,
      `Use a smaller ${name}.`,
    );
  }
}

/**
 * Read and check a template pack ZIP. The ZIP must hold `template.docx` and
 * `pack.json`, and may hold `sample.csv` and `README.md`. Any other entry, an
 * unsafe path, a larger ZIP, a bad manifest or a placeholder list that does
 * not match the template is rejected. Throws AppError with a plain message.
 */
export async function readTemplatePack(zipBytes: Uint8Array): Promise<TemplatePack> {
  if (!zipBytes || zipBytes.length === 0) {
    throw new AppError(
      'PACK_INVALID',
      'That pack file is empty.',
      'Choose a template pack .zip file.',
    );
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBytes);
  } catch {
    throw new AppError(
      'PACK_INVALID',
      'That file is not a ZIP template pack.',
      'Choose a .zip file made with Export pack.',
    );
  }

  const names = Object.keys(zip.files);
  if (names.length > PACK_MAX_ENTRIES) {
    throw new AppError(
      'PACK_TOO_LARGE',
      `The pack has more than ${PACK_MAX_ENTRIES.toLocaleString('en-US')} entries.`,
      'Make the pack again with Export pack.',
    );
  }

  const entries = new Map<string, Uint8Array>();
  let total = 0;
  let declaredTotal = 0;

  for (const name of names) {
    const entry = zip.files[name];
    if (!entry || entry.dir) continue;

    if (hasUnsafeZipName(name, entry)) {
      throw new AppError(
        'PACK_INVALID',
        `The pack has an unsafe entry name: "${name}".`,
        'Make the pack again with Export pack.',
      );
    }
    if (!ALLOWED_ENTRIES.has(name)) {
      throw new AppError(
        'PACK_INVALID',
        `The pack has an unexpected file: "${name}".`,
        'A pack holds only template.docx, pack.json, optional sample.csv and README.md.',
      );
    }

    const declared = declaredEntrySize(entry);
    if (declared !== null) {
      declaredTotal += declared;
      if (declaredTotal > PACK_MAX_TOTAL_BYTES) {
        throw new AppError(
          'PACK_TOO_LARGE',
          'The pack is too large to open. Keep it under 200 MB.',
          'Use a smaller template.',
        );
      }
    }

    let data: Uint8Array | null;
    try {
      data = await readZipEntry(entry, PACK_MAX_TOTAL_BYTES - total);
    } catch {
      throw new AppError(
        'PACK_INVALID',
        'That file is not a ZIP template pack.',
        'Choose a .zip file made with Export pack.',
      );
    }
    if (data === null) {
      throw new AppError(
        'PACK_TOO_LARGE',
        'The pack is too large to open. Keep it under 200 MB.',
        'Use a smaller template.',
      );
    }
    total += data.length;
    entries.set(name, data);
  }

  const manifestBytes = entries.get(PACK_MANIFEST_NAME);
  if (!manifestBytes) {
    throw new AppError(
      'PACK_INVALID',
      'The pack has no pack.json.',
      'A pack needs template.docx and pack.json.',
    );
  }
  const templateBytes = entries.get(PACK_TEMPLATE_NAME);
  if (!templateBytes) {
    throw new AppError(
      'PACK_INVALID',
      'The pack has no template.docx.',
      'A pack needs template.docx and pack.json.',
    );
  }

  checkZipEntrySize(PACK_MANIFEST_NAME, manifestBytes.length, PACK_MAX_MANIFEST_BYTES, 'pack.json');

  let parsedManifest: unknown;
  try {
    parsedManifest = JSON.parse(decodeText(manifestBytes)) as unknown;
  } catch {
    throw invalidManifest('pack.json is not valid JSON.');
  }
  const manifest = validatePackManifest(parsedManifest);

  let detectedPlaceholders: string[];
  try {
    detectedPlaceholders = (await inspectTemplate(templateBytes)).placeholders;
  } catch (error) {
    if (error instanceof AppError) {
      throw new AppError(
        'PACK_INVALID',
        `The template.docx in the pack cannot be used. ${error.message}`,
        error.hint,
      );
    }
    throw new AppError(
      'PACK_INVALID',
      'The template.docx in the pack cannot be used.',
      'Use a .docx file saved from Word.',
    );
  }

  if (!placeholderNamesEqual(manifest.placeholders, detectedPlaceholders)) {
    throw invalidManifest(
      `The pack.json placeholders do not match template.docx. pack.json lists: ${listNames(
        manifest.placeholders,
      )}. The template has: ${listNames(detectedPlaceholders)}.`,
    );
  }

  let sample: TemplatePackSample | null = null;
  const sampleBytes = entries.get(PACK_SAMPLE_NAME);
  if (sampleBytes) {
    checkZipEntrySize(PACK_SAMPLE_NAME, sampleBytes.length, PACK_MAX_SAMPLE_BYTES, 'sample.csv');
    try {
      const dataset = parseCsv(decodeText(sampleBytes));
      sample = { columns: dataset.columns, rowCount: dataset.rows.length };
    } catch (error) {
      const detail = error instanceof AppError ? error.message : 'It cannot be read.';
      throw new AppError(
        'PACK_INVALID',
        `The sample.csv in the pack cannot be used. ${detail}`,
        'Fix sample.csv and make the pack again.',
      );
    }
  }

  let readme: string | null = null;
  const readmeBytes = entries.get(PACK_README_NAME);
  if (readmeBytes) {
    checkZipEntrySize(PACK_README_NAME, readmeBytes.length, PACK_MAX_README_BYTES, 'README.md');
    readme = decodeText(readmeBytes);
  }

  return {
    manifest,
    template: templateBytes,
    detectedPlaceholders,
    sample,
    readme,
  };
}

/**
 * Build a template pack ZIP from one .docx and its manifest fields. The
 * placeholder list comes from the template itself, so pack.json always matches
 * the file. The same input always gives the same bytes.
 */
export async function buildTemplatePack(input: BuildTemplatePackInput): Promise<Uint8Array> {
  const detection = await inspectTemplate(input.template);
  const manifest = validatePackManifest({
    packVersion: PACK_FORMAT_VERSION,
    ...input.manifest,
    placeholders: detection.placeholders,
    ...(input.rules && input.rules.length > 0 ? { rules: input.rules } : {}),
  });

  const zip = new JSZip();
  zip.file(PACK_TEMPLATE_NAME, new Uint8Array(input.template), {
    date: FIXED_DATE,
    binary: true,
    createFolders: false,
  });
  zip.file(PACK_MANIFEST_NAME, `${JSON.stringify(manifest, null, 2)}\n`, {
    date: FIXED_DATE,
    createFolders: false,
  });

  const readme =
    input.readme !== undefined && input.readme.trim() ? input.readme : defaultReadme(manifest);
  const readmeBytes = new TextEncoder().encode(readme);
  if (readmeBytes.length > PACK_MAX_README_BYTES) {
    throw new AppError(
      'PACK_INVALID',
      'README.md is too large for a pack. Keep it under 256 KB.',
      'Use a shorter README.md.',
    );
  }
  zip.file(PACK_README_NAME, readme, { date: FIXED_DATE, createFolders: false });

  if (input.sampleCsv !== undefined) {
    const sampleBytes = new TextEncoder().encode(input.sampleCsv);
    checkZipEntrySize(PACK_SAMPLE_NAME, sampleBytes.length, PACK_MAX_SAMPLE_BYTES, 'sample.csv');
    try {
      parseCsv(input.sampleCsv);
    } catch (error) {
      const detail = error instanceof AppError ? error.message : 'It cannot be read.';
      throw new AppError(
        'PACK_INVALID',
        `The sample.csv cannot be used. ${detail}`,
        'Fix sample.csv or leave it out.',
      );
    }
    zip.file(PACK_SAMPLE_NAME, input.sampleCsv, { date: FIXED_DATE, createFolders: false });
  }

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    platform: 'DOS',
  });
}
