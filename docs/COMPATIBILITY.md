# Compatibility and limits

This page shows what LegalMerge supports today and how it was checked. The test details are
in [EVALS.md](EVALS.md).

## Limits

| Item                | Limit                                                                                                                                                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Template file       | `.docx` only. `.doc` and PDF files are rejected with a message and the next step.                                                                                                                                          |
| Data file           | `.csv`, `.tsv`, `.txt`, `.xlsx` and `.xlsm`. First worksheet only. Legacy `.xls` is rejected.                                                                                                                              |
| Package size        | 20,000 zip entries and 200 MB total uncompressed size. Larger packages are rejected. The entry count, unsafe names and declared sizes are checked first, then each entry is read through a byte budget.                    |
| Verify ZIP          | 20,000 files and 200 MB total uncompressed size. Larger ZIPs are rejected. Report version 1.                                                                                                                               |
| Template pack       | `template.docx`, `pack.json`, optional `sample.csv` and `README.md` only. 20,000 entries and 200 MB uncompressed. `pack.json` version 1.                                                                                   |
| Template health     | Amber warnings for tracked changes, comments, content controls, unsupported Word MERGEFIELD fields, editing restrictions, macros and embedded objects. Warnings never block the merge.                                     |
| Data rules          | Optional JSON rule table per template, pack or `--rules` file. Up to 100 rules. Kinds: `required`, `date`, `number`, `unique`, `pattern`. Pattern up to 200 characters.                                                    |
| Rows                | No hard cap. The performance test covers 500 rows x 60 kB under 6 s. Corpus holds 2,000 rows.                                                                                                                              |
| Guided fill         | The review step lists up to 100 missing or empty cells. Entered values stay in the tab memory and are not saved. A pick list shows up to 50 saved values.                                                                  |
| Mask values         | Display only, off by default and not saved. Hides cell text in the data preview, the result row values and the readable document text. File names, search, downloads and the merge use the real values.                    |
| Placeholders        | `{{Name}}` plus native Word `MERGEFIELD` fields and `{{#if Field}}`, `{{#unless Field}}` and `{{#each Field}}` blocks. No nesting of blocks over the same paragraph range or table row. Fields must stay in one paragraph. |
| Missing column      | The placeholder stays as written. The report lists it as `UNRESOLVED_PLACEHOLDER`.                                                                                                                                         |
| Word comments       | Copied unchanged. Placeholders in comments are not replaced.                                                                                                                                                               |
| Output format       | `.docx` only. No PDF output.                                                                                                                                                                                               |
| Network             | None after the page loads. No accounts, analytics, cookies or third-party assets.                                                                                                                                          |
| Browser tests in CI | Chromium only. Chrome, Edge, Firefox and Safari are the intended targets.                                                                                                                                                  |

## Word template constructs

