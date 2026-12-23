# Changelog

All notable changes to LegalMerge are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
The project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- Pin Vitest and V8 coverage to 4.1.12 and esbuild to 0.28.2. Audit development dependencies on pull requests.
- Honour disconnected columns and case-insensitive overrides in documents and names.
- Use current preflight for keyboard generation and retain both mapped repeat sources in reports.
- Apply confirmed deletion and undo to the correct stored version across session changes.

### Changed

- Visual and layout refresh across every page. The background is quieter, corners and shadows are
  softer, and panels use a calmer surface. The page measure is now capped at 1080px, so content
  stays centered and easy to scan. The first-run checklist now sits below the task card, so the
  upload area is visible on the first screen. The large hero is shown only on step 1. Step 2 and
  step 3 headings are now the page main heading. Privacy is a single readable column inside a
  narrower centered measure. The mobile guide has a compact horizontal contents row, horizontally
  scrollable tables and a Back to top link. The Privacy and Guide footers also have a Back to top
  link.

### Added

- Native Word `MERGEFIELD` fields work next to `{{Name}}` placeholders. Simple fields
  (`w:fldSimple`) and complex fields (begin, code, separate, result, end) in one paragraph are
  filled like placeholders, keep the result run formatting, and are recorded in the source trace.
  Field switches such as `\* MERGEFORMAT` are ignored. The preflight lists the fields under a
  green check. Fields that span paragraphs, hold another field or have no readable name stay
  unchanged and get an amber `health-fields` warning.
- Template health check before merge. The preflight flags tracked changes, comments, content
  controls, unsupported Word MERGEFIELD fields, editing restrictions, macros and embedded objects
  or active content. Each finding shows what the merge does and is an amber warning. The merge can still
  run, and the warnings go into `merge-report.json`.
- `merge-report.json` now has a `digest`: SHA-256 over the sorted-key, no-whitespace report JSON,
  without `digest` or `signature` fields. A change to any report field changes the digest.
- `legalmerge verify --report <file.json> --zip <file.zip>` checks the report digest and every
  document size and SHA-256 hash in the ZIP. It exits 1 on a mismatch, a missing file, an extra
  file, an invalid report or an unsafe ZIP.
- Source trace for each output in `merge-report.json`: `outputs[].trace` lists the row, source
  column and placeholder for each value, without cell text. `summary.valuesChecked` counts the
  traced values. The results view shows the same count.
- Template packs: **Export pack** writes a ZIP with `template.docx`, `pack.json` (name,
  version, licence, author, placeholder list and tests run) and `README.md`. **Import pack**
  reads a pack in the browser, checks the ZIP limits and entry names, the manifest and the
  placeholder list, and shows a preview before it saves the template. Only `template.docx` is
  saved; `sample.csv` and `README.md` are shown in the preview and not stored.
- Conditional blocks and repeat rows in Word templates: `{{#if Field}}...{{/if}}`,
  `{{#unless Field}}...{{/unless}}` and `{{#each Field}}...{{/each}}` with `{{.}}` for the
  current item and `{{@index}}` for its position. Blocks work inline in a paragraph, across
  paragraphs and across a table row, and can nest. A small tag parser runs no code. The
  preflight lists every branch with its row count and every repeat block with its item count
  per row. Block fields count as placeholders in mapping, packs and the CLI. Broken or
  conflicting block tags stop the template with `TEMPLATE_INVALID`. `algorithmVersion` is
  now `2`.
- Data rules check: a template or a template pack can hold a small JSON rule table that checks
  each data column before merge. Rule kinds are `required`, `date` (one of six fixed formats),
  `number` (optional `min` and `max`), `unique` and `pattern` (a bounded regular expression).
  Each rule has a `level`: `warn` asks first, `block` stops the merge. Rules are data only and
  run no code. **Edit template** has a field for the rule table, `pack.json` has an optional
  `rules` list, and the CLI has `--rules <file.json>`. The preflight shows a passes or fails
  count with failing row numbers. `merge-report.json` records every rule check in
  `preflight.rules`: kind, column, level, status, failure count and up to 20 failing row
  numbers. A rule naming a column that is not in the data fails with a message.
