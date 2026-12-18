import type { TemplateBlockSummary } from './blocks';
import { inspectPartTemplate } from './expand';
import { openDocx, readPart, type DocxPackage } from './package';

export type TemplateInspection = {
  /** Word parts that can hold placeholders: body, headers, footers, notes. */
  parts: string[];
  /** Data names across all parts, first spelling wins: placeholders and block fields. */
  placeholders: string[];
  /** Conditional branches and repeat blocks, in template order, without duplicates. */
  blocks: TemplateBlockSummary[];
  package: DocxPackage;
};

export async function inspectTemplate(bytes: Uint8Array): Promise<TemplateInspection> {
  const pkg = await openDocx(bytes);
  const placeholders: string[] = [];
  const seen = new Set<string>();
  const blocks: TemplateBlockSummary[] = [];
  const seenBlocks = new Set<string>();

  for (const part of pkg.parts) {
    const xml = readPart(pkg, part);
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

  return { parts: pkg.parts, placeholders, blocks, package: pkg };
}

/** Placeholder names only. Throws AppError when the file is not a usable .docx. */
export async function detectPlaceholders(bytes: Uint8Array): Promise<string[]> {
  const inspection = await inspectTemplate(bytes);
  return inspection.placeholders;
}
