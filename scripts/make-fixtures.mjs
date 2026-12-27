// Build the fixture corpus under fixtures/. Run with `npm run fixtures:build`.
// The output is deterministic: fixed zip dates, sorted entries, fixed seeds.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TEMPLATES = join(ROOT, 'fixtures/templates');
const INVALID = join(TEMPLATES, 'invalid');
const DATA = join(ROOT, 'fixtures/data');

for (const dir of [TEMPLATES, INVALID, DATA]) mkdirSync(dir, { recursive: true });

const FIXED_DATE = new Date(Date.UTC(2026, 0, 1));

function escapeXml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const NAMESPACES =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const run = (text, props = '') =>
  `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;

const para = (...runs) => `<w:p>${runs.join('')}</w:p>`;

function documentXml(body, extraNamespaces = '') {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<w:document ${NAMESPACES}${extraNamespaces ? ` ${extraNamespaces}` : ''}><w:body>${body}</w:body></w:document>`
  );
}

function headerXml(body) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NAMESPACES}>${body}</w:hdr>`;
}

function footerXml(body) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NAMESPACES}>${body}</w:ftr>`;
}

function contentTypes(hasHeaderFooter) {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    (hasHeaderFooter
      ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
        '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
      : '') +
    '</Types>'
  );
}

const ROOT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '</Relationships>';

function documentRels(hasHeaderFooter) {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    (hasHeaderFooter
      ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
      : '') +
    '</Relationships>'
  );
}

async function writeDocx(path, parts) {
  const hasHeaderFooter = Boolean(parts['word/header1.xml'] || parts['word/footer1.xml']);
  const zip = new JSZip();
  const entries = {
    '[Content_Types].xml': contentTypes(hasHeaderFooter),
    '_rels/.rels': ROOT_RELS,
    'word/document.xml': parts['word/document.xml'],
  };
  if (hasHeaderFooter) entries['word/_rels/document.xml.rels'] = documentRels(true);
  if (parts['word/header1.xml']) entries['word/header1.xml'] = parts['word/header1.xml'];
  if (parts['word/footer1.xml']) entries['word/footer1.xml'] = parts['word/footer1.xml'];
  for (const name of Object.keys(entries).sort()) {
    zip.file(name, entries[name], { date: FIXED_DATE, createFolders: false });
  }
  const bytes = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
    platform: 'DOS',
  });
  writeFileSync(path, bytes);
}

function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, 'utf8');
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

await writeDocx(join(TEMPLATES, 'plain-letter.docx'), {
  'word/document.xml': documentXml(
    [
      para(run('Dear {{ClientName}},')),
      para(run('Matter: {{Matter}}')),
      para(run('Reference: {{Reference}}')),
      para(run('Date: {{Date}}')),
      para(run('Amount: {{Amount}}')),
      para(run('Yours sincerely,')),
      para(run('[Solicitor name]')),
    ].join(''),
  ),
});

await writeDocx(join(TEMPLATES, 'header-footer-case.docx'), {
  'word/document.xml': documentXml(
    para(run('Dear {{ClientName}},')) +
      para(run('Please keep this case number for your records.')) +
      para(run('Yours sincerely,')),
  ),
  'word/header1.xml': headerXml(para(run('Case No. {{Reference}}'))),
  'word/footer1.xml': footerXml(para(run('{{ClientName}} — {{Matter}}'))),
});

const tableRow = (...cells) =>
  `<w:tr>${cells.map((cell) => `<w:tc><w:p>${run(cell)}</w:p></w:tc>`).join('')}</w:tr>`;

await writeDocx(join(TEMPLATES, 'table.docx'), {
  'word/document.xml': documentXml(
    para(run('Schedule for {{ClientName}}')) +
      `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr>` +
      tableRow('Item', 'Detail') +
      tableRow('Matter', '{{Matter}}') +
      tableRow('Reference', '{{Reference}}') +
      tableRow('Amount', '{{Amount}}') +
      '</w:tbl>' +
      para(run('Total for {{Date}}.')),
  ),
});

const textBox =
  '<w:p><w:r><w:pict><v:shape id="Box1" style="width:200pt;height:40pt">' +
  '<v:textbox><w:txbxContent>' +
  para(run('Box: {{ClientName}}')) +
  para(run('Case: {{Reference}}')) +
  '</w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p>';

await writeDocx(join(TEMPLATES, 'text-box.docx'), {
  'word/document.xml': documentXml(
    textBox + para(run('Body for {{ClientName}} on {{Date}}.')) + para(run('Amount: {{Amount}}')),
    'xmlns:v="urn:schemas-microsoft-com:vml"',
  ),
});

const splitRuns =
  para(
    '<w:r><w:t xml:space="preserve">Dear {{Cli</w:t></w:r>',
    '<w:r><w:t xml:space="preserve">ent</w:t></w:r>',
    '<w:r><w:t xml:space="preserve">Name}},</w:t></w:r>',
  ) +
  para(
    '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Reference: {{Refe</w:t></w:r>',
    '<w:r><w:t xml:space="preserve">rence}}</w:t></w:r>',
  ) +
  para(run('Matter: {{Matter}}'));

