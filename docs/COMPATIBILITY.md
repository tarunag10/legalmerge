# Compatibility and limits

This page shows what LegalMerge supports today and how it was checked. The test details are
in [EVALS.md](EVALS.md).

## Limits

| Item                | Limit                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Template file       | `.docx` only. `.doc` and PDF files are rejected with a message and the next step.                                                        |
| Data file           | `.csv`, `.tsv`, `.txt`, `.xlsx` and `.xlsm`. First worksheet only. Legacy `.xls` is rejected.                                            |
| Package size        | 20,000 zip entries and 200 MB total uncompressed size. Larger packages are rejected.                                                     |
| Verify ZIP          | 20,000 files and 200 MB total uncompressed size. Larger ZIPs are rejected. Report version 1.                                             |
| Template pack       | `template.docx`, `pack.json`, optional `sample.csv` and `README.md` only. 20,000 entries and 200 MB uncompressed. `pack.json` version 1. |
| Rows                | No hard cap. The performance test covers 500 rows x 60 kB under 6 s. Corpus holds 2,000 rows.                                            |
| Placeholders        | `{{Name}}` only. Native Word `MERGEFIELD`, `{{#if}}` and `{{#each}}` are not supported.                                                  |
| Missing column      | The placeholder stays as written. The report lists it as `UNRESOLVED_PLACEHOLDER`.                                                       |
| Word comments       | Copied unchanged. Placeholders in comments are not replaced.                                                                             |
| Output format       | `.docx` only. No PDF output.                                                                                                             |
| Network             | None after the page loads. No accounts, analytics, cookies or third-party assets.                                                        |
| Browser tests in CI | Chromium only. Chrome, Edge, Firefox and Safari are the intended targets.                                                                |

## Word template constructs

| Construct                                              | Status            | Checked by                                                       |
| ------------------------------------------------------ | ----------------- | ---------------------------------------------------------------- |
| Body paragraphs and runs                               | Supported         | `plain-letter.docx` golden pair                                  |
| Tables                                                 | Supported         | `table.docx` golden pair                                         |
| Text boxes                                             | Supported         | `text-box.docx` golden pair                                      |
| Headers and footers                                    | Supported         | `header-footer-case.docx` golden pair                            |
| Placeholder split across runs                          | Supported         | `split-placeholder.docx` golden pair; `SPLIT_RUN_REPAIRED` issue |
| Tracked changes                                        | Partial by design | `tracked-changes.docx` golden pair. Deleted text is unchanged.   |
| Right-to-left text                                     | Supported         | `rtl.docx` golden pair                                           |
| Long document (40 pages)                               | Supported         | `long-40-pages.docx` golden pair                                 |
| Footnotes and endnotes                                 | Supported         | Unit tests. No dedicated golden fixture.                         |
| Images, styles, numbering, themes, media               | Supported         | Copied unchanged. Package stays valid in the golden tests.       |
| Comments                                               | Not merged        | Copied unchanged.                                                |
| Native Word `MERGEFIELD` fields                        | Not supported     | No support.                                                      |
| Conditional blocks and loops                           | Not supported     | No support.                                                      |
| Corrupt zip, `.doc` renamed to `.docx`, zero-byte file | Rejected          | `DOCX_INVALID`; fixture tests                                    |
| Zip bomb or very large package                         | Rejected          | `DOCX_TOO_LARGE`; `zip-bomb.docx` fixture                        |

## Template packs

A template pack is a ZIP that shares one tested template. It holds `template.docx` and
`pack.json`, and may hold `sample.csv` and `README.md`. Any other entry is rejected.

| Rule                | Behaviour                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| ZIP limits          | 20,000 entries and 200 MB total uncompressed size. Larger packs are rejected with `PACK_TOO_LARGE`.                      |
| Entry names         | Only the four names above at the top level. Absolute paths, backslashes, control characters and `..` are rejected.       |
| File caps           | `pack.json` up to 64 KB, `README.md` up to 256 KB and `sample.csv` up to 5 MB.                                           |
| `pack.json` version | Must be `packVersion: 1`. The fields `name`, `version`, `licence`, `author`, `placeholders` and `testsRun` are required. |
| Placeholders        | The list in `pack.json` must match the placeholders in `template.docx`. Letter case and order do not matter.             |
| Template            | Checked with the same `.docx` validation as an upload. A corrupt or renamed file is rejected.                            |
| Sample data         | `sample.csv` must parse as a data file. The preview shows its columns and row count. It is not saved.                    |
| Import              | The app shows a preview first. Only `template.docx` is saved, as a template in IndexedDB.                                |

`src/lib/packs/pack.test.ts` covers the rules above, and `tests/e2e/pack.spec.ts` covers the
preview, save and export flows in the browser.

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
