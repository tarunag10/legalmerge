import { openDocx, readPart, type DocxPackage } from './package';
import { collectPlaceholders } from './placeholders';

export type TemplateInspection = {
  /** Word parts that can hold placeholders: body, headers, footers, notes. */
  parts: string[];
  /** Placeholder names across all parts, first spelling wins. */
  placeholders: string[];
  package: DocxPackage;
};

export async function inspectTemplate(bytes: Uint8Array): Promise<TemplateInspection> {
  const pkg = await openDocx(bytes);
  const placeholders: string[] = [];
  const seen = new Set<string>();

  for (const part of pkg.parts) {
    const xml = readPart(pkg, part);
    for (const name of collectPlaceholders(xml)) {
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        placeholders.push(name);
      }
    }
  }

  return { parts: pkg.parts, placeholders, package: pkg };
}

/** Placeholder names only. Throws AppError when the file is not a usable .docx. */
export async function detectPlaceholders(bytes: Uint8Array): Promise<string[]> {
  const inspection = await inspectTemplate(bytes);
  return inspection.placeholders;
}
