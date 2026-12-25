# LegalMerge: deep analysis and production readiness plan

## Start here for the next implementation task

Read the [step-by-step workbook](docs/build/README.md). Run `node docs/build/task.mjs B01` from the repository root. It prints one assignment and its expected examples. Follow its dependency order instead of the historical rankings below.

The workbook groups 28 tasks, 76 core case specifications and 40 proposed pack checks. See the [contracts](docs/build/CONTRACTS.md), [drafting exercises](docs/build/PACKS.md), [task catalogue](docs/build/TASKS.json) and [case catalogue](docs/build/CASES.json). The product changes remain planned until independently implemented and tested.

**23 December 2026 update.** Start with the [current audit and delivery sequence](docs/AUDIT-2026-12.md).
It supersedes older status claims where they differ. Retain the earlier design rationale below.

Status: analysis baseline, 2026-12-08; open-source review added 2026-12-15
Scope: `tarunag10/legalmerge`, branch `main`, commit `f6a1f44`
Author note: every claim about current behavior below was read from the source or reproduced with a script. Commands and results are in section 2.5.
Update 2026-12-15: phases 0 to 8 are complete in v0.1.0. Section 0 adds an open-source review and candidate additions.

---

## 0. Open-source review: Mike OSS, LQ.AI, Lean 4 law and other repos (2026-12-15)

This review checks the open-source projects the owner named, plus related legal and Word
repositories, for ideas or components LegalMerge can use. It is an assessment only: no code was
copied into the app. Two constraints decide every item below:

- Keep the product static, client-side and free of accounts, a server and a database.
- Keep the proprietary licence. Code under AGPL, GPL or LGPL does not fit. Permissive licences
  (MIT, Apache-2.0, BSD, CC0) fit only with the licence text and notice kept.

Most features in the AI legal platforms need a model, a server, a user account and object
storage. They do not fit the current design. What does fit is their handling of templates,
data traces, verification and export integrity.

### 0.1 Repositories reviewed

