import { DOCX_EXTENSION, sanitizeFileNamePart } from '../merge/naming';
import type { StoredTemplate } from './db';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * Give a saved template back the name of the file it came from. A bad or empty
 * name falls back to the template name, so the export always has a .docx name.
 */
export function exportFileName(template: Pick<StoredTemplate, 'originalName' | 'name'>): string {
  const fromFile = clean(template.originalName.replace(/\.docx$/i, ''));
  if (fromFile) return `${fromFile}${DOCX_EXTENSION}`;

  return `${clean(template.name) || 'template'}${DOCX_EXTENSION}`;
}

/** Sanitise and drop the edges, so `../x` does not become `_x`. */
function clean(value: string): string {
  return sanitizeFileNamePart(value).replace(/^_+|_+$/g, '');
}

/** The saved bytes as a .docx file the browser can download. */
export function templateFile(template: StoredTemplate): { fileName: string; blob: Blob } {
  return {
    fileName: exportFileName(template),
    blob: new Blob([template.bytes], { type: DOCX_MIME }),
  };
}