| Construct                                              | Status            | Checked by                                                                                                                   |
| ------------------------------------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Body paragraphs and runs                               | Supported         | `plain-letter.docx` golden pair                                                                                              |
| Tables                                                 | Supported         | `table.docx` golden pair                                                                                                     |
| Text boxes                                             | Supported         | `text-box.docx` golden pair                                                                                                  |
| Headers and footers                                    | Supported         | `header-footer-case.docx` golden pair                                                                                        |
| Placeholder split across runs                          | Supported         | `split-placeholder.docx` golden pair; `SPLIT_RUN_REPAIRED` issue                                                             |
| Tracked changes                                        | Partial by design | `tracked-changes.docx` golden pair. Deleted text is unchanged.                                                               |
| Right-to-left text                                     | Supported         | `rtl.docx` golden pair                                                                                                       |
| Long document (40 pages)                               | Supported         | `long-40-pages.docx` golden pair                                                                                             |
| Footnotes and endnotes                                 | Supported         | Unit tests. No dedicated golden fixture.                                                                                     |
| Images, styles, numbering, themes, media               | Supported         | Copied unchanged. Package stays valid in the golden tests.                                                                   |
| Comments                                               | Not merged        | Copied unchanged; preflight gives `health-comments`.                                                                         |
| Content controls                                       | Partial by design | Plain text is merged. Copied unchanged; preflight gives `health-controls`.                                                   |
| Editing restrictions                                   | Copied unchanged  | Preflight gives `health-protected`.                                                                                          |
| Macros and active content                              | Not run           | Copied unchanged; preflight gives `health-macros`.                                                                           |
| Embedded objects, charts and SmartArt                  | Copied unchanged  | Preflight gives `health-embedded`; placeholders inside are not replaced.                                                     |
| Native Word `MERGEFIELD` fields                        | Supported         | Simple and complex fields in one paragraph. Switches are ignored. `fields.test.ts`; unsupported fields give `health-fields`. |
| Conditional blocks and repeat rows                     | Supported         | `blocks.test.ts`, `blocks-merge.test.ts`; inline, paragraph and table row blocks, nesting                                    |
| Corrupt zip, `.doc` renamed to `.docx`, zero-byte file | Rejected          | `DOCX_INVALID`; fixture tests                                                                                                |
| Zip bomb or very large package                         | Rejected          | `DOCX_TOO_LARGE`; `zip-bomb.docx` fixture                                                                                    |

## Template health check

Before merge, the preflight inspects the template package and shows one amber warning for each
feature below. Warnings never block the merge. They are written to `merge-report.json` under
`preflight.warnings` and printed by the CLI. A clean template has no health rows.

| Warning id         | Finding                | What the merge does                                                                                                                                     |
| ------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `health-tracked`   | Tracked changes        | Inserted text is merged. Deleted text stays as it is and is not merged. Accept or reject changes in Word first.                                         |
| `health-comments`  | Comments               | Comments are copied unchanged. Placeholders in comments are not replaced.                                                                               |
| `health-controls`  | Content controls       | Plain text inside a content control is merged. Data-bound, check-box, date or repeating controls are copied unchanged and can reset in Word.            |
| `health-fields`    | Unsupported MERGEFIELD | The field spans paragraphs, holds another field, or has no readable name. Replace it with a `{{Name}}` placeholder or put the field in one paragraph.   |
| `health-protected` | Editing restrictions   | `w:documentProtection` and `w:writeProtection` settings stay in every output file. Remove the protection in Word first if you need to edit the results. |
| `health-macros`    | Macros                 | Macro parts and macro-enabled content types are not run, but they stay in each output file. Save a copy without macros in Word first.                   |
| `health-embedded`  | Embedded objects       | Embedded files, charts, SmartArt, ActiveX, `altChunk` and linked objects are copied unchanged. Placeholders inside them are not replaced.               |

The scan reads the package entries and the mergeable XML parts. It flags a finding once, in the
order above. `src/lib/docx/health.test.ts` covers each finding, and `preflight.test.ts` checks
that the warnings are recorded in the report.

## Blocks and repeat rows

Block tags extend the placeholder syntax. The parser is a small tag scanner. It uses no `eval`
and no `new Function`.

| Tag                               | Effect                                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `{{#if Field}}...{{/if}}`         | Keeps the content when the value is not empty and not `false`, `no` or `0` (any letter case).                |
| `{{#unless Field}}...{{/unless}}` | Keeps the content when the value is empty, `false`, `no` or `0`.                                             |
| `{{#each Field}}...{{/each}}`     | Repeats the content for each item in the value. Items split on `;` or a line break; empty items are dropped. |
| `{{.}}`                           | Inside an each block: the current item. Traced with the repeat column.                                       |
| `{{@index}}`                      | Inside an each block: the position, from 1. Traced with no column.                                           |

Rules:

- A block whose tags are in the same paragraph is inline. Otherwise the block covers the
  paragraphs or the table row between its tags. A tag-only paragraph outside a table cell is
  removed when the block is kept. Paragraphs inside a table cell stay, so the cell stays valid.
- Nested blocks must sit strictly inside the outer block's paragraph range or row. Two blocks
  that cover the same paragraph range or table row are rejected with `TEMPLATE_INVALID`.