await writeDocx(join(TEMPLATES, 'split-placeholder.docx'), {
  'word/document.xml': documentXml(splitRuns),
});

const tracked =
  para(run('Dear {{ClientName}},')) +
  para(
    '<w:del w:id="1" w:author="Reviewer" w:date="2026-01-01T00:00:00Z">' +
      '<w:r><w:delText xml:space="preserve">Draft {{RemovedField}}</w:delText></w:r>' +
      '</w:del>',
  ) +
  para(
    '<w:ins w:id="2" w:author="Reviewer" w:date="2026-01-01T00:00:00Z">' +
      run('Matter: {{Matter}}') +
      '</w:ins>',
  ) +
  para(run('Reference: {{Reference}}'));

await writeDocx(join(TEMPLATES, 'tracked-changes.docx'), {
  'word/document.xml': documentXml(tracked),
});

const rtl =
  `<w:p><w:pPr><w:bidi/></w:pPr>` +
  `<w:r><w:rPr><w:rtl/></w:rPr><w:t xml:space="preserve">مرحبا {{ClientName}}</w:t></w:r></w:p>` +
  `<w:p><w:pPr><w:bidi/></w:pPr>` +
  `<w:r><w:rPr><w:rtl/></w:rPr><w:t xml:space="preserve">{{Matter}}</w:t></w:r></w:p>` +
  para(run('Reference: {{Reference}}'));

await writeDocx(join(TEMPLATES, 'rtl.docx'), { 'word/document.xml': documentXml(rtl) });

// 40 pages: page breaks between pages, placeholders on the first, middle and last page.
const longPages = [];
for (let page = 1; page <= 40; page += 1) {
  if (page === 1) longPages.push(para(run('Dear {{ClientName}},')));
  if (page === 20) longPages.push(para(run('Please note the matter: {{Matter}}.')));
  for (let line = 1; line <= 20; line += 1) {
    longPages.push(
      para(run(`Page ${page}, line ${line}. This is a standard clause for the fixture.`)),
    );
  }
  if (page === 40) longPages.push(para(run('Reference: {{Reference}}')));
  if (page < 40) {
    longPages.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  }
}

await writeDocx(join(TEMPLATES, 'long-40-pages.docx'), {
  'word/document.xml': documentXml(longPages.join('')),
});

const blocksTemplate =
  para(run('Dear {{ClientName}},')) +
  para(run('{{#if Reference}}Reference: {{Reference}}{{/if}}')) +
  para(run('{{#unless Hidden}}Shown text{{/unless}}')) +
  para(run('{{#each Items}}Item: {{.}} ({{@index}}){{/each}}')) +
  para(run('Amount: {{Amount}}'));

await writeDocx(join(TEMPLATES, 'blocks.docx'), {
  'word/document.xml': documentXml(blocksTemplate),
});

// ---------------------------------------------------------------------------
// Invalid templates
// ---------------------------------------------------------------------------

// Truncated zip: the start of a package with no central directory.
writeFileSync(
  join(INVALID, 'corrupt.docx'),
  Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01, 0x02, 0x03]),
);

// A legacy .doc uses the OLE compound file signature, not a zip.
const ole = Buffer.alloc(512, 0);
Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(ole, 0);
writeFileSync(join(INVALID, 'renamed-doc.docx'), ole);

// A zero-byte file.
writeFileSync(join(INVALID, 'empty.docx'), Buffer.alloc(0));

// A zip bomb guard fixture: more zip entries than the 20,000 entry limit.
const bomb = new JSZip();
// createFolders: false stops JSZip adding folder entries with the current time.
bomb.file('[Content_Types].xml', contentTypes(false), {
  date: FIXED_DATE,
  createFolders: false,
});
bomb.file('_rels/.rels', ROOT_RELS, { date: FIXED_DATE, createFolders: false });
bomb.file('word/document.xml', documentXml(para(run('{{ClientName}}'))), {
  date: FIXED_DATE,
  createFolders: false,
});
for (let i = 0; i < 20_000; i += 1) {
  bomb.file(`word/filler/f${String(i).padStart(5, '0')}.xml`, '', {
    date: FIXED_DATE,
    createFolders: false,
  });
}
const bombBytes = await bomb.generateAsync({
  type: 'nodebuffer',
  compression: 'STORE',
  platform: 'DOS',
});
writeFileSync(join(INVALID, 'zip-bomb.docx'), bombBytes);

// ---------------------------------------------------------------------------
// Data files
// ---------------------------------------------------------------------------

