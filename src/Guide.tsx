import type { ReactNode } from 'react';
import { themeToggleLabel, type ResolvedTheme, type ThemePreference } from './lib/theme';
import { APP_VERSION } from './lib/version';

type GuideProps = {
  onNavigate: (page: 'home' | 'guide' | 'privacy') => void;
  theme?: ThemePreference;
  resolvedTheme?: ResolvedTheme;
  onCycleTheme?: () => void;
};

function Icon({
  name,
  size = 16,
}: {
  name:
    | 'arrow-left'
    | 'arrow-right'
    | 'sun'
    | 'moon'
    | 'monitor'
    | 'shield'
    | 'doc'
    | 'table'
    | 'spark';
  size?: number;
}) {
  const paths: Record<string, ReactNode> = {
    'arrow-left': <path d="M19.5 12h-15m0 0 6-6m-6 6 6 6" />,
    'arrow-right': <path d="M4.5 12h15m0 0-6-6m6 6-6 6" />,
    sun: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
      </>
    ),
    moon: <path d="M20.5 14.8A9 9 0 0 1 9.2 3.5a9 9 0 1 0 11.3 11.3Z" />,
    monitor: (
      <>
        <rect x="3.5" y="4.5" width="17" height="12" rx="2" />
        <path d="M9 20h6M12 16.5V20" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 19 5.8v5.7c0 4.2-2.9 7.5-7 9.5-4.1-2-7-5.3-7-9.5V5.8z" />
        <path d="m9.2 11.8 2 2 3.6-3.8" />
      </>
    ),
    doc: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </>
    ),
    table: (
      <>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
        <path d="M3.5 9.5h17M9.5 9.5v10" />
      </>
    ),
    spark: <path d="m12 3 1.9 5.4L19.5 10l-5.6 1.6L12 17l-1.9-5.4L4.5 10l5.6-1.6z" />,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

const SECTIONS = [
  { id: 'overview', n: '01', title: 'What LegalMerge does' },
  { id: 'process', n: '02', title: 'The four steps' },
  { id: 'template', n: '03', title: 'Prepare the template' },
  { id: 'data', n: '04', title: 'Prepare the data' },
  { id: 'generate', n: '05', title: 'Review and generate' },
  { id: 'download', n: '06', title: 'Download and check' },
  { id: 'example', n: '07', title: 'Full example' },
  { id: 'faq', n: '08', title: 'Questions' },
  { id: 'limits', n: '09', title: 'Known limits' },
  { id: 'compatibility', n: '10', title: 'Compatibility' },
];

const FAQ = [
  {
    q: 'Is my data secure?',
    a: 'Yes. LegalMerge runs in your browser. Your files are processed on this device and saved in browser storage. Nothing is sent to a server.',
  },
  {
    q: 'What file formats are supported?',
    a: 'Templates must be .docx files from Microsoft Word. Data files can be .csv, .tsv, .txt or .xlsx.',
  },
  {
    q: 'What happens if a placeholder has no matching column?',
    a: 'The placeholder stays as written in the document, for example {{MissingField}}. The preflight check shows this before you merge, and the merge report records it.',
  },
  {
    q: 'Is there a limit on how many documents I can make?',
    a: 'The app has no hard row limit. Large batches depend on your device memory. The performance test runs 500 rows with a 60 kB template and must finish in under 6 seconds. The test corpus also holds a 2,000-row file.',
  },
  {
    q: 'Can I use .doc files or PDFs?',
    a: 'Not directly. Convert them to .docx first. In Microsoft Word, open the file and use File > Save As > .docx.',
  },
  {
    q: 'Do saved templates stay after I close the browser?',
    a: 'Yes. Templates and data files are saved in IndexedDB, so they stay on the same browser. Clearing browser data removes them. Turn on Session only in Settings to keep new saves in this tab.',
  },
  {
    q: 'How do I delete a saved file, or all my data?',
    a: 'Choose Delete on a template or data file, then confirm. You have 5 seconds to undo. To remove everything, open Settings and choose Delete all data.',
  },
];