- A broken tag pair, an unknown directive, a block tag with no field or `{{.}}` / `{{@index}}`
  outside an each block stops the template with `TEMPLATE_INVALID`.
- A missing column follows the `missing` rule: `keep` shows the block once, `blank` treats the
  value as empty, and `error` stops the merge. An empty value hides an `if` block and shows an
  `unless` block.
- Block fields count as data names in the preflight mapping, the pack placeholder list and the
  `--map` check. The preflight lists each branch with the number of rows that show it, and
  each repeat block with its item count per row (the visible list stops at 20 rows; the report
  object holds every row count).
- A value from an each item is merged like any other value. Braces inside it are not read as
  placeholders. A repeated value is traced once per row as `.` with the repeat column.

## Template packs

A template pack is a ZIP that shares one tested template. It holds `template.docx` and
`pack.json`, and may hold `sample.csv` and `README.md`. Any other entry is rejected.

| Rule                | Behaviour                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ZIP limits          | 20,000 entries and 200 MB total uncompressed size. Larger packs are rejected with `PACK_TOO_LARGE`.                                                                                              |
| Entry names         | Only the four names above at the top level. Absolute paths, backslashes, control characters, `..` and a name JSZip renamed (`unsafeOriginalName`) are rejected.                                  |
| File caps           | `pack.json` up to 64 KB, `README.md` up to 256 KB and `sample.csv` up to 5 MB.                                                                                                                   |
| `pack.json` version | Must be `packVersion: 1`. The fields `name`, `version`, `licence`, `author`, `placeholders` and `testsRun` are required. `rules` is optional.                                                    |
| Placeholders        | The list in `pack.json` must match the data names in `template.docx`: placeholders and block fields. Letter case and order do not matter. Closing tags, `{{.}}` and `{{@index}}` are not listed. |
| Template            | Checked with the same `.docx` validation as an upload. A corrupt or renamed file is rejected.                                                                                                    |
| Sample data         | `sample.csv` must parse as a data file. The preview shows its columns and row count. It is not saved.                                                                                            |
| Import              | The app shows a preview first. Only `template.docx` and the rule table from `pack.json` are saved, as a template in IndexedDB.                                                                   |

`src/lib/packs/pack.test.ts` covers the rules above, and `tests/e2e/pack.spec.ts` covers the
preview, save and export flows in the browser.

## Data rules

A data rule table checks each data column before the merge. It is plain JSON data and runs no
code. A template holds its table through **Edit template** (and saves it with the template),
a pack holds it in `pack.json` under the optional `rules` list, and the CLI reads it with
`--rules <file.json>`.

