import type { TemplateBlockSummary } from './blocks';
import { inspectPartTemplate } from './expand';
import { collectMergeFieldNames, normalizeMergeFields } from './fields';
import { openDocx, readPart, type DocxPackage } from './package';
import { decodeXmlText } from './text';

export type TemplateHealthCode =
  | 'tracked-changes'
  | 'comments'
  | 'content-controls'
  | 'merge-fields'
  | 'protected'
  | 'macros'
  | 'embedded';

export type TemplateInspection = {
  /** Word parts that can hold placeholders: body, headers, footers, notes. */
  parts: string[];
  /** Data names across all parts, first spelling wins: placeholders and block fields. */
  placeholders: string[];
  /** Conditional branches and repeat blocks, in template order, without duplicates. */
  blocks: TemplateBlockSummary[];
  /** Word MERGEFIELD field names, in template order, without duplicates. */
  mergeFields: string[];
  /** Word features that the merge copies unchanged or only partly handles. */
  health: TemplateHealthCode[];
  package: DocxPackage;
};

function readNamedPart(pkg: DocxPackage, wantedLower: string): string {
  const name = pkg.names.find((item) => item.toLowerCase() === wantedLower);
  return name ? readPart(pkg, name) : '';
}

/** True when a part has a MERGEFIELD field code, simple or complex. */
function hasMergeField(xml: string): boolean {
  const simple = /<w:fldSimple\b[^>]*\bw:instr=(?:"([^"]*)"|'([^']*)')[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = simple.exec(xml)) !== null) {
    if (/\bMERGEFIELD\b/i.test(decodeXmlText(match[1] ?? match[2] ?? ''))) return true;
  }

  let codes = '';
  const instr = /<w:instrText\b[^>]*>([\s\S]*?)<\/w:instrText>/gi;
  while ((match = instr.exec(xml)) !== null) {
    codes += decodeXmlText(match[1] ?? '');
  }
  return /\bMERGEFIELD\b/i.test(codes);
}

function inspectHealth(pkg: DocxPackage, partXml: Map<string, string>): TemplateHealthCode[] {
  const health: TemplateHealthCode[] = [];
  const xmlParts = pkg.parts.map((part) => partXml.get(part) ?? '');

  if (xmlParts.some((xml) => /<w:(?:ins|del|moveFrom|moveTo)\b/i.test(xml))) {
    health.push('tracked-changes');
  }

  if (/<w:comment\b/i.test(readNamedPart(pkg, 'word/comments.xml'))) {
    health.push('comments');
  }

  if (xmlParts.some((xml) => /<w:sdt\b/i.test(xml))) {
    health.push('content-controls');
  }

  if (xmlParts.some((xml) => hasMergeField(normalizeMergeFields(xml)))) {
    health.push('merge-fields');
  }

  if (
    /<w:(?:documentProtection|writeProtection)\b/i.test(readNamedPart(pkg, 'word/settings.xml'))
  ) {
    health.push('protected');
  }

  const lowerNames = pkg.names.map((name) => name.toLowerCase());
  const contentTypes = readNamedPart(pkg, '[content_types].xml').toLowerCase();
  if (
    lowerNames.some((name) => name.endsWith('vbaproject.bin') || name === 'word/vbadata.xml') ||
    contentTypes.includes('macroenabled')
  ) {
    health.push('macros');
  }

  if (
    lowerNames.some(
      (name) =>
        /^word\/(embeddings|activex|charts|diagrams)\//.test(name) || /^word\/afchunk/i.test(name),
    ) ||
    xmlParts.some((xml) => /<w:(?:object|altChunk)\b/i.test(xml))
  ) {
    health.push('embedded');
  }

  return health;
}

export async function inspectTemplate(bytes: Uint8Array): Promise<TemplateInspection> {
  const pkg = await openDocx(bytes);
  const placeholders: string[] = [];
  const seen = new Set<string>();
  const blocks: TemplateBlockSummary[] = [];
  const seenBlocks = new Set<string>();
  const mergeFields: string[] = [];
  const seenFields = new Set<string>();
  const partXml = new Map<string, string>();

  for (const part of pkg.parts) {
    const xml = readPart(pkg, part);
    partXml.set(part, xml);
    for (const name of collectMergeFieldNames(xml)) {
      const key = name.toLowerCase();
      if (!seenFields.has(key)) {
        seenFields.add(key);
        mergeFields.push(name);
      }
    }
    const info = inspectPartTemplate(xml);
    for (const name of info.placeholders) {
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        placeholders.push(name);
      }
    }
    for (const block of info.blocks) {
      const key = `${block.kind}:${block.field.toLowerCase()}`;
      if (seenBlocks.has(key)) continue;
      seenBlocks.add(key);
      blocks.push(block);
    }
  }

  const health = inspectHealth(pkg, partXml);

  return { parts: pkg.parts, placeholders, blocks, mergeFields, health, package: pkg };
}

/** Placeholder names only. Throws AppError when the file is not a usable .docx. */
export async function detectPlaceholders(bytes: Uint8Array): Promise<string[]> {
  const inspection = await inspectTemplate(bytes);
  return inspection.placeholders;
}