export default function Guide({
  onNavigate,
  theme = 'system',
  resolvedTheme = 'light',
  onCycleTheme,
}: GuideProps) {
  const goHome = () => {
    onNavigate('home');
    window.scrollTo(0, 0);
  };

  return (
    <div className="shell theme-fade">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <div className="backdrop" aria-hidden="true">
        <span className="aurora aurora-a" />
        <span className="aurora aurora-b" />
        <span className="aurora aurora-c" />
        <span className="grain" />
      </div>

      <header className="nav">
        <div className="container nav-inner">
          <button type="button" className="brand" onClick={goHome}>
            <span className="brand-mark">
              <Icon name="shield" size={16} />
            </span>
            <span className="brand-name">LegalMerge</span>
            <span className="brand-tag">Guide</span>
          </button>
          <div className="nav-links">
            {onCycleTheme && (
              <button
                type="button"
                className="icon-btn"
                onClick={onCycleTheme}
                title={themeToggleLabel(theme, resolvedTheme)}
                aria-label={themeToggleLabel(theme, resolvedTheme)}
              >
                <Icon
                  name={theme === 'system' ? 'monitor' : theme === 'dark' ? 'moon' : 'sun'}
                  size={17}
                />
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={goHome}>
              Open the app
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <section className="container">
          <div className="hero reveal" style={{ textAlign: 'left', maxWidth: 720 }}>
            <p className="eyebrow">
              <Icon name="doc" size={12} />
              Documentation
            </p>
            <h1 className="display" style={{ fontSize: 'clamp(2rem, 4.6vw, 2.9rem)' }}>
              How to use <span className="display-accent">LegalMerge</span>
            </h1>
            <p className="lede" style={{ margin: '16px 0 0' }}>
              Everything you need to turn one Word template and one spreadsheet into a folder of
              ready-to-send letters.
            </p>
          </div>
        </section>

        <div className="container" style={{ paddingBottom: 12 }}>
          <nav className="card reveal guide-toc" aria-label="On this page">
            {SECTIONS.map((section) => (
              <a key={section.id} href={`#${section.id}`} className="toc-link">
                <span className="toc-number">{section.n}</span>
                {section.title}
              </a>
            ))}
          </nav>

          <div className="guide-stack">
            {/* Overview */}
            <section id="overview" className="card prose-card reveal">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">01 · Overview</p>
                  <h2>What LegalMerge does</h2>
                </div>
                <span className="status-pill status-ok">
                  <Icon name="shield" size={12} />
                  Local
                </span>
              </div>
              <p>
                LegalMerge is a mail merge tool that runs entirely in your browser. It reads a Word
                template with placeholders and a spreadsheet with data, then writes one personalized
                document for each row.
              </p>
              <div className="guide-grid">
                {[
                  ['Client letters and notices', 'One letter per client, from one template.'],
                  ['Filings and contracts', 'Fill in party names, dates and case numbers.'],
                  ['Invoices and statements', 'Build a document from a billing sheet.'],
                  ['Certificates and awards', 'Print a named copy for each person.'],
                ].map(([title, body]) => (
                  <div key={title} className="guide-tile">
                    <p className="check-title">{title}</p>
                    <p className="check-detail" style={{ marginTop: 2 }}>
                      {body}
                    </p>
                  </div>
                ))}
              </div>
              <div className="notice notice-ok" style={{ marginTop: 16 }}>
                <Icon name="shield" size={15} />
                <p>
                  Your files never leave this computer. All work happens in the browser, and saved
                  files stay in browser storage.
                </p>
              </div>
            </section>

            {/* Process */}
            <section id="process" className="card prose-card reveal">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">02 · Process</p>
                  <h2>The four steps</h2>
                </div>
              </div>
              <div className="guide-steps">
                {[
                  ['Template', 'Add a .docx file with placeholders.', 'doc'],
                  ['Data', 'Add a spreadsheet with one row per document.', 'table'],
                  ['Review', 'Check the preflight report, then merge.', 'shield'],
                  ['Download', 'Take one file, a ZIP, or the report.', 'spark'],
                ].map(([label, body], i) => (
                  <div key={label} className="guide-step">
                    <span className="doc-index">{i + 1}</span>
                    <div>
                      <p className="check-title">{label}</p>
                      <p className="check-detail">{body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Template */}
            <section id="template" className="card prose-card reveal">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">03 · Template</p>
                  <h2>Prepare the template</h2>
                </div>
              </div>

              <h3>What a placeholder is</h3>
              <p>
                A placeholder is a marker in the Word file that the app replaces with data. Write it
                with two curly braces on each side.
              </p>
              <div className="code-block">
                <p>
                  <span className="dim">{'// engagement_letter.docx'}</span>
                </p>
                <p>
                  Dear <span className="tok">{'{{ClientName}}'}</span>,
                </p>
                <p>
                  Re: Case No. <span className="tok">{'{{CaseNumber}}'}</span>
                </p>
                <p>
                  Date: <span className="tok">{'{{Date}}'}</span>
                </p>
                <p style={{ marginTop: 10 }}>
                  This letter confirms that <span className="tok">{'{{ClientName}}'}</span> of{' '}
                  <span className="tok">{'{{Address}}'}</span> has retained our services in the
                  matter of <span className="tok">{'{{Subject}}'}</span>.
                </p>
              </div>

              <h3>Rules</h3>
              <ul>
                <li>The name must match the column header exactly. Case does not matter.</li>
                <li>Always use two braces. One brace does nothing.</li>
                <li>{'{{Client Name}}'} with a space works. The whole name is compared.</li>
                <li>You can use the same placeholder many times in one document.</li>
              </ul>

              <h3>Word MERGEFIELD fields</h3>
              <p>
                Word's own merge fields work next to {'{{Name}}'} placeholders. Insert them in Word
                with Mailings &gt; Insert Merge Field. The field name is the column header.
              </p>
              <ul>
                <li>Simple and complex merge fields in one paragraph are filled.</li>
                <li>
                  Field switches such as <code>\* MERGEFORMAT</code> are ignored. The value keeps
                  the format of the first result run.
                </li>
                <li>
                  A field that spans paragraphs, holds another field or has no readable name stays
                  as it is. The preflight gives an amber warning.
                </li>
                <li>
                  The preflight lists each field under <strong>Word merge fields found</strong>.
                </li>
              </ul>

              <h3>Conditional blocks and repeat rows</h3>
              <p>
                Use block tags to show text for some rows, or to repeat text for a list in one cell.
                The parser reads tags only and runs no code.
              </p>
              <div className="code-block">
                <p>{'{{#if Signed}}This letter is signed.{{/if}}'}</p>
                <p>{'{{#unless Draft}}Final version{{/unless}}'}</p>
                <p>{'{{#each Services}}• {{@index}}. {{.}} {{/each}}'}</p>
              </div>
              <ul>
                <li>
                  {'{{#if Field}}...{{/if}}'} keeps the text when the value is not empty and not
                  <code>false</code>, <code>no</code> or <code>0</code> (any letter case).
                </li>
                <li>{'{{#unless Field}}...{{/unless}}'} does the opposite.</li>
                <li>
                  {'{{#each Field}}...{{/each}}'} repeats the content for each item in the cell.
                  Items are separated by a semicolon or a line break. Empty items are ignored.{' '}
                  {'{{.}}'} is the current item and {'{{@index}}'} is its position, from 1.
                </li>
                <li>
                  A block can stay in one paragraph, or cover paragraphs or a whole table row. Use
                  the same paragraph for inline text. For a paragraph block or a table row, put the
                  tags in the first and last paragraph or cell. Two blocks cannot cover the same
                  paragraph range or table row.
                </li>
                <li>A block tag split across runs is joined, the same as a placeholder.</li>
                <li>
                  When the column is missing, the missing rule applies: keep shows the block once,
                  blank treats the value as empty, and error stops the merge. An empty value hides
                  an <code>if</code> block and shows an <code>unless</code> block.
                </li>
                <li>
                  The preflight check lists each branch with the number of rows that show it, and
                  each repeat block with the item count for each row. Each repeated item is traced
                  as <code>.</code> with the repeat column, and each position as <code>@index</code>{' '}
                  with no column.
                </li>
                <li>
                  A broken block structure stops the template with a plain message, for example an
                  opening tag with no closing tag.
                </li>
              </ul>

              <h3>Data rules</h3>
              <p>
                A saved template can hold a small rule table. The preflight checks every row against
                the rules before the merge. Rules are plain data and run no code. Open{' '}
                <strong>Edit</strong> on a template to change its rules. Leave the field empty for
                no rules.
              </p>
              <div className="code-block">
                <p>{'['}</p>
                <p>{'  {"kind": "required", "column": "ClientName", "level": "block"},'}</p>
                <p>{'  {"kind": "date", "column": "Date", "format": "YYYY-MM-DD"},'}</p>
                <p>{'  {"kind": "number", "column": "Amount", "min": 0},'}</p>
                <p>{'  {"kind": "unique", "column": "Reference"},'}</p>
                <p>
                  {'  {"kind": "pattern", "column": "Reference", "pattern": "^[A-Z]{2}-\\d{3}$"}'}
                </p>
                <p>{']'}</p>
              </div>
              <ul>
                <li>
                  Kinds are <code>required</code>, <code>date</code>, <code>number</code>,{' '}
                  <code>unique</code> and <code>pattern</code>. Each rule names one column.
                </li>
                <li>
                  <strong>warn</strong> (the default) shows an amber warning and still lets you
                  merge. <strong>block</strong> shows a red check and stops the merge.
                </li>
                <li>
                  Empty cells pass every kind except <code>required</code>. A date must be a real
                  calendar date in the format you give. A number is a plain decimal number inside
                  the limits. A unique check fails on the second row with the same value.
                </li>
                <li>
                  A pattern is a regular expression of up to 200 characters. Use ^ and $ for the
                  whole value. A pattern that repeats a group with a repeat inside, like (a+)+, is
                  rejected.
                </li>
                <li>
                  A rule for a column that is not in the data fails with a plain message. The merge
                  report records every rule check, passed or failed.
                </li>
              </ul>

              <h3>Add the file</h3>
              <ol>
                <li>Drop the .docx on the upload area, or click it to choose a file.</li>
                <li>Change the template name if you want a clearer label.</li>
                <li>The placeholder note is optional. It is only a reminder for you.</li>
                <li>
                  Choose <strong>Save template</strong>. The file is stored in this browser.
                </li>
                <li>
                  Click the template in the list, then choose <strong>Continue</strong>.
                </li>
              </ol>

              <h3>Share a template pack</h3>
              <p>
                A template pack is one ZIP file with a tested template and notes about it. Use it to
                share a template with a colleague. The app makes and reads the pack on your device.
              </p>
              <ul>
                <li>
                  To make a pack, find the saved template, choose <strong>Export pack</strong>, fill
                  in the author and the tests you ran, then choose <strong>Download pack</strong>.
                </li>
                <li>
                  The ZIP holds <code>template.docx</code>, <code>pack.json</code> (name, version,
                  licence, author, placeholder list and tests run), <code>README.md</code> and, when
                  present, <code>sample.csv</code>.
                </li>
                <li>
                  To open a pack, choose <strong>Import pack</strong> and pick the .zip file. The
                  app checks the file names, the ZIP limits, <code>pack.json</code> and the
                  placeholder list. It shows a preview first. Choose <strong>Save template</strong>{' '}
                  to add the template to this browser.
                </li>
                <li>
                  Only <code>template.docx</code> is saved. The app shows <code>sample.csv</code>{' '}
                  and <code>README.md</code> in the preview and does not store them.
                </li>
                <li>
                  A pack with another file, an unsafe path, broken <code>pack.json</code> or a
                  placeholder list that does not match the template is rejected with a plain
                  message.
                </li>
              </ul>

              <div className="notice notice-warn" style={{ marginTop: 16 }}>
                <Icon name="doc" size={15} />
                <p>
                  Only .docx files work. .doc and PDF files do not. Open the file in Word and use
                  File &gt; Save As &gt; .docx first.
                </p>
              </div>
            </section>

            {/* Data */}
            <section id="data" className="card prose-card reveal">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">04 · Data</p>
                  <h2>Prepare the data</h2>
                </div>
              </div>

              <h3>Format</h3>
              <p>
                Use a CSV, TSV, TXT or XLSX file. The first row holds the column headers. Each
                header should match a placeholder in the template.
              </p>

              <h3>Template and data must match</h3>
              <div className="guide-grid">
                <div>
                  <p className="guide-kicker">Template placeholders</p>
                  <div className="code-block">
                    <p className="tok">{'{{ClientName}}'}</p>
                    <p className="tok">{'{{CaseNumber}}'}</p>
                    <p className="tok">{'{{Date}}'}</p>
                    <p className="tok">{'{{Address}}'}</p>
                    <p className="tok">{'{{Subject}}'}</p>
                  </div>
                </div>
                <div>
                  <p className="guide-kicker">CSV headers</p>
                  <div className="code-block">
                    <p className="tok-ok">ClientName</p>
                    <p className="tok-ok">CaseNumber</p>
                    <p className="tok-ok">Date</p>
                    <p className="tok-ok">Address</p>
                    <p className="tok-ok">Subject</p>
                  </div>
                </div>
              </div>

              <h3>Sample CSV</h3>
              <div className="code-block">
                <p className="tok-ok">ClientName,CaseNumber,Date,Address,Subject</p>
                <p>John Doe,2024-001,March 15 2024,123 Main St,Property Dispute</p>
                <p>Jane Smith,2024-002,March 20 2024,456 Oak Ave,Contract Review</p>
              </div>

              <h3>Export a CSV</h3>
              <div className="guide-grid">
                <div className="guide-tile">
                  <p className="check-title">Microsoft Excel</p>
                  <ol>
                    <li>Open the sheet.</li>
                    <li>File &gt; Save As.</li>
                    <li>Choose CSV (Comma delimited).</li>
                    <li>Save.</li>
                  </ol>
                </div>
                <div className="guide-tile">
                  <p className="check-title">Google Sheets</p>
                  <ol>
                    <li>Open the sheet.</li>
                    <li>File &gt; Download.</li>
                    <li>Choose Comma Separated Values (.csv).</li>
                    <li>The file downloads.</li>
                  </ol>
                </div>
              </div>

              <div className="notice notice-warn" style={{ marginTop: 16 }}>
                <Icon name="table" size={15} />
                <p>
                  Remove empty rows at the bottom. Each row after the header makes one document.
                </p>
              </div>
            </section>

            {/* Generate */}
            <section id="generate" className="card prose-card reveal">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">05 · Review</p>
                  <h2>Review and generate</h2>
                </div>
              </div>

              <p>
                Before the merge, the app checks the pair and lists what it found: template parts,
                template health, placeholders, conditional branches, repeat row counts, data rules,
                columns with no match, empty values and repeated file names.
              </p>
              <ul>
                <li>
                  <span className="dot dot-ok" aria-hidden="true" /> Green means the item is fine.
                </li>
                <li>
                  <span className="dot dot-warn" aria-hidden="true" /> Amber means a warning. The
                  button reads <strong>Merge anyway</strong>, and the warnings are written to the
                  merge report.
                </li>
                <li>
                  <span className="dot dot-block" aria-hidden="true" /> Red blocks the merge, for
                  example a template with no placeholders. The button says why.
                </li>
              </ul>

              <h3>Template health</h3>
              <p>
                The preflight also checks the template for Word features that are copied unchanged
                or only partly merged. Each finding is an amber warning. The merge can still run,
                and the warnings go into the merge report.
              </p>
              <ul>
                <li>
                  <strong>Tracked changes:</strong> inserted text is merged. Deleted text stays as
                  it is and is not merged. Accept or reject changes in Word first.
                </li>
                <li>
                  <strong>Comments:</strong> copied unchanged. Placeholders in comments are not
                  replaced.
                </li>
                <li>
                  <strong>Content controls:</strong> plain text inside a control is merged.
                  Data-bound, check-box, date or repeating controls are copied unchanged and can
                  reset in Word.
                </li>
                <li>
                  <strong>Unsupported Word MERGEFIELD fields:</strong> a field that spans
                  paragraphs, holds another field or has no readable name is not filled. Use{' '}
                  {'{{Name}}'} or put the field in one paragraph.
                </li>
                <li>
                  <strong>Editing restrictions and macros:</strong> stay in each output file. Remove
                  them in Word first if you do not want them.
                </li>
                <li>
                  <strong>Embedded objects:</strong> embedded files, charts, SmartArt and active
                  content are copied unchanged. Placeholders inside them are not replaced.
                </li>
              </ul>

              <h3>Fill missing values</h3>
              <p>
                When a placeholder has no column, or a mapped cell is empty, the review step shows a
                table of those cells. Type a value in the 'Entered value' box, or pick a saved value
                from the list when the column already has values.
              </p>
              <ul>
                <li>
                  The entered value is used in the preflight check and in the merge. The saved data
                  file does not change.
                </li>
                <li>
                  Entered values stay in this tab only. They apply to one data file, and a reload or
                  a closed tab clears them.
                </li>
                <li>
                  Choose <strong>Clear entered values</strong> to remove every entered value and go
                  back to the saved data.
                </li>
                <li>
                  The table lists up to 100 missing or empty cells. For a larger batch, edit the
                  data file instead.
                </li>
              </ul>

              <h3>Mask values</h3>
              <p>
                In the data preview and the result preview, turn on <strong>Mask values</strong> to
                hide cell text. This helps when you share your screen or take a screenshot.
              </p>
              <ul>
                <li>
                  In the data preview, each non-empty cell shows a mask in place of its text. Empty
                  cells still show as empty.
                </li>
                <li>
                  In the result preview, the row values and the readable document text are hidden.
                </li>
                <li>
                  The toggle is off by default and is not saved. File names, search, downloads and
                  the merge use the real values. Turn the toggle off to see the text again.
                </li>
              </ul>

              <h3>Output file names</h3>
              <p>
                Set the name with a pattern. {'{{Column}}'} inserts a value and {'{{Index}}'} adds a
                number. A missing column falls back to Document_1.docx.
              </p>
              <div className="code-block">
                <p>
                  <span className="dim">{'// pattern'}</span> {'{{ClientName}}_{{Index}}'}
                </p>
                <p className="tok-ok">Jane_Smith_2.docx</p>
                <p className="tok-ok">Acme_Corp_3.docx</p>
                <p style={{ marginTop: 10 }}>
                  <span className="dim">{'// no name column'}</span> Document_1.docx
                </p>
              </div>

              <h3>What the merge does</h3>
              <ol>
                <li>Copies the template for each row.</li>
                <li>Expands conditional blocks and repeats.</li>
                <li>Finds every placeholder in the document.</li>
                <li>Writes the matching value from the row.</li>
                <li>Names the file with your pattern.</li>
              </ol>
            </section>

            {/* Download */}
            <section id="download" className="card prose-card reveal">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">06 · Download</p>
                  <h2>Download and check</h2>
                </div>
              </div>

              <div className="guide-grid">
                <div className="guide-tile">
                  <p className="check-title">Download all (.zip)</p>
                  <p className="check-detail" style={{ marginTop: 2 }}>
                    Puts every document into one ZIP file. Best for large batches.
                  </p>
                </div>
                <div className="guide-tile">
                  <p className="check-title">One document</p>
                  <p className="check-detail" style={{ marginTop: 2 }}>
                    Choose Download on a row to take a single .docx file.
                  </p>
                </div>
                <div className="guide-tile">
                  <p className="check-title">Merge report (.json)</p>
                  <p className="check-detail" style={{ marginTop: 2 }}>
                    Holds the settings, the file hashes, a digest over the report, the preflight
                    warnings, every issue and the source trace (row, column and placeholder) for
                    each value. Use the CLI command <code>legalmerge verify</code> to check a ZIP
                    against it.
                  </p>
                </div>
              </div>

              <h3>Check the batch</h3>
              <p>
                The list shows each document with its row number and the values used. Use the search
                box to find one by file name or by text. Choose <strong>Show text</strong> to read
                the merged text without opening Word.
              </p>
              <p>
                Turn on <strong>Mask values</strong> to hide the row values and the document text in
                this list while you share your screen. The files do not change.
              </p>
              <p>
                A document with a problem gets an amber label, for example a placeholder with no
                column. The same details are in the merge report. The summary shows how many values
                were checked.
              </p>
            </section>

            {/* Example */}
            <section id="example" className="card prose-card reveal">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">07 · Example</p>
                  <h2>Full example: engagement letters</h2>
                </div>
              </div>

              <h3>1. Template</h3>
              <div className="code-block">
                <p>[Your firm name]</p>
                <p>[Your firm address]</p>
                <p style={{ marginTop: 8 }} className="tok">
                  {'{{Date}}'}
                </p>
                <p style={{ marginTop: 8 }} className="tok">
                  {'{{ClientName}}'}
                </p>
                <p className="tok">{'{{Address}}'}</p>
                <p style={{ marginTop: 8 }}>
                  Dear <span className="tok">{'{{ClientName}}'}</span>,
                </p>
                <p style={{ marginTop: 8 }}>
                  RE: <span className="tok">{'{{Subject}}'}</span> (Case No.{' '}
                  <span className="tok">{'{{CaseNumber}}'}</span>)
                </p>
                <p style={{ marginTop: 8 }}>
                  We confirm that our firm is retained to represent you in the above matter. Our
                  retainer fee is <span className="tok">{'{{RetainerAmount}}'}</span>.
                </p>
                <p style={{ marginTop: 8 }}>Sincerely,</p>
                <p>[Attorney name]</p>
              </div>

              <h3>2. Data (clients.csv)</h3>
              <div className="code-block">
                <p className="tok-ok">ClientName,CaseNumber,Date,Address,Subject,RetainerAmount</p>
                <p>John Doe,2024-001,March 15 2024,123 Main St,Property Dispute,$5,000</p>
                <p>Jane Smith,2024-002,March 20 2024,456 Oak Ave,Contract Review,$3,500</p>
              </div>

              <h3>3. Result (John_Doe_1.docx)</h3>
              <div className="guide-tile guide-result">
                <p>[Your firm name]</p>
                <p>[Your firm address]</p>
                <p style={{ marginTop: 8 }}>
                  <strong>March 15 2024</strong>
                </p>
                <p style={{ marginTop: 8 }}>
                  <strong>John Doe</strong>
                </p>
                <p>
                  <strong>123 Main St</strong>
                </p>
                <p style={{ marginTop: 8 }}>
                  Dear <strong>John Doe</strong>,
                </p>
                <p style={{ marginTop: 8 }}>
                  RE: <strong>Property Dispute</strong> (Case No. <strong>2024-001</strong>)
                </p>
                <p style={{ marginTop: 8 }}>
                  We confirm that our firm is retained to represent you in the above matter. Our
                  retainer fee is <strong>$5,000</strong>.
                </p>
                <p style={{ marginTop: 8 }}>Sincerely,</p>
                <p>[Attorney name]</p>
              </div>
            </section>

            {/* FAQ */}
            <section id="faq" className="card prose-card reveal">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">08 · Questions</p>
                  <h2>Frequently asked questions</h2>
                </div>
              </div>
              <div className="guide-faq">
                {FAQ.map((item) => (
                  <details key={item.q} className="faq">
                    <summary>
                      <span>{item.q}</span>
                      <span className="faq-mark" aria-hidden="true">
                        +
                      </span>
                    </summary>
                    <p>{item.a}</p>
                  </details>
                ))}
              </div>
            </section>

            {/* Limits */}
            <section id="limits" className="card prose-card reveal guide-wide">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">09 · Limits</p>
                  <h2>Known limits</h2>
                </div>
              </div>
              <p>
                These limits come from the merge code and the test suite. The app shows a plain
                message when an input breaks one of them.
              </p>
              <div
                className="table-scroll"
                role="region"
                aria-label="Known limits table"
                // The table scrolls sideways, so it needs a tab stop for keyboards.
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
              >
                <table className="data-table guide-table">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Limit</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Template file</td>
                      <td>
                        .docx only. .doc and PDF files are rejected. Save as .docx in Word first.
                      </td>
                    </tr>
                    <tr>
                      <td>Data file</td>
                      <td>
                        .csv, .tsv, .txt or .xlsx. The app reads the first worksheet. Legacy .xls is
                        not supported.
                      </td>
                    </tr>
                    <tr>
                      <td>Package size</td>
                      <td>
                        Up to 20,000 zip entries and 200 MB total uncompressed size. Larger packages
                        are rejected.
                      </td>
                    </tr>
                    <tr>
                      <td>Template pack</td>
                      <td>
                        ZIP with template.docx, pack.json, README.md and optional sample.csv only.
                        Up to 20,000 entries and 200 MB uncompressed. pack.json version 1.
                      </td>
                    </tr>
                    <tr>
                      <td>Rows</td>
                      <td>
                        No hard cap in the app. The performance check covers 500 rows with a 60 kB
                        template in under 6 seconds. Very large batches depend on device memory.
                      </td>
                    </tr>
                    <tr>
                      <td>Placeholders</td>
                      <td>
                        {'{{Name}}'} placeholders, native Word {'MERGEFIELD'} fields in one
                        paragraph, plus {'{{#if Field}}'}, {'{{#unless Field}}'} and{' '}
                        {'{{#each Field}}'} blocks. Blocks cannot share the same paragraph range or
                        table row.
                      </td>
                    </tr>
                    <tr>
                      <td>Data rules</td>
                      <td>
                        Optional JSON rule table per template, pack or CLI rules file. Up to 100
                        rules: required, date, number, unique or pattern. A pattern is up to 200
                        characters. Rules run no code.
                      </td>
                    </tr>
                    <tr>
                      <td>Missing column</td>
                      <td>
                        The placeholder stays as written, for example {'{{Name}}'}. The merge report
                        lists it as an unresolved placeholder.
                      </td>
                    </tr>
                    <tr>
                      <td>Guided fill</td>
                      <td>
                        The review step lists up to 100 missing or empty cells for typed or picked
                        values. Entered values stay in the tab and are not saved. A pick list shows
                        up to 50 saved values.
                      </td>
                    </tr>
                    <tr>
                      <td>Mask values</td>
                      <td>
                        Display only, off by default and not saved. Hides cell text in the data
                        preview, the result row values and the readable document text. File names,
                        search, downloads and the merge use the real values.
                      </td>
                    </tr>
                    <tr>
                      <td>Template health</td>
                      <td>
                        The preflight flags tracked changes, comments, content controls, unsupported
                        Word MERGEFIELD fields, editing restrictions, macros and embedded objects.
                        Each finding is an amber warning and does not block the merge. The warnings
                        go into the merge report.
                      </td>
                    </tr>
                    <tr>
                      <td>Word comments</td>
                      <td>
                        Comments are copied unchanged. Placeholders in comments are not replaced.
                        The preflight gives an amber warning.
                      </td>
                    </tr>
                    <tr>
                      <td>Browsers</td>
                      <td>
                        Chrome, Edge, Firefox and Safari are the intended targets. The browser tests
                        run in Chromium only.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Compatibility */}
            <section id="compatibility" className="card prose-card reveal guide-wide">
              <div className="card-head">
                <div>
                  <p className="guide-kicker">10 · Compatibility</p>
                  <h2>What works</h2>
                </div>
              </div>
              <p>
                Each row below is checked by a fixture or a golden test, unless the note says
                otherwise. The full matrix is in docs/EVALS.md.
              </p>
              <h3>Word templates</h3>
              <div
                className="table-scroll"
                role="region"
                aria-label="Word template compatibility table"
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
              >
                <table className="data-table guide-table">
                  <thead>
                    <tr>
                      <th scope="col">Construct</th>
                      <th scope="col">Status</th>
                      <th scope="col">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Body text, tables, text boxes</td>
                      <td>Supported</td>
                      <td>
                        Formatting is kept. Merged placeholders take the format of the first run.
                      </td>
                    </tr>
                    <tr>
                      <td>Headers and footers</td>
                      <td>Supported</td>
                      <td>Every header and footer part is merged.</td>
                    </tr>
                    <tr>
                      <td>Placeholder split across runs</td>
                      <td>Supported</td>
                      <td>The runs are joined and the report records the repair.</td>
                    </tr>
                    <tr>
                      <td>Tracked changes</td>
                      <td>Partial</td>
                      <td>Inserted text is merged. Deleted text is left as it is.</td>
                    </tr>
                    <tr>
                      <td>Right-to-left text</td>
                      <td>Supported</td>
                      <td>Direction markup is kept.</td>
                    </tr>
                    <tr>
                      <td>Images, styles, numbering, themes</td>
                      <td>Supported</td>
                      <td>Copied unchanged.</td>
                    </tr>
                    <tr>
                      <td>Footnotes and endnotes</td>
                      <td>Supported</td>
                      <td>Merged when present. There is no dedicated fixture.</td>
                    </tr>
                    <tr>
                      <td>Comments</td>
                      <td>Not merged</td>
                      <td>Copied unchanged. The preflight gives an amber warning.</td>
                    </tr>
                    <tr>
                      <td>Content controls</td>
                      <td>Partial by design</td>
                      <td>
                        Plain text is merged. Controls are copied unchanged and can reset in Word.
                        The preflight gives an amber warning.
                      </td>
                    </tr>
                    <tr>
                      <td>Editing restrictions and macros</td>
                      <td>Copied unchanged</td>
                      <td>Macros are not run. The preflight gives an amber warning.</td>
                    </tr>
                    <tr>
                      <td>Embedded objects, charts, SmartArt</td>
                      <td>Copied unchanged</td>
                      <td>
                        Placeholders inside them are not replaced. The preflight gives an amber
                        warning.
                      </td>
                    </tr>
                    <tr>
                      <td>Conditional blocks and repeat rows</td>
                      <td>Supported</td>
                      <td>
                        {'{{#if Field}}'}, {'{{#unless Field}}'} and {'{{#each Field}}'} with{' '}
                        {'{{.}}'} and {'{{@index}}'}. Unit tests cover inline, paragraph, table row
                        and nested blocks.
                      </td>
                    </tr>
                    <tr>
                      <td>Data rules</td>
                      <td>Supported</td>
                      <td>
                        Optional rule table saved with the template or in a pack. The preflight
                        shows failed rules and the report records every rule check. Unit tests cover
                        each rule kind.
                      </td>
                    </tr>
                    <tr>
                      <td>Native MERGEFIELD fields</td>
                      <td>Supported</td>
                      <td>
                        Simple and complex fields in one paragraph. Switches are ignored and the
                        first result run format is kept. Unsupported fields stay as they are and get
                        an amber warning.
                      </td>
                    </tr>
                    <tr>
                      <td>Corrupt, renamed or empty .docx</td>
                      <td>Rejected</td>
                      <td>Plain message with the next step.</td>
                    </tr>
                    <tr>
                      <td>Zip bomb or very large package</td>
                      <td>Rejected</td>
                      <td>20,000 zip entries or 200 MB total uncompressed.</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <h3>Data files</h3>
              <div
                className="table-scroll"
                role="region"
                aria-label="Data file compatibility table"
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
              >
                <table className="data-table guide-table">
                  <thead>
                    <tr>
                      <th scope="col">Input</th>
                      <th scope="col">Status</th>
                      <th scope="col">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>CSV, TSV, TXT</td>
                      <td>Supported</td>
                      <td>
                        Quoted commas, line breaks in cells, byte order marks, UTF-8, UTF-16 and
                        Windows-1252 fallback.
                      </td>
                    </tr>
                    <tr>
                      <td>XLSX, XLSM</td>
                      <td>Supported</td>
                      <td>
                        First worksheet only. Dates and currency use the Excel display format.
                      </td>
                    </tr>
                    <tr>
                      <td>Column names</td>
                      <td>Supported</td>
                      <td>
                        First row. Case, spaces and underscores are ignored. Duplicate names get _2,
                        _3.
                      </td>
                    </tr>
                    <tr>
                      <td>Empty header or no rows</td>
                      <td>Rejected</td>
                      <td>Plain message with the next step.</td>
                    </tr>
                    <tr>
                      <td>Legacy .xls</td>
                      <td>Not supported</td>
                      <td>Save the sheet as .xlsx first.</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <div className="guide-cta">
              <button type="button" className="btn btn-primary btn-lg" onClick={goHome}>
                Open LegalMerge
                <Icon name="arrow-right" size={15} />
              </button>
              <a className="btn btn-ghost btn-lg" href="#main-content">
                Back to top
              </a>
            </div>
          </div>
        </div>
      </main>

      <footer className="footer">
        <div className="container">
          <p style={{ margin: 0 }}>
            LegalMerge · v{APP_VERSION} · Files stay in your browser · Created by Tarun Agarwal
          </p>
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 4,
              marginTop: 10,
              flexWrap: 'wrap',
            }}
          >
            <button type="button" className="nav-link" onClick={goHome}>
              <span className="inline-flex items-center gap-1.5">
                <Icon name="arrow-left" size={13} />
                Back to the app
              </span>
            </button>
            <button type="button" className="nav-link" onClick={() => onNavigate('privacy')}>
              Privacy
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