| Repository                                                                                                                                                                                             | Licence                                                         | What it is                                                                                                                                                              | What fits LegalMerge                                                                                                                                                                                             | Take?                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `open-legal-products/mike` (Mike OSS)                                                                                                                                                                  | MIT now (older releases and forks show AGPL-3.0)                | Legal AI workspace: Next.js + Express + Supabase + S3; chat, drafting, tracked changes in DOCX, tabular review, skills, Word add-in, tamper-evident exports             | Export manifest with a SHA-256 hash per document and a SHA-256 digest over the manifest (Mike's `tamper-evident-exports`); preset contract templates with publisher notes; the `SKILL.md` skill and pack format  | Ideas and formats only. No backend, AI chat, Sentry telemetry or connectors   |
| `open-legal-products/mike-skills`                                                                                                                                                                      | MIT                                                             | Public legal skills in the `SKILL.md` Agent Skills format; tabular-review column definitions; bundled `.docx` assets in `assets/`; pack schema                          | A small template-pack format: a ZIP with a template `.docx`, optional sample data, a JSON manifest (name, version, licence, provenance) and a README, so one person can share a tested template without a server | Yes, as a new format in this repo (not a copy of skill content)               |
| `LegalQuants/lq-ai` (LQ.AI)                                                                                                                                                                            | Apache-2.0                                                      | Self-hosted legal AI: chat, matter projects, four-stage citation engine, anonymization layer, playbooks, tabular review with XLSX/CSV export, open skills, audit trails | Source trace for every merged value (row, column and placeholder) in the report; a per-output verification state; a client-side "mask values" option for screen sharing; playbook-style rules as readable files  | Ideas only. No model calls, anonymization gateway or server stack             |
| Lean 4 law projects: `YinkaiYu/lean-cn-law`, `lexifina/lean-us-law` (CC0-1.0), `edu-ap/legal-lean` (MIT), `jaxson/lean-on-law` (MIT), `richardsondx/lean-canadian-law`, `lefttocodify/open-world-laws` | Mixed, mostly permissive                                        | Encode statutes as Lean 4 definitions and proofs to find calculation gaps, ordering errors and broken cross-references                                                  | The "rules as code" method: put deterministic rules (dates, amounts, required fields, ordering) in explicit, tested code with a truth table; mark judgment calls as human checks                                 | No Lean code and no runtime dependency. Use the discipline, not the toolchain |
| `open-xml-templating/docxtemplater`                                                                                                                                                                    | MIT core; paid modules for HTML, images, loops, tables and more | Mature DOCX/PPTX template generation in Node and the browser; loops and conditions; non-programmer syntax                                                               | Syntax lessons for conditional blocks and repeatable rows; its list of edge cases is a good test checklist                                                                                                       | Do not replace the merge engine. Paid modules add cost and bundle weight      |
| `superdoc/docx-editor` (SuperDoc)                                                                                                                                                                      | AGPL-3.0 or paid commercial licence                             | In-browser DOCX editor and SDK; tracked changes, comments, headers and footers, OOXML write-back, React wrapper                                                         | In-app template preview and edit, tracked changes                                                                                                                                                                | Blocked by the AGPL licence unless the owner buys a commercial licence. Defer |
| `Open-Source-Legal/OpenContracts`                                                                                                                                                                      | MIT                                                             | Document intelligence: annotations, citation graph, agents, MCP server                                                                                                  | Annotation and citation-tracing models for a future review surface                                                                                                                                               | Server-side; not needed for v0.x. Reference only                              |
| `jhpyle/docassemble`                                                                                                                                                                                   | MIT                                                             | Guided interviews and document assembly in Python/YAML                                                                                                                  | A guided "fill the missing values" form before merge; rules that block a merge when a required value is empty                                                                                                    | Idea only. No Python in the app                                               |

Rejected without further work: `TurboDocx/html-to-docx` (no HTML templates in scope),
`accordproject/template-archive` (smart legal contracts, a different product), and the AI chat,
RAG, connector, account and shared-library features of Mike and LQ. They break the no-backend,
no-network promise that the guard test enforces. Do not copy Mike's default-on error telemetry;
LegalMerge stays telemetry-free.

### 0.2 Candidate additions, ranked

S means under 1 day, M means 1 to 3 days, L means more than 3 days, including tests and docs.

| Priority | Addition                                                                                                                                                                                                                                                                       | Source                                              | Why it fits                                                                                                                                                                                                            | Effort                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 1        | Report integrity: add a manifest `digest` (SHA-256 over sorted-key JSON, no whitespace, excluding digest and signature fields) to `merge-report.json`, and add `legalmerge verify --report r.json --zip out.zip` that recomputes every document hash and exits 1 on a mismatch | Mike tamper-evident exports                         | The report already holds per-file SHA-256 hashes. A digest over the whole report and a one-command check make a batch easy to audit in CI. No signing key is needed; a signature can come later                        | S                                                     |
| 2        | Source trace per output: record for each output which row, column and placeholder fed each value; show the count of values checked in the report and results view                                                                                                              | LQ citation ledger                                  | A user can point to where a value came from. It works fully offline and needs no model                                                                                                                                 | S                                                     |
| 3        | Template pack import/export: ZIP with `template.docx`, optional `sample.csv`, `README.md` and `pack.json` (name, version, licence, author, placeholder list, tests run). Validate ZIP limits and paths; import shows a preview before save                                     | Mike skills packs, `assets/` templates              | Share one tested template with a colleague without a backend or accounts. Reuses the existing ZIP and validation code                                                                                                  | M                                                     |
| 4        | Conditional blocks and repeatable rows: `{{#if Field}}...{{/if}}`, `{{#unless}}` and `{{#each Items}}` with a small, non-eval parser (no `eval`, no `new Function`); preflight lists every branch and every row count; missing or empty values follow the `missing` rule       | docxtemplater syntax, Lean rules-as-code discipline | Covers the most requested template feature (a block that appears only for some rows, or a table row per item) and is fully deterministic. Needs a written grammar and tests before code. This extends Optional Phase 9 | M-L                                                   |
| 5        | Data rules check: per template or pack, declare simple rules (required, date format, number range, duplicate key, pattern) in a safe declarative table; preflight shows red/amber and the report records each check                                                            | Lean rules-as-code, docassemble                     | Catches bad rows before merge, which fits the existing preflight model. Must stay data-only, no script execution                                                                                                       | M                                                     |
| 6        | Guided fill form: a table of placeholders with missing or empty values, so the user can type or pick values before merge instead of editing the CSV                                                                                                                            | docassemble                                         | Helps small batches and removes a common error. Values stay in the tab; add a "clear entered values" action                                                                                                            | M                                                     |
| 7        | Mask values toggle in the data and result preview                                                                                                                                                                                                                              | LQ anonymization idea                               | Hides cell text for screenshots or screen sharing without changing the merge                                                                                                                                           | S                                                     |
| 8        | Word task-pane add-in that runs the same engine                                                                                                                                                                                                                                | Mike Word add-in                                    | Meets users inside Word, but needs an Office manifest, a hosted HTTPS page, separate tests and a new privacy statement                                                                                                 | L; only if asked                                      |
| 9        | In-app DOCX preview or tracked-change edit                                                                                                                                                                                                                                     | SuperDoc                                            | Useful for checking a template in the app, but AGPL blocks the open-source build under the current proprietary licence                                                                                                 | L; blocked unless the owner buys a commercial licence |

Recommended v0.2 slice: items 1 to 4 are the best mix of value, low risk and fit with the current
architecture. Item 4 needs an owner decision because it changes the documented placeholder
syntax. Items 5 to 7 are small follow-ups. Items 8 and 9 stay out until the owner asks.

### 0.3 Rules for any addition

1. No backend, no accounts, no network calls after load. The no-network guard test must stay
   green, and the Content Security Policy must not need a new external source.
2. No AGPL, GPL or LGPL code, and no paid module, without the owner's written choice. Keep
   licence notices for any permissive code or asset that is copied.
3. Stay inside the 300 kB gzip initial bundle budget. Lazy-load new heavy code only when used.
4. Treat a template pack, ZIP, DOCX, CSV or XLSX as hostile input: check ZIP entry count, path
   traversal, total uncompressed size and control characters.
5. Every addition updates tests, the guide, the Privacy page where data handling changes, the
   changelog and the limits or compatibility docs in the same change.
6. Do not add AI chat, model keys, connectors, telemetry or a shared library. Those need a new
   plan, a server and a new privacy statement, and they change the product promise.

### 0.4 Follow-up ideas, ranked (2026-12-19)

These ideas come after the v0.1.0 work and the UI refresh. They keep the product static and
client-side unless noted. Ranked by user value and fit with the product promise.

1. **Record real-app compatibility and screen-reader checks.** The guide promises Word,
   LibreOffice and Google Docs output and the app aims for WCAG 2.2 AA. No manual results are
   recorded yet. Test real `.docx` and `.xlsx` files in Chrome, Firefox and Safari, and do one
   VoiceOver or NVDA pass. This closes the biggest proof gap.
2. **Support Word `MERGEFIELD` fields next to `{{...}}` (done 2026-12-23).** Many legal teams have
   templates with Word's own merge fields. Rewriting every field is a barrier. Detect and merge
   both syntaxes, and list the fields in preflight. No server is needed.
3. **Add a template health check before merge (done 2026-12-19).** Flag tracked changes,
   comments, content controls, macros, password protection, embedded objects and other
   constructs that will be dropped or changed. Warn before merge, not after a document is
   sent.
4. **Let users choose which rows to merge.** Real sheets hold inactive clients, test rows,
   duplicates and several batches. Add a row filter or checkbox selection in the preview, and
   record the selection in the report.
5. **Verify a report and ZIP in the browser.** The report digest and verify command exist only
   in the CLI. Add a drop area in the app that runs the same check, so people who do not use a
   terminal can confirm that no file changed.
6. **Paste table data from the clipboard.** For small batches, data is often already in a
   spreadsheet or an email. Read tab-separated text with the existing parser and show the same
   preview, so there is no save-file step.
7. **Remember a template's setup.** Save the column mapping, output pattern, rules and chosen
   data file with the template in IndexedDB. This saves time and avoids repeat-entry mistakes
   for monthly batches.
8. **Split a batch into groups by a column.** Firms often send letters to separate courts,
   offices or regions. Offer one ZIP per value, so users do not sort one large ZIP by hand.
9. **Make it an installable offline app.** Court offices and legal aid clinics can have weak
   internet. Add install and offline cache after the trust features, because a service worker
   affects the CSP, the no-network guard and update behaviour.
10. **Add interface languages and right-to-left layout.** The output handles right-to-left
    text, but the interface is English only. This expands who can use the tool. It is larger
    work and needs native review.

Hold for now:

- **Word add-in:** only if users ask. It needs a hosted HTTPS page and a new privacy statement.
- **Shared template library:** it breaks the no-backend promise and needs a new product decision.
- **PDF export:** in-browser DOCX-to-PDF is heavy and can change layout. Use Word's own export
  until user demand is clear.

The best next slice is items 1 to 5. It raises trust and daily usefulness without changing the
product promise.

---

## 1. Verdict

LegalMerge is a 1,086-line single-page React app that promises client-side Word mail merge.
The build passes. The privacy claim holds: the app makes no network calls after load.
But the core feature does not work. The merge step replaces placeholders inside a **base64
string**, not inside the `.docx` package. No document ever changes. Every "generated" file is a
byte-identical copy of the template.

That single defect means the app is a polished shell, not a tool. Around it are the usual
production gaps: no tests, no CI, no error surface, no licence, a README with the wrong names,
a hand-rolled XLSX parser that cannot read real Excel files, and storage that silently fails
when the browser quota is reached.

The work below turns it into a tool that two different audiences can trust: people who run
their own quality checks ("with evals") and people who just need a correct document ("without
evals"). Estimate: **20 to 27 person-days** for a production-ready v1.0, with the merge engine
first at roughly 4 to 6 days.

---

## 2. What exists today

### 2.1 Inventory

| Path                 | Lines | Role                                                                                                  |
| -------------------- | ----- | ----------------------------------------------------------------------------------------------------- |
| `index.html`         | 12    | Single entry, title `LegalMerge`, no meta description, no OG tags                                     |
| `src/main.tsx`       | 58    | Hand-rolled page switch (`home` / `guide`), dark-mode state, `localStorage` key `legalmerge_darkmode` |
| `src/App.tsx`        | 1,086 | Whole product: parsing, storage, merge, ZIP, UI for 4 steps and 2 modals                              |
| `src/Guide.tsx`      | 478   | Long-form documentation page                                                                          |
| `src/styles/app.css` | 84    | Tailwind v4 import, dark variant, and a block of `.dark .bg-white` style overrides                    |
| `vite.config.ts`     | 14    | Tailwind + React. `css.darkMode` is inert in Tailwind v4                                              |
| `vercel.json`        | 5     | SPA rewrite only, no headers                                                                          |
| `package.json`       | 30    | React 19, JSZip 3.10, Vite 7, TS 5.9. No test, lint or CI script                                      |

No `.github`, no tests, no linter, no formatter, no `LICENSE`, no `SECURITY.md`, no `CHANGELOG`.
`README.md` is the one line `# cto-tanstack-convex`, which does not match the product or the
package name. `CLAUDE.md` is a Convex style guide for a stack this repo does not use.

### 2.2 Data flow as built

1. **Template step** (`App.tsx:284`). User picks or drops a `.docx`. The file is read to base64
   (`fileToBase64`, line 35), the zip is unzipped with JSZip, `word/document.xml` is scanned with
   `/<w:t[^>]*>([^<]*)<\/w:t>/g`, and `{{...}}` matches become the placeholder list
   (`detectPlaceholders`, line 115).
2. **Save** (`handleSaveTemplate`, line 353). The base64 string and the placeholder names go into
   `localStorage.legalmerge_templates` as JSON.
3. **Data step** (`parseCSV` line 399, `parseXLSX` line 142). CSV is split on `,` or tab with
   `String.split`. XLSX is parsed by regex against `xl/worksheets/sheet1.xml`.
4. **Generate** (`handleGenerate`, line 450). For each row, `let content = template.content`
   (line 459) then `content.replace(/\{\{key\}\}/gi, value)` (line 464) on that base64 string.
5. **Download** (`downloadBase64` line 47, `downloadAsZip` line 495). Each document is
   `atob`-decoded into a `Uint8Array` and downloaded, or zipped with JSZip.

### 2.3 Confirmed defects, with evidence

Severity: **P0** blocks the product, **P1** breaks trust or data, **P2** polish and reach.

| #   | Sev | Defect                                                                                                                                                                                                                                                                                                                                 | Where                              | Evidence                                                                                |
| --- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | P0  | Merge is a no-op. Placeholders are searched in base64 text.                                                                                                                                                                                                                                                                            | `App.tsx:459-465`                  | Script: base64 changed = false, extracted text still `Dear {{ClientName}},`             |
| 2   | P0  | Split-run placeholders are not handled. Word splits `{{ClientName}}` across `<w:r>` runs when the user formats, types or autocorrects.                                                                                                                                                                                                 | `App.tsx:101`, `App.tsx:464`       | Any regex on the raw XML or on the joined text misses these                             |
| 3   | P0  | Merge never touches headers, footers, text boxes, footnotes or tables in separate parts. A case number in the page header is the most common legal use.                                                                                                                                                                                | `App.tsx:455-490`                  | Only `template.content` (the whole base64) is processed, so no part is processed at all |
| 4   | P1  | XLSX parser cannot read real files. It reads only `<v>` values, so text cells appear as shared-string indexes; it assumes `sheet1.xml` and positional cells, so gaps shift columns.                                                                                                                                                    | `parseXLSX`, line 142              | Code review; shared strings are never read                                              |
| 5   | P1  | CSV parser is not RFC 4180. Quoted commas, quoted newlines, escaped quotes and CRLF all break.                                                                                                                                                                                                                                         | `parseCSV`, line 399               | Splits on the delimiter character                                                       |
| 6   | P1  | Storage silently fails at the ~5 MB `localStorage` quota. Base64 adds 33 percent, so ~3 templates can fill it. The only signal is a `console.error`.                                                                                                                                                                                   | `saveToStorage`, line 68           | Code review                                                                             |
| 7   | P1  | Default filename pattern `{{Name}}_{{Index}}` with no `Name` column yields `_1.docx`, not the documented `Document_1.docx`.                                                                                                                                                                                                            | line 220, 468                      | Code review                                                                             |
| 8   | P1  | Duplicate output names silently overwrite each other in the ZIP.                                                                                                                                                                                                                                                                       | `downloadAsZip`, line 495          | `zip.file` replaces by name                                                             |
| 9   | P1  | Delete is immediate and irreversible, for templates and for data sets, with no confirmation and no undo.                                                                                                                                                                                                                               | lines 394, 445                     | Code review                                                                             |
| 10  | P1  | Every failure path ends in `console.error` or nothing: bad DOCX, bad XLSX, empty file, quota, worker failure. The user sees no message.                                                                                                                                                                                                | multiple                           | No toast, no error state, no boundary                                                   |
| 11  | P1  | Filename values are sanitised; the literal parts of the pattern are not. `../x` and reserved Windows names pass through.                                                                                                                                                                                                               | line 468                           | Code review                                                                             |
| 12  | P2  | The guide makes false claims: placeholders are replaced, `Document_1.docx` fallback, quote-safe CSV, batch guidance under 500 rows that nothing enforces.                                                                                                                                                                              | `Guide.tsx`                        | Compare with defects 1, 5, 7                                                            |
| 13  | P2  | Dark mode overrides utilities: `.dark .bg-gray-900` becomes near-white, so a selected template card and the primary buttons render white text on a near-white background. Page background `#f5f5f7` is hard-coded and never darkens.                                                                                                   | `app.css:16-70`                    | Code review                                                                             |
| 14  | P2  | Accessibility: clickable `div`s (template and data cards) have no role or tab stop; icon buttons have `title` but no `aria-label`; the modal has no `role="dialog"`, no focus trap, no Escape; progress steps are unlabeled buttons; `.using-mouse * { outline: none }` kills focus rings; muted text is `gray-400` on white (~2.6:1). | `App.tsx:580-760`, `app.css:78`    | Code review                                                                             |
| 15  | P2  | No `main` landmark, no skip link, no `aria-live` for "Detecting...", "Creating ZIP...", generation result.                                                                                                                                                                                                                             | `App.tsx:520+`                     | Code review                                                                             |
| 16  | P2  | Dead code and state: `useRef` imported but unused, `templateIds` never read, `downloadBase64` always uses the DOCX MIME type, `css.darkMode` does nothing.                                                                                                                                                                             | lines 1, 217, 47, `vite.config.ts` | Code review                                                                             |
| 17  | P2  | No file validation. Any file renamed `.docx` is accepted; a zip with no `word/document.xml` gives an empty placeholder list and a template that silently does nothing.                                                                                                                                                                 | line 297                           | Code review                                                                             |
| 18  | P2  | Large-batch work runs on the main thread with no progress or cancel. 1,000 rows freeze the tab.                                                                                                                                                                                                                                        | `handleGenerate`                   | Code review                                                                             |
| 19  | P2  | No template body preview, no data table preview, no column-to-placeholder mapping. Users must edit the CSV when names differ.                                                                                                                                                                                                          | UI                                 | Code review                                                                             |
| 20  | P2  | No SEO or sharing metadata, no `robots.txt`, no OG image, no manifest, no offline support.                                                                                                                                                                                                                                             | `index.html`                       | Code review                                                                             |

### 2.4 False documentation

`Guide.tsx` was written against the intended behavior, not the built behavior. It states:
"finds every `{{Placeholder}}`... replaces it with the matching column value" (defect 1),
"falls back to `Document_1.docx`" (defect 7), "The process is instant" (defect 18),
"Templates and data files are saved in your browser's localStorage" without a quota warning
(defect 6), and it documents `.csv` / `.tsv` while the UI also accepts `.xlsx` (defect 4).
The guide is part of the product surface. It must move behind the same tests as the code.

### 2.5 Checks performed

```
npm ci                     exit 0
npm run build              exit 0, 34 modules, dist/assets/index-*.js 347.70 kB (102.21 kB gzip)
node proof script          "base64 changed by App logic: false"
                           "text after App merge: Dear {{ClientName}},"
```

Not tested here: a real Word file in a browser, a real Excel export, Safari and Firefox,
`localStorage` quota behaviour on a real profile.

---

## 3. What a tool of this type must have

Mail merge for legal and civic work is used by people who will send the output to a client, a
court or a regulator. The bar is higher than for a demo.

### 3.1 Correctness and document fidelity

- Every supported document part is merged: body, headers, footers, text boxes, footnotes,
  endnotes, table cells, nested tables.
- Formatting survives: bold, font, size, colour, alignment, list numbering, links.
- Split placeholders are merged, including those broken by proofing marks or tracked changes.
- Values are XML-escaped; leading and trailing spaces are preserved.
- Text remains valid OOXML. Word must open the file without a repair prompt. LibreOffice and
  Google Docs must open it too.
- Output is deterministic: same template, same data, same bytes, same names.
- Every input defect has a defined outcome: keep the placeholder, blank it, or stop.

### 3.2 Data handling

- RFC 4180 CSV: quotes, embedded delimiters, embedded newlines, CRLF, BOM, UTF-8, UTF-16.
- Real XLSX: shared strings, inline strings, dates, numbers, formulas cached values, multiple
  sheets with a sheet picker, header row choice.
- Header normalisation and a mapping table, so `Client Name` can feed `{{ClientName}}`.
- Row limits with a clear warning, empty-row skipping, duplicate detection.
- Cell preview before merge, with the first N rows shown.

### 3.3 Storage and privacy

- Store files as binary blobs in IndexedDB, never base64 in `localStorage`.
- Quota-aware writes with a recoverable error and an export option.
- Explicit data lifecycle: export, delete one, delete all, session-only mode.
- A privacy statement that is true by test: no network request after first load, verified in CI.
- No telemetry by default. Any error reporting is opt-in and scrubbed of file content.

### 3.4 Reliability

- Typed errors with a code, a user message and a next step.
- Error boundary, toasts, and a visible status for every long action.
- Merge in a Web Worker, with progress and cancel.
- No silent data loss: confirm before delete, undo where possible.
- Diagnostics export (version, browser, last error, no document content) for support.

### 3.5 Accessibility and inclusion

- WCAG 2.2 AA. Keyboard-complete. Visible focus. Semantic controls.
- 4.5:1 text contrast, 3:1 for large text and UI borders.
- Screen-reader announcements for status changes.
- `prefers-reduced-motion`, `prefers-color-scheme`, 200 percent zoom, 320 px width.
- Localised date and number formatting, RTL-safe layout, no text baked into images.

### 3.6 Quality gates and evals

- Unit tests for every parser and for the merge engine, with golden files.
- A fixture corpus: 10 to 15 real-world DOCX files and 5 data files, including hostile ones.
- Playwright end-to-end on the full flow, with axe checks.
- A headless CLI (`legalmerge merge --template t.docx --data d.csv --out dir`) so a team can run
  the same engine in CI and diff output. This is the feature for users "with evals".
- A machine-readable run report (`merge-report.json`) with input hashes, output hashes, unresolved
  placeholders and rules, so a team "without evals" can check a batch in one file.

### 3.7 Delivery and operations

- CI on every push: typecheck, lint, unit, e2e, a11y, bundle budget.
- Immutable preview deploy per PR, production on tag.
- Security headers, CSP, no inline scripts except the theme bootstrap.
- Version shown in the UI, `CHANGELOG.md`, semver tag, rollback to the previous deploy.
- `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`, real `README.md`, issue templates.
- Support path: in-app "Report a problem" that attaches diagnostics only.

---

## 4. Target architecture

### 4.1 Shape

Keep the static, no-backend model. It is the product's main selling point and it is honest.
Do not add accounts, a database or an API in v1.

```
src/
  main.tsx                  bootstrap, error boundary, theme bootstrap
  app/
    App.tsx                 layout + step shell only
    routes.tsx              small hash router (/, /guide, /privacy)
  features/
    templates/              upload, list, rename, delete, preview, detection
    data/                   upload, sheet pick, header row, mapping, preview
    merge/                  configure, run, progress, results, download
  lib/
    docx/
      package.ts            read/write OOXML container (JSZip wrapper)
      text.ts               run-level text model, split-run repair, escaping
      merge.ts              pure: mergeDocument(parts, values, options) -> parts
      placeholders.ts       detection and normalisation
      validate.ts           is this a DOCX, which parts exist, part inventory
    data/
      csv.ts                RFC 4180 parser
      xlsx.ts               adapter over SheetJS, sheet and header selection
      dataset.ts            column model, row normalisation, limits
    storage/
      db.ts                 IndexedDB schema and migrations
      repositories.ts       templates, datasets, settings, jobs
      migrate.ts            legacy localStorage to IndexedDB, idempotent
    merge/
      engine.ts             orchestrates template + dataset -> outputs
      report.ts             merge-report.json builder
      naming.ts             pattern expansion, sanitisation, collision suffixes
      worker.ts             worker entry
      client.ts             typed worker client with progress + cancel
    security/
      headers.ts            header values kept in sync with vercel.json
      no-network.test.ts    guard test
    errors.ts               AppError codes, user messages
    logger.ts               ring buffer of redacted events
  components/
    ui/                     Button, Card, Dialog, Toast, Field, Progress, Table
  styles/
    tokens.css              semantic design tokens, light and dark
    app.css                 Tailwind import + base
tests/
  unit/                     vitest
  e2e/                      playwright
fixtures/
  templates/                .docx corpus
  data/                     .csv, .tsv, .xlsx
  golden/                   expected output hashes and extracted text
packages/
  cli/                      Node wrapper around lib/docx and lib/data
```

Rule for the refactor: move code, do not rewrite behavior that already works. The UI look is
fine. The engine and the parsers are replaced.

### 4.2 Merge engine contract

```ts
type MergeOptions = {
  missing: 'keep' | 'blank' | 'error';
  normalizeHeaderCase: boolean;
  mapping: Record<string, string>;      // placeholder -> column
  stripUnresolvedRuns: boolean;
  deterministic: boolean;
};

type MergeIssue = {
  code: 'UNRESOLVED_PLACEHOLDER' | 'SPLIT_RUN_REPAIRED' | 'EMPTY_VALUE' | 'INVALID_XML_CHAR';
  part: string;
  placeholder?: string;
  row?: number;
  detail?: string;
};

type MergeOutput = {
  fileName: string;
  bytes: Uint8Array;
  sha256: string;
  issues: MergeIssue[];
};

mergeRows(template: Uint8Array, rows: Row[], options: MergeOptions): Promise<MergeOutput[]>
```

Algorithm for the hard part, in order:

1. Load the zip once. Keep an entry map of name to `Uint8Array`.
2. Part inventory: `word/document.xml`, `word/header*.xml`, `word/footer*.xml`,
   `word/footnotes.xml`, `word/endnotes.xml`. Merge each.
3. For each part, parse into runs. A placeholder may span several `<w:t>` nodes. Build a text
   projection over the part, map indices back to the nodes, and rewrite only the covered nodes:
   value into the first, empty the rest. Copy the `w:rPr` of the first node so formatting is
   stable.
4. Escape `& < > "` in values. Add `xml:space="preserve"` when the value has edge spaces.
   Reject control characters that XML 1.0 forbids, and report `INVALID_XML_CHAR`.
5. Decide tracked-change behaviour and document it: text in `w:del` is not merged; text inside
   `w:ins` is merged.
6. Rebuild the zip per row from the cached entries. Only merged parts are re-serialised, so
   images and styles are copied as-is. Use `DEFLATE` level 6 and a fixed entry order for
   deterministic output.
7. Naming: expand the pattern, sanitise per OS rules, collapse repeats, cut at 120 chars, add
   `-2`, `-3` on collisions, always end in `.docx`.

Unit tests for this module are the acceptance gate for the whole project.

### 4.3 Storage schema

IndexedDB database `legalmerge`, version 1:

| Store       | Key   | Value                                                                                                               |
| ----------- | ----- | ------------------------------------------------------------------------------------------------------------------- |
| `templates` | `id`  | `{ id, name, fileName, bytes: Blob, sha256, sizeBytes, placeholders: string[], note, createdAt, updatedAt }`        |
| `datasets`  | `id`  | `{ id, name, sourceName, format, columns: string[], rowCount, rows: Blob (JSON), sheetName, headerRow, createdAt }` |
| `settings`  | `key` | `{ key, value }`                                                                                                    |
| `jobs`      | `id`  | `{ id, templateId, datasetId, options, status, counts, report, createdAt }`                                         |

`jobs` holds metadata only, never document bytes. Results live in memory and are cleared on
leave, with an optional "keep last batch" that stores the ZIP blob.

Legacy migration (`migrate.ts`): read `legalmerge_templates` and `legalmerge_datafiles`, decode,
write to IndexedDB, then delete the legacy keys. Idempotent, and the result is shown in a
one-time banner.

### 4.4 Error model

```ts
type AppErrorCode =
  | 'FILE_TYPE_UNSUPPORTED'
  | 'DOCX_INVALID'
  | 'DOCX_NO_BODY'
  | 'DATA_UNREADABLE'
  | 'DATA_NO_HEADER'
  | 'DATA_TOO_MANY_ROWS'
  | 'PLACEHOLDER_UNRESOLVED'
  | 'STORAGE_QUOTA'
  | 'STORAGE_BLOCKED'
  | 'MERGE_FAILED'
  | 'MERGE_CANCELLED'
  | 'DOWNLOAD_FAILED';
```

Every `AppError` carries `code`, `message` (one sentence, plain English), `hint` (what to do
next) and `detail` (for the diagnostics log only). One `<Toast>` region, one `aria-live`
announcement, one log entry per error.

---

## 5. Implementation plan

Estimates are for one experienced developer, including tests. Phases 0 to 2 are the critical
path; the rest can overlap.

### Phase 0: Guardrails (0.5 day)

1. Add `lint`, `format`, `test`, `test:e2e`, `typecheck` scripts. Replace `build` with
   `tsc --noEmit && vite build` (already correct, keep it).
2. Add ESLint 9 flat config with `typescript-eslint`, `react-hooks`, `jsx-a11y`, and Prettier.
3. Add `.github/workflows/ci.yml`: install from lockfile with `npm ci`, then typecheck, lint,
   unit tests, build. Required for merge.
4. Add `ErrorBoundary` in `main.tsx` and a crash screen with a "copy diagnostics" button.
5. Delete dead code: `useRef` import, `templateIds`, `css.darkMode` in `vite.config.ts`.
6. Fix `README.md` (product, stack, commands, privacy, plan link) and `package.json` metadata:
   description, licence, repository, `engines.node >= 20`.

Acceptance: CI green on a fresh clone; `npm run lint` clean; the app still builds.

### Phase 1: Merge engine (4 to 6 days) — the fix that matters

1. Create `lib/docx/package.ts`: load, list entries, read part, rebuild with cached entries.
   Reject non-zip and zip-without-`word/document.xml` with `DOCX_INVALID`.
2. Create `lib/docx/text.ts`: run segmentation, text projection, index mapping, escaping,
   `xml:space` handling, control-character filtering.
3. Create `lib/docx/merge.ts` and `lib/docx/placeholders.ts`. Detection must scan all merged
   parts and repair split runs before matching, so `Guide` and merge agree.
4. Add `lib/merge/naming.ts` with defaults: pattern `{{Name}}` if a `Name` or `Client` column
   exists, else `Document_{{Index}}`. Sanitise, cap length, de-duplicate with `-2`.
5. Add `lib/merge/report.ts`: `merge-report.json` with `appVersion`, `algorithmVersion`,
   `templateSha256`, `datasetSha256`, `rowCount`, and per output `fileName`, `sha256`,
   `issues[]`.
6. Add `lib/merge/worker.ts` and `client.ts`. Progress messages every 25 rows, cancel flag,
   transferable buffers.
7. Add `lib/docx/validate.ts`: part inventory shown before merge ("body, 2 headers, 1 footer").

Acceptance (all must pass):

- `fixtures/templates/basic.docx` + 3 rows yields 3 files whose extracted text contains the row
  values.
- Header and footer placeholders are merged.
- A template with a split placeholder is merged and reported as `SPLIT_RUN_REPAIRED`.
- Output opens in Word, LibreOffice and Google Docs with no repair prompt (manual, recorded).
- `ins`/`del` behaviour matches the documented rule.
- Every `missing` mode has a test.
- Values with `&`, `<`, `"`, newline and 300 non-ASCII characters round-trip.
- 1,000-row run does not block the UI and reports progress.

### Phase 2: Data ingestion (2 to 3 days)

1. Replace `parseCSV` with an RFC 4180 parser (Papaparse) behind `lib/data/csv.ts`.
   Detect delimiter, handle BOM, CRLF, quotes, embedded newlines, ragged rows.
2. Replace `parseXLSX` with SheetJS in `lib/data/xlsx.ts`. Shared strings, inline strings,
   cached formula values, dates as ISO strings, sheet picker, header-row picker.
3. Add `lib/data/dataset.ts`: trim headers, dedupe header names, count rows, skip fully empty
   rows, cap at 2,000 rows with `DATA_TOO_MANY_ROWS` and an override.
4. Add `lib/data/mapping.ts`: case-insensitive, space/underscore-insensitive auto-map, with a
   manual override table.
5. Add a preview table (first 20 rows, virtualised) and a column stats panel (empty cells).

Acceptance: the Excel export of a 500-row sheet with accented names, dates and one column of
quoted commas merges correctly; a UTF-16 CSV loads; a CSV with a BOM loads; a file with no
header fails with `DATA_NO_HEADER`, not a silent empty merge.

### Phase 3: Storage and data lifecycle (2 to 3 days)

1. Add `lib/storage/db.ts` and `repositories.ts` with IndexedDB (use `idb`), Blob storage.
2. Rewrite save/load paths in `App`. Remove base64 from `localStorage`. Keep the base64 helper
   only for reading legacy data.
3. Add `migrate.ts` and the one-time banner.
4. Handle `QuotaExceededError` and blocked storage with `STORAGE_QUOTA` / `STORAGE_BLOCKED`,
   plus "export and delete" guidance.
5. Add per-item rename, delete with a confirm dialog, and undo (5 s toast) for delete.
6. Add "Delete all data" in a settings dialog, and a "session only" switch that skips writes.
7. Add export of a saved data set to CSV and of a template to its original file.

Acceptance: 20 templates and 5 data sets persist across reload; a forced quota failure shows a
clear message and does not corrupt existing data; legacy keys migrate once and are removed;
"delete all" leaves a clean profile.

### Phase 4: Workflow for both audiences (3 to 4 days)

1. **Preflight report** before merge: template parts, placeholders found, matched, unmatched,
   extra columns, empty values per placeholder, duplicate names. Rendered as a list of
   green/amber/red items with counts and a "proceed anyway" rule: red blocks, amber asks.
2. **Result list** with search, per-document inline preview (extracted text), and issues per row.
3. **Download options**: individual, ZIP, and ZIP plus `merge-report.json`. CSV summary option.
4. **CLI** in `packages/cli` for CI use: same engine, exit code 1 on unresolved placeholders
   when `--strict`. `--report` writes JSON. This is the "with evals" path.
5. **Sample project** button that loads a bundled template and 3 rows, so a new user sees a
   correct result in 10 seconds.
6. Empty states with concrete next steps, and a first-run checklist.

Acceptance: a first-time user completes the flow without reading the guide and gets 3 correct
documents; a CI user runs the CLI twice and gets identical hashes; an amber preflight
(unmatched placeholder) still allows merge with a recorded warning.

### Phase 5: Accessibility and design system (2 to 3 days)

1. Add `styles/tokens.css`: `--bg`, `--surface`, `--surface-2`, `--text`, `--text-muted`,
   `--border`, `--accent`, `--accent-text`, `--danger`. Map them in `@theme` so utilities read
   tokens. Delete the `.dark .bg-white`-style overrides in `app.css`.
2. Theme: tri-state `system | light | dark`, `matchMedia` listener, and an inline bootstrap
   script in `index.html` to avoid a flash. Replace hard-coded `bg-[#f5f5f7]`.
3. Convert every clickable `div` to `button`; add `aria-current="step"` for the progress,
   `aria-label` for icon-only buttons, `aria-live` for status text.
4. Dialog component: `role="dialog"`, `aria-modal`, labelled by its title, focus trap, Escape,
   focus return. Use it for edit and confirm.
5. Remove the `outline: none` rule; add `:focus-visible` rings. Raise muted text to at least
   `gray-600` on light and `gray-300` on dark. Check every pair with a contrast tool.
6. Add landmarks (`header`, `main`, `footer`), a skip link, and reduced-motion rules for the
   existing animations.
7. Layout: verify 320 px to 1440 px, 200 percent zoom, no horizontal scroll except inside the
   data table.

Acceptance: axe reports zero violations on home, guide, dialog and results; full keyboard run
from upload to download; every control reachable and labelled; both themes pass contrast; no
flash on load.

### Phase 6: Security and privacy hardening (1.5 to 2 days)

1. `vercel.json` headers: `Content-Security-Policy` (no inline script except the theme
   bootstrap via hash or nonce, `connect-src 'self'`, `img-src 'self' data:`),
   `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `Permissions-Policy`,
   `Strict-Transport-Security`, `X-Frame-Options: DENY`, cautious `Cross-Origin-Opener-Policy`.
2. Add `lib/security/no-network.test.ts` that fails on any `fetch`, `XMLHttpRequest`, `sendBeacon`
   or WebSocket use in `src`, with the honest exception list (none today).
3. Add a strict import guard: no remote fonts, no CDN, no analytics.
4. `npm audit` in CI, `npm ci` from lockfile, `overrides` where a transitive fix is needed.
   Document the policy for dependency updates.
5. Add CSP failure reporting to the console only, no external endpoint.
6. Add a "Privacy" page: what is stored, where, how to delete it, what is never sent. Reword the
   footer claim to "All processing stays in this browser tab" if any future feature sends data.

Acceptance: CSP passes with no violations in the console on the full flow; the guard test fails
when a `fetch` is added; headers verified with `curl -I` on a preview deploy.

### Phase 7: Quality gates, evals and fixtures (3 to 4 days)

1. Vitest units for `docx/*`, `data/*`, `merge/*`, `naming`, `report`. Target 85 percent lines in
   `lib/`.
2. Fixture corpus in `fixtures/`: plain letter, header/footer case number, table, text box,
   split placeholder, tracked changes, RTL paragraph, 40-page document, corrupt zip, `.doc`
   renamed to `.docx`, zero-byte file, zip bomb guard. Data: 1 row, 500 rows, quoted commas,
   UTF-16, BOM, empty header, duplicate headers, dates, currency, 2,000 rows.
3. Golden tests: store expected `sha256` per fixture in `fixtures/golden/manifest.json` and
   extracted text snapshots. Regenerate only with an explicit script and a reviewable diff.
4. Playwright: full happy path, missing placeholder, cancel mid-merge, quota error (mocked),
   reload persistence, dark mode, keyboard-only flow. Axe on each page.
5. Perf test: 500 rows x 60 kB template under 6 s on a laptop profile; report the number in CI
   logs. Bundle budget: 300 kB gzip initial, enforced by a size check.
6. Add `docs/EVALS.md`: how a team runs the engine in CI, how to read `merge-report.json`, how to
   diff two runs, and the compatibility matrix.

Acceptance: CI fails if a fixture hash changes; the a11y test fails when a label is removed; the
CLI is exercised in CI against the fixtures.

### Phase 8: Delivery, docs and launch (2 to 3 days)

1. Vercel project settings: production branch `main`, preview per PR, Node 20, build
   `npm run build`, output `dist`. Keep the SPA rewrite only for real routes.
2. Version stamp: `__APP_VERSION__` from `package.json` shown in the footer and in the report.
3. `CHANGELOG.md` (Keep a Changelog), semver tags, a release checklist in `docs/RELEASE.md`.
4. `LICENSE` (choose with the owner: MIT or proprietary), `SECURITY.md` with a contact and a
   7-day acknowledgement, `CONTRIBUTING.md`.
5. SEO and sharing: description, canonical, OG/Twitter tags, 1200x630 OG image, `robots.txt`,
   `sitemap.xml`. Analytics: none. If wanted later, privacy-friendly and opt-in only.
6. Support: "Report a problem" link to GitHub issues with a prefilled template, plus a
   diagnostics download (version, user agent, last 50 redacted log events, no file content).
7. Update `Guide.tsx` and `docs/` to match tested behavior, add the limits table and the
   compatibility matrix. Add a short "known limits" section.
8. Launch checklist and a 30-minute smoke test on production, in a fresh browser with a real
   `.docx` and a real `.xlsx`.

Acceptance: production preview passes the smoke test; a tagged release can be rolled back to
the previous deploy in one action; the guide has no statement that the tests do not support.

### Optional Phase 9 (post v1.0, only if asked)

- Native Word `MERGEFIELD` support alongside `{{...}}`.
- Conditional blocks `{{#if Field}}...{{/if}}` and `{{#each}}`, with a safe, non-eval parser.
- PDF output via a client-side converter (accept the bundle cost, or do it server-side and drop
  the no-backend claim).
- Shared template library. This needs a backend and accounts (Convex fits the existing
  guidelines), and a new privacy statement. Do not add it quietly.
- PWA install and offline cache.
- i18n: UI strings, number and date formats, RTL.

---

## 6. Sequencing and effort

| Phase     | Work                        | Days      | Depends on |
| --------- | --------------------------- | --------- | ---------- |
| 0         | Guardrails                  | 0.5       | —          |
| 1         | Merge engine                | 4-6       | 0          |
| 2         | Data ingestion              | 2-3       | 0          |
| 3         | Storage and lifecycle       | 2-3       | 0          |
| 4         | Workflow and CLI            | 3-4       | 1,2,3      |
| 5         | Accessibility and tokens    | 2-3       | 0          |
| 6         | Security headers and guards | 1.5-2     | 0          |
| 7         | Evals and fixtures          | 3-4       | 1,2,4      |
| 8         | Delivery and launch         | 2-3       | all        |
| **Total** |                             | **20-27** |            |

Milestones:

- **M1, honest tool (day 7):** phases 0, 1. Merge works, tested, reported. The guide is corrected
  or marked beta.
- **M2, usable tool (day 13):** phases 2, 3. Real Excel, real storage, no silent failures.
- **M3, trustworthy tool (day 20):** phases 4 to 6. Preflight, CLI, a11y, CSP.
- **M4, v1.0 (day 25):** phases 7, 8. Golden files, e2e, docs, release.

Quick wins for the first 48 hours, if a full phase cannot start today:

1. Disable the Generate button or show a "beta: merge not yet reliable" banner until Phase 1
   lands. Shipping a no-op merge is worse than shipping nothing.
2. Add the error boundary and visible error messages (defects 10, 6).
3. Fix the filename fallback (defect 7) and collision suffixes (defect 8).
4. Confirm before delete (defect 9).
5. Fix the dark-mode contrast inversion and remove `outline: none` (defects 13, 14).
6. Correct `README.md` and the false claims in `Guide.tsx` (defect 12).

---

## 7. Test and eval strategy in detail

**Unit (Vitest, jsdom not needed for lib).** Pure functions only. No DOM, no network, no clock.
`now` and hashing injected so tests are deterministic.

**Golden files.** `fixtures/templates` paired with `fixtures/data`. Each pair has an expected
`manifest.json` with output names and `sha256` of each document, plus a text-extraction snapshot
for human review. A hash change means either a bug or an intended change; both need a diff.
This is the mechanism that protects users "with evals": the same corpus can be run against the
hosted app and against the CLI.

**Compatibility matrix (manual, per release).** Word 365 Windows, Word 365 Mac, Word 2019,
LibreOffice 24, Google Docs upload, Pages import. Columns: opens, text correct, formatting
kept, header merged. Record results in `docs/COMPATIBILITY.md`. Any "repair" prompt is a
release blocker.

**Property tests.** For random values from a hostile alphabet (control chars, emoji, RTL,
combining marks, 1 MB string), merge then extract then assert the value is present exactly once.

**Fuzzing.** Mutate a valid DOCX at byte level, expect `DOCX_INVALID` or success, never a hang
or an unhandled rejection. Cap zip entry count and total uncompressed size to stop zip bombs.

**Accessibility.** axe-core in Playwright on all pages and the dialog, plus one manual
screen-reader pass (VoiceOver or NVDA) per release.

**Performance.** Fixed fixture, measured in CI: 1 row, 100 rows, 500 rows. Fail if 500 rows
exceeds 6 s or if the main thread is blocked longer than 100 ms.

**Privacy.** Guard test for network APIs; a Playwright assertion that
`page.on('request')` sees no external host during a full run.

---

## 8. Risks and open questions

| Risk                                                                     | Impact                   | Mitigation                                                                                          |
| ------------------------------------------------------------------------ | ------------------------ | --------------------------------------------------------------------------------------------------- |
| OOXML merge is harder than expected (fields, content controls, altChunk) | Schedule slip in Phase 1 | Time-box to the part matrix in 4.2; report unsupported constructs in preflight instead of guessing  |
| Picking a parser library adds supply-chain and bundle weight             | Security review, size    | Pin versions, run `npm audit`, dynamic-import SheetJS only on `.xlsx`, check bundle budget          |
| `localStorage` users lose data during the IndexedDB move                 | Trust                    | Idempotent migration that keeps legacy keys until a verified read-back                              |
| Big batches exhaust memory (results held as `Uint8Array`)                | Crash                    | Stream ZIP generation, cap in-memory results, offer "generate and download in chunks"               |
| False privacy claims create legal exposure                               | Reputation               | Test the claim, state it precisely, add the privacy page                                            |
| The owner wants a backend later (sharing, teams)                         | Architecture churn       | Keep the engine pure and portable; add the backend as a separate phase with a new privacy statement |

Open questions for the owner:

1. Licence: MIT or proprietary? The plan needs one to add `LICENSE`.
2. Is `.xlsx` a must-have for v1, or can it ship after the merge fix? It changes the schedule.
3. Should the app support native Word `MERGEFIELD` fields, or stay with `{{...}}` only?
4. Is 2,000 rows the right cap, or is there a known worst case (barristers' chambers, court
   lists, bulk notices)?
5. Does any user need an audit trail that survives the browser (a downloadable signed report),
   or is `merge-report.json` enough?

---

## 9. Definition of done for v1.0

- Merge is correct for every construct in 4.2, proven by golden fixtures.
- Real `.csv`, `.tsv` and `.xlsx` load, preview and merge; failures are explicit.
- Storage is IndexedDB with migration, quota handling and "delete all".
- Every failure shows one plain-English message with a next step.
- WCAG 2.2 AA verified by axe plus one manual run; both themes pass contrast.
- CSP and headers verified on the deployed URL; the no-network test is green.
- CI enforces typecheck, lint, unit, e2e, a11y and bundle budget.
- CLI and `merge-report.json` documented in `docs/EVALS.md`.
- `README`, guide, changelog, licence, security policy and compatibility matrix are current.
- A tagged release can be rolled back in one action, and the smoke test is recorded.
