import JSZip from 'jszip';
import { decodeXmlText, escapeXmlText } from '../text';

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const NAMESPACES = [
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
].join(' ');

/** Build a document part with the given body XML. */
export function docXml(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NAMESPACES}><w:body>${body}</w:body></w:document>`;
}

/** Build a paragraph from run XML fragments. */
export function para(...runs: string[]): string {
  return `<w:p>${runs.join('')}</w:p>`;
}

/** Build a run with escaped text, as Word stores it. */
export function run(text: string, runProperties = ''): string {
  const props = runProperties ? `<w:rPr>${runProperties}</w:rPr>` : '';
  return `<w:r>${props}<w:t xml:space="preserve">${escapeXmlText(text)}</w:t></w:r>`;
}

export function headerXml(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NAMESPACES}>${body}</w:hdr>`;
}

export function footerXml(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NAMESPACES}>${body}</w:ftr>`;
}

/** Build a .docx package from named parts. */
export async function buildDocx(
  parts: Record<string, string>,
  extra: Record<string, Uint8Array> = {},
): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES);
  zip.file('_rels/.rels', ROOT_RELS);
  for (const [name, xml] of Object.entries(parts)) {
    zip.file(name, xml);
  }
  for (const [name, bytes] of Object.entries(extra)) {
    zip.file(name, bytes, { binary: true });
  }
  return zip.generateAsync({ type: 'uint8array' });
}

export async function readPart(bytes: Uint8Array, name: string): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const file = zip.file(name);
  if (!file) throw new Error(`Missing part ${name}`);
  return file.async('string');
}

export function stripTags(xml: string): string {
  return xml
    .replace(/<w:br\s*\/>/g, '')
    .replace(/<[^>]+>/g, '');
}

/** Visible text of a part, with entities decoded. */
export function plainText(xml: string): string {
  return decodeXmlText(stripTags(xml));
}

export async function partPlainText(bytes: Uint8Array, name: string): Promise<string> {
  return plainText(await readPart(bytes, name));
}