- Guided fill form: the review step lists placeholders with no column and mapped cells that are
  empty. Type a value, or pick a saved value from the column list. The entered values are used
  in the preflight check, the data preview and the merge, without a change to the saved data
  file. They stay in the tab memory only. **Clear entered values** removes them. The table
  lists up to 100 cells.
- Mask values toggle in the data preview and the result preview. It hides cell text, the result
  row summary values and the readable document text for screen sharing. It is off by default,
  stays in the tab memory only, and does not change file names, search, downloads, the merge or
  the merge report.

## [0.1.0] - 2026-12-15

First release.

### Added

- Client-side Word mail merge. Runs in a Web Worker with progress and a Cancel button.
- Placeholders in the document body, tables, text boxes, headers, footers, footnotes and
  endnotes. Placeholders that Word splits across runs are joined and merged.
- Partial tracked changes support: inserted text is merged, deleted text is left as it is.
  Right-to-left text and 40-page templates are supported.
- Data readers for `.csv`, `.tsv`, `.txt` (Papa Parse) and `.xlsx` / `.xlsm` (SheetJS, first
  worksheet). Quoted commas, quoted line breaks, BOMs, UTF-8, UTF-16 and Windows-1252 fallback
  work. Dates and currency use the Excel display format.
- Preflight check before each merge: template parts, placeholder and column matches, empty
  values, repeated file names, and manual column mapping.
- Output file name pattern with `{{Column}}`, `{{Index}}`, `{{RowNum}}`, sanitising, reserved
  name prefixes and duplicate suffixes.
- Saved templates and data files in IndexedDB, with migration from old `localStorage` keys,
  quota messages, delete confirm with 5-second undo, Delete all data, Session only mode, and
  template export.
- `merge-report.json` with template, dataset and output SHA-256 hashes, options, preflight
  warnings and issue counts.
- CLI (`packages/cli`) with `--template`, `--data`, `--out`, `--pattern`, `--missing`, `--map`,
  `--strict` and `--report`. Output is deterministic.
- Accessible UI with WCAG 2.2 AA axe checks, keyboard shortcuts, focus management, three theme
  choices (system, light, dark) and a plain error message with a next step for every failure.
- Security headers on Vercel and in local preview, a hashed inline theme script, a strict
  Content Security Policy, and a guard test that blocks network APIs and remote assets.
- Privacy page that explains what is stored, where, and how to delete it.
- Version stamp from `package.json` in the footer and in every merge report.
- Support links: a Report a problem link with a prefilled GitHub issue template, and a
  diagnostics download with the app version, browser name and the last 50 redacted app
  events. It holds no file content.
- SEO and sharing: description, canonical URL, Open Graph and Twitter tags, a 1200x630 share
  image, `robots.txt` and `sitemap.xml`. No analytics.
- Fixture corpus, golden hash manifest and text snapshots, Playwright flows and axe checks,
  a performance check (500 rows x 60 kB under 6 s), a 300 kB gzip initial bundle budget, and
  the CI gate.
- Documentation: `docs/EVALS.md`, `docs/RELEASE.md`, `docs/COMPATIBILITY.md`, `SECURITY.md`,
  `CONTRIBUTING.md` and the in-app guide.

### Security

- No network requests after the page loads. The app has no accounts and no backend.
- Dependency audit in CI fails on high or critical advisories in production dependencies.
- Untrusted `.docx` packages are checked for corrupt zips, renamed `.doc` files, zero-byte
  files, more than 20,000 zip entries and more than 200 MB total uncompressed size.

### Known limits

- `.doc` and PDF templates are not supported. Convert to `.docx` first.
- Legacy `.xls` workbooks are not supported. Save as `.xlsx` first.
- Native Word `MERGEFIELD` fields, conditional blocks and loops are not supported.
- Placeholders in Word comments are not replaced.
- The browser tests in CI run in Chromium only. Chrome, Edge, Firefox and Safari are the
  intended targets.