const CLIENTS_HEADER = 'ClientName,Matter,Reference,Date,Amount';
const CLIENTS_ROWS = [
  'Priya Shah,"Sale & purchase of 12 Oak Lane, Flat 2",PS-2026-014,2026-03-01,"$5,000.00"',
  'Zoë Martin,"Lease renewal <draft> ""v2""",ZM-2026-002,2026-03-14,"$1,200.50"',
  'Daniel Okafor,Contract review,DO-2026-007,2026-04-01,"$3,000.00"',
  'Ana & Sons,"Trademark, opposition",AS-2026-101,2026-04-09,"$750.00"',
];

writeText(join(DATA, 'clients.csv'), [CLIENTS_HEADER, ...CLIENTS_ROWS, ''].join('\n'));

writeText(
  join(DATA, 'one-row.csv'),
  [
    CLIENTS_HEADER,
    'Priya Shah,"Sale & purchase of 12 Oak Lane, Flat 2",PS-2026-014,2026-03-01,"$5,000.00"',
    '',
  ].join('\n'),
);

function manyRows(count) {
  const lines = [CLIENTS_HEADER];
  for (let i = 1; i <= count; i += 1) {
    const index = String(i).padStart(4, '0');
    lines.push(
      `Client ${index},Matter ${index},REF-${index},2026-06-${String((i % 28) + 1).padStart(2, '0')},"$${(i * 10).toFixed(2)}"`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

writeText(join(DATA, 'rows-500.csv'), manyRows(500));
writeText(join(DATA, 'rows-2000.csv'), manyRows(2000));

writeText(
  join(DATA, 'quoted-commas.csv'),
  [
    CLIENTS_HEADER,
    '"Smith, Ada","Sale, purchase & transfer","""Quoted"" ref, part 2",2026-05-01,"$2,500.00"',
    '"Okafor, Daniel","Review',
    'two lines",DO-2,2026-05-02,"$300.00"',
    '',
  ].join('\n'),
);

const utf16Text = [
  CLIENTS_HEADER,
  'Zoë Martin,Lease renewal,ZM-1,2026-03-14,$10.00',
  'Ana & Sons,Contract review,AS-2,2026-04-09,$20.00',
  '',
].join('\r\n');
const utf16Bytes = Buffer.alloc(2 + utf16Text.length * 2);
utf16Bytes[0] = 0xff;
utf16Bytes[1] = 0xfe;
for (let i = 0; i < utf16Text.length; i += 1) {
  utf16Bytes.writeUInt16LE(utf16Text.charCodeAt(i), 2 + i * 2);
}
writeFileSync(join(DATA, 'utf16.csv'), utf16Bytes);

const bomCsv = Buffer.from('\uFEFF' + [CLIENTS_HEADER, CLIENTS_ROWS[0], ''].join('\n'), 'utf8');
writeFileSync(join(DATA, 'bom.csv'), bomCsv);

writeText(
  join(DATA, 'duplicate-headers.csv'),
  [
    'ClientName,Matter,Reference,Date,Amount,Matter',
    'Priya Shah,Lease renewal,PS-1,2026-01-01,$10.00,Extra note',
    '',
  ].join('\n'),
);

writeText(
  join(DATA, 'missing-column.csv'),
  ['ClientName,Matter', 'Priya Shah,Lease renewal', 'Daniel Okafor,Contract review', ''].join('\n'),
);

writeText(join(DATA, 'empty-header.csv'), ',,,\nAda,1,2,3\n');

writeText(
  join(DATA, 'blocks.csv'),
  [
    'ClientName,Reference,Hidden,Items,Amount',
    'Priya Shah,PS-2026-014,no,"First; Second; Third","$10.00"',
    'Zoë Martin,,false,Only,"$20.00"',
    'Daniel Okafor,DO-2026-007,true,,"$30.00"',
    '',
  ].join('\n'),
);

// Excel workbook with real date and currency formats.
const book = XLSX.utils.book_new();
const sheet = XLSX.utils.aoa_to_sheet([
  ['ClientName', 'Matter', 'Reference', 'Date', 'Amount'],
  ['Priya Shah', 'Sale & purchase', 'PS-2026-014', null, null],
  ['Zoë Martin', 'Lease renewal', 'ZM-2026-002', null, null],
]);
sheet.D2 = { t: 'd', v: new Date(Date.UTC(2026, 2, 1)), z: 'yyyy-mm-dd' };
sheet.E2 = { t: 'n', v: 5000, z: '"$"#,##0.00' };
sheet.D3 = { t: 'd', v: new Date(Date.UTC(2026, 2, 14)), z: 'yyyy-mm-dd' };
sheet.E3 = { t: 'n', v: 1200.5, z: '"$"#,##0.00' };
XLSX.utils.book_append_sheet(book, sheet, 'Clients');
book.Props = {
  Title: 'LegalMerge fixture',
  Author: 'LegalMerge',
  CreatedDate: new Date(Date.UTC(2026, 0, 1)),
  ModifiedDate: new Date(Date.UTC(2026, 0, 1)),
};
const workbookBytes = XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true });
writeFileSync(join(DATA, 'dates-currency.xlsx'), workbookBytes);

console.log('Fixtures written to fixtures/templates and fixtures/data.');