| Kind       | Pass rule                                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `required` | The trimmed value is not empty.                                                                                                                                        |
| `date`     | A real calendar date in one of `YYYY-MM-DD`, `YYYY/MM/DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, `DD-MM-YYYY`, `DD.MM.YYYY`. Empty cells pass.                                   |
| `number`   | A plain decimal number inside the inclusive `min` and `max` bounds (either optional). Empty cells pass.                                                                |
| `unique`   | No earlier row has the same trimmed value. Empty cells pass.                                                                                                           |
| `pattern`  | The trimmed value matches the regular expression as written. Empty cells pass. At most 200 characters; no repeat of a group that has a repeat or overlapping branches. |

Rules:

- Each rule has `kind`, `column` and an optional `level` of `warn` (default) or `block`. `column`
  matches with no regard to case, spaces or underscores.
- A failed `warn` rule is an amber preflight warning. The merge can go ahead and the warning is
  in the report.
- A failed `block` rule is red. The app shows why and the CLI exits 1 before it writes files.
- A rule whose column is not in the data fails with a message. No rule runs code.
- The preflight lists the failed rules with the count and up to 20 failing row numbers.
  `merge-report.json` records every rule check, passed or failed, in `preflight.rules`.
- A bad rule table is rejected with `RULE_INVALID`, or `PACK_INVALID` inside `pack.json`.

## Guided fill form

Before the merge, the review step lists placeholders with no column and cells that are empty in
a mapped column. For each cell, type a value or pick a saved value from the column's list (up to
50 distinct values).

- Entered values are applied to a copy of the rows. The preflight check, the data preview and
  the merge use the same copy. The saved data file does not change.
- Entered values stay in the memory of the tab only. They are not written to IndexedDB or
  `localStorage`. A reload, a closed tab or **Clear entered values** removes them. They apply
  only to the data file that you entered them for.
- The table lists up to 100 cells (`MAX_FILL_ITEMS`). When more cells are missing or empty, the
  panel says how many are not listed. Edit the data file for a large batch.
- Two placeholders on the same column share one cell. A value entered for a placeholder with no
  column is added to the row under the placeholder name.

`src/lib/data/fill.test.ts` covers the fill items, the applied rows, the pick list and the limits.

## Mask values

The data preview (review step) and the result preview (download step) have a **Mask values**
toggle. It is off by default and stays in the tab memory only.

- In the data preview, a non-empty cell shows `••••••` instead of its text. Empty cells still
  show `empty`.
- In the result preview, each non-empty value in the row summary is replaced by `••••••`, and the
  readable document text is replaced by a short hidden message.
- File names, the search box, downloads and the merge use the real values. Turn the toggle off
  to see the text again.
- The toggle does not change the saved data file or the merge report.

`src/lib/data/mask.test.ts` covers the mask text, the row summary and the document text helper.

## Data inputs

| Input                        | Status        | Checked by                                                      |
| ---------------------------- | ------------- | --------------------------------------------------------------- |
| `.csv`, `.tsv`, `.txt`       | Supported     | `clients.csv`, `quoted-commas.csv`, `bom.csv`, `utf16.csv`      |
| Text encoding                | Supported     | UTF-8, UTF-8 BOM, UTF-16LE/BE with BOM, Windows-1252 fallback   |
| Column names                 | Supported     | `duplicate-headers.csv`; case, space and underscore are ignored |
| Empty header or no data rows | Rejected      | `empty-header.csv`; `DATA_INVALID` and `DATA_NO_ROWS`           |
| `.xlsx`, `.xlsm`             | Supported     | First sheet; `dates-currency.xlsx`                              |
| Legacy binary `.xls`         | Not supported | Message asks the user to save as `.xlsx`                        |

## Manual app check per release

The automated tests write `.docx` packages and check their XML and text. They do not open
files in a word processor. Record the manual check for each release in the table below. A
"repair" prompt in Word or LibreOffice is a release blocker.

| App                | Opens        | Text correct | Formatting kept | Header and footer merged | Release checked |
| ------------------ | ------------ | ------------ | --------------- | ------------------------ | --------------- |
| Word 365 Windows   | Not recorded | Not recorded | Not recorded    | Not recorded             | —               |
| Word 365 Mac       | Not recorded | Not recorded | Not recorded    | Not recorded             | —               |
| Word 2019          | Not recorded | Not recorded | Not recorded    | Not recorded             | —               |
| LibreOffice 24     | Not recorded | Not recorded | Not recorded    | Not recorded             | —               |
| Google Docs upload | Not recorded | Not recorded | Not recorded    | Not recorded             | —               |
| Pages import       | Not recorded | Not recorded | Not recorded    | Not recorded             | —               |

Update a row only after you open the merged files in that app. Put the release version in the
last column, for example `0.1.0`.

### Mapping and saved files

Choosing **No column** suppresses fallback to a same-named value, including case variants.
An explicit manual fill supplies only that field. If another placeholder explicitly uses the
original column it can still show the original value. This control is not redaction.
Inspect all generated parts and filenames. Source-column rules do not certify every rendered
field. Previously generated files are unchanged. Regenerate and compare affected batches.

New saves and edits in session mode last until reload. Confirmed deletion applies to a saved
original even if the switch was changed. Undo restores the original on disk and the tab
version on screen. Use one tab for changes to a given record.
