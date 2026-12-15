import JSZip from 'jszip';
import type { DatasetRow } from '../data/dataset';
import { escapeXmlText } from '../docx/text';

export const SAMPLE_TEMPLATE_NAME = 'Sample letter';
export const SAMPLE_TEMPLATE_FILE = 'sample-letter.docx';
export const SAMPLE_DATA_NAME = 'Sample clients';
export const SAMPLE_FILE_NAME_PATTERN = '{{ClientName}}_{{Index}}';
export const SAMPLE_PLACEHOLDERS = ['ClientName', 'Matter', 'Reference'] as const;
export const SAMPLE_COLUMNS = ['Client Name', 'Matter', 'Reference'];
export const SAMPLE_ROWS: DatasetRow[] = [
  {
    'Client Name': 'Priya Shah',
    Matter: 'Sale & purchase of 12 Oak Lane',
    Reference: 'PS-2026-014',
  },
  {
    'Client Name': 'Zoë Martin',
    Matter: 'Lease renewal for Unit 4',
    Reference: 'ZM-2026-031',
  },
  {
    'Client Name': 'Daniel Okafor',
    Matter: 'Review of supply contract',
    Reference: 'DO-2026-052',
  },
];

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

const FIXED_DATE = new Date(Date.UTC(1980, 0, 1));

function run(text: string, bold = false): string {
  const props = bold ? '<w:rPr><w:b/></w:rPr>' : '';
  return `<w:r>${props}<w:t xml:space="preserve">${escapeXmlText(text)}</w:t></w:r>`;
}

function para(...texts: Array<string | [string, boolean]>): string {
  const runs = texts
    .map((item) => (Array.isArray(item) ? run(item[0], item[1]) : run(item)))
    .join('');
  return `<w:p>${runs}</w:p>`;
}

/** A small engagement letter with three placeholders. */
function sampleDocumentXml(): string {
  const body = [
    para(['Sample Law Office', true]),
    para(['Engagement letter', true]),
    para(''),
    para('Dear {{ClientName}},'),
    para('Thank you for asking Sample Law Office to act for you in the matter of {{Matter}}.'),
    para(
      'Our reference is {{Reference}}. Please quote this reference in all letters and emails about this matter.',
    ),
    para('This sample letter comes with LegalMerge. Change the names and the words as you wish.'),
    para(''),
    para('Yours sincerely,'),
    para(['Sample Law Office', true]),
  ].join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
}

/** Build the bundled sample template. The bytes are the same on every call. */
export async function buildSampleTemplate(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES, { date: FIXED_DATE });
  zip.file('_rels/.rels', ROOT_RELS, { date: FIXED_DATE });
  zip.file('word/document.xml', sampleDocumentXml(), { date: FIXED_DATE });
  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    platform: 'DOS',
  });
}
