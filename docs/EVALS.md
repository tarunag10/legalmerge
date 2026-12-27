# Evals and quality gates

This page explains how a team runs the LegalMerge merge engine in CI, how to read
`merge-report.json`, how to compare two runs, and which inputs and Word constructs the engine
supports.

The browser app and the command line use the same engine (`src/lib/merge/engine.ts` and
`src/lib/merge/job.ts`). The checks below cover both paths.

## What CI runs

The workflow is `.github/workflows/ci.yml`. It runs on Node 20 on every push to `main` and on
every pull request. The separate dependency-review.yml workflow also runs
`npm audit --include=dev --audit-level=high` on pull requests. Inspect both reports.
Use a supported Node release satisfying Vite and Vitest, for example Node 24 locally.

| Step                    | Command                                                                | What it enforces                                                                                                                                                                                                                                                                                                        |
| ----------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Audit                   | `npm audit --omit=dev --audit-level=high`                              | No high or critical advisory in production dependencies.                                                                                                                                                                                                                                                                |
| Types                   | `npm run typecheck`                                                    | TypeScript for the app and the CLI.                                                                                                                                                                                                                                                                                     |
| Lint                    | `npm run lint`                                                         | ESLint with the React hooks and `jsx-a11y` rules.                                                                                                                                                                                                                                                                       |
| Unit tests and coverage | `npm run test:coverage`                                                | Vitest plus v8 coverage on `src/lib/**/*.ts`. Thresholds: 85% lines, 85% statements, 80% branches, 90% functions. The run fails below a threshold.                                                                                                                                                                      |
| Performance             | `npm run test:perf`                                                    | 500 rows with a 60 kB template must finish in under 6,000 ms. Each run prints `Perf: 500 rows x <size> kB template in <n> ms` to the CI log.                                                                                                                                                                            |
| Build                   | `npm run build`                                                        | Typecheck, Vite production build in `dist/`, and the CLI bundle in `packages/cli/dist/bin.js`.                                                                                                                                                                                                                          |
| Bundle budget           | `npm run check:bundle`                                                 | Parses `dist/index.html` and gzips the initial scripts and styles at level 9. The total must stay at or below 300 kB gzip. Lazy chunks, such as the Excel reader, are not counted.                                                                                                                                      |
| CLI on fixtures         | `npm run eval:cli`                                                     | Runs the built CLI on the fixture pairs marked `cli` in the golden manifest, compares every output hash and report field, and checks that `--strict` exits 1 on missing placeholders.                                                                                                                                   |
| Browser tests           | `npx playwright install --with-deps chromium`, then `npm run test:e2e` | Full flows (happy path, missing placeholder, cancel mid-merge, mocked quota error, reload persistence, template pack export and import, dark mode, keyboard-only) and axe checks on the home, guide, privacy and results views. The tests run against `npm run preview`, so the production security headers are active. |

Run the same gate locally:

```bash
npm run format:check
npm run typecheck
npm run lint
npm run test:coverage
npm run test:perf
npm run build
npm run check:bundle
npm run eval:cli
npx playwright install chromium   # first time only
npm run test:e2e
npm audit --omit=dev --audit-level=high
```

`outputs[].trace` is the source trace for each document. It names the row, column and placeholder
that fed each value, and `summary.valuesChecked` counts those entries. The results view shows the
same count. `legalmerge verify` checks the trace because it is covered by the report digest.

`src/lib/packs/pack.test.ts` checks template pack round trips, ZIP limits, entry names, the
`pack.json` manifest rules and placeholder matching. `tests/e2e/pack.spec.ts` checks the preview
before save and the pack export in the browser. `src/lib/docx/blocks.test.ts` and
`src/lib/docx/blocks-merge.test.ts` check the block parser, the truth table, item splitting,
inline, paragraph and table row blocks, nesting, the missing rule, trace entries and the
`TEMPLATE_INVALID` errors. `src/lib/rules/rules.test.ts` checks the data rule table: each rule
kind, the date formats, number bounds, unique rows, patterns, rule validation and the check
shape in the report. `src/lib/data/fill.test.ts` checks the guided fill helper: missing and
empty cells, applied values on a row copy, pick lists and the display limit.
`src/lib/docx/fields.test.ts` checks native Word `MERGEFIELD` support: simple and complex fields,
field code parsing with quotes and switches, split field codes, result formatting, the missing
rule, conditional blocks, source trace, inspection and unsupported cases.
`src/lib/docx/health.test.ts` checks the template health scan for tracked changes, comments,
content controls, unsupported MERGEFIELD fields, editing restrictions, macros and embedded objects.
`src/lib/merge/preflight.test.ts` checks that each finding becomes an amber preflight warning,
never blocks the merge, and is kept in the report preflight.

`npm run evals` runs coverage, performance, the bundle check and the CLI fixture check in one
command. Run `npm run build` before it.

On a Linux machine without user namespaces, start Playwright with `PW_NO_SANDBOX=1`. CI does not
set that variable.

## Fixtures and golden files

`fixtures/` holds a fixed corpus built by `scripts/make-fixtures.mjs`. The script is
deterministic: the same source gives the same bytes.

Templates in `fixtures/templates/`:

| File                       | Purpose                                                               |
| -------------------------- | --------------------------------------------------------------------- |
| `plain-letter.docx`        | Body text with five placeholders.                                     |
| `header-footer-case.docx`  | Placeholders in the header and the footer.                            |
| `table.docx`               | Placeholders inside table cells.                                      |
| `text-box.docx`            | Placeholders inside a text box (`w:txbxContent`).                     |
| `blocks.docx`              | `{{#if}}`, `{{#unless}}` and `{{#each}}` with `{{.}}` / `{{@index}}`. |
| `split-placeholder.docx`   | Word splits `{{ClientName}}` and `{{Reference}}` across runs.         |
| `tracked-changes.docx`     | Inserted text (`w:ins`) is merged; deleted text (`w:del`) is not.     |
| `rtl.docx`                 | Right-to-left paragraph and run markup (`w:bidi`, `w:rtl`).           |
| `long-40-pages.docx`       | 39 page breaks, with placeholders at the start and the end.           |
| `invalid/corrupt.docx`     | Random bytes, not a zip.                                              |
| `invalid/renamed-doc.docx` | An old `.doc` file renamed to `.docx`.                                |
| `invalid/empty.docx`       | Zero-byte file.                                                       |
| `invalid/zip-bomb.docx`    | 20,001 zip entries, over the 20,000-entry limit.                      |

Data files in `fixtures/data/`:

| File                    | Purpose                                                     |
| ----------------------- | ----------------------------------------------------------- |
| `one-row.csv`           | One row.                                                    |
| `clients.csv`           | Four rows with commas, quotes, `&`, and non-ASCII names.    |
| `rows-500.csv`          | 500 rows, used by the performance test and the CLI eval.    |
| `rows-2000.csv`         | 2,000 rows, used by the cancel test.                        |
| `quoted-commas.csv`     | Quoted commas, escaped quotes, and a newline inside a cell. |
| `utf16.csv`             | UTF-16LE with a byte order mark.                            |
| `bom.csv`               | UTF-8 with a byte order mark.                               |
| `duplicate-headers.csv` | Two columns named `Matter`; the second becomes `Matter_2`.  |
| `missing-column.csv`    | No `Reference`, `Date` or `Amount` column.                  |
| `empty-header.csv`      | The first row has no column names.                          |
| `dates-currency.xlsx`   | Excel date and currency cells with number formats.          |
| `blocks.csv`            | Values for the `blocks.docx` golden pair (if/unless/each).  |

`npm run fixtures:build` rewrites the corpus. Run it only when you mean to change a fixture.
Then run `npm run golden:update` and review the diff.

### Golden tests

`fixtures/golden/manifest.json` is the reference for every fixture and merge pair. For each
fixture file it stores the SHA-256 hash and byte size. For each pair it stores:

- the pair name, template path and hash, data path and hash, and the dataset row hash;
- the merge options (`missing`, `fileNamePattern`), row count, and document count;
- `issueCounts` and `unresolvedPlaceholders` from the report summary;
- for each output: `fileName` and `sha256`, or for the 500-row batch an `outputDigest` (SHA-256 of
  the sorted output list) plus the first and last output;
- the text snapshot path.

The text snapshots `fixtures/golden/<pair>.txt` show the merged body text of each output, in row
order.

`src/lib/evals/golden.test.ts` recomputes the manifest and the snapshots from the fixture bytes.
It fails if a fixture byte, a merge rule, an option, or a snapshot changes. The test also fails
if a fixture file is added or removed, or if `fixtures/golden/` has an unexpected file. This is
how CI fails when a fixture hash changes.

Regenerate the golden files only with the explicit script:

```bash
npm run golden:update
```

`scripts/update-golden.mjs` runs the golden test with `UPDATE_GOLDEN=1`. The script rewrites
`fixtures/golden/manifest.json` and the text snapshots as plain text, so `git diff -- fixtures/golden`
is easy to review. Commit the fixture bytes, the manifest, and the snapshots together. Do not edit
the manifest by hand.

`src/lib/evals/fixtures.test.ts` checks the invalid fixture error codes, each Word construct, and
the data readers. `src/lib/evals/perf.test.ts` holds the performance test. `packages/cli/src/fixtures.test.ts`
checks the CLI in process during the unit test run.

## The CLI in CI

The CLI is built to `packages/cli/dist/bin.js` by `npm run build` (or `npm run build:cli`).

```bash
node packages/cli/dist/bin.js merge \
  --template fixtures/templates/plain-letter.docx \
  --data fixtures/data/clients.csv \
  --out out/plain-letter \
  --pattern '{{ClientName}}_{{Index}}' \
  --missing keep \
  --report
```

You can also use `npm run cli -- merge ...`.

| Option                   | Meaning                                                                                                                                                                                                                             |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--template <file.docx>` | The Word template. Required.                                                                                                                                                                                                        |
| `--data <file>`          | The data file (`.csv`, `.tsv`, `.txt`, `.xlsx`). Required.                                                                                                                                                                          |
| `--out <dir>`            | Output directory. Required. It is created if missing.                                                                                                                                                                               |
| `--pattern <pattern>`    | File name pattern. Default: `Document_{{Index}}`. `{{Index}}` and `{{RowNum}}` both give the 1-based row number. Any other `{{Column}}` looks up a column by name (case-insensitive, trimmed); a missing column becomes empty text. |
| `--missing <mode>`       | `keep` (default), `blank`, or `error` for a placeholder with no column.                                                                                                                                                             |
| `--map <Name=Column>`    | Use a specific column for a placeholder. Repeat for more pairs.                                                                                                                                                                     |
| `--rules <file.json>`    | A JSON list of data rules to check every row before the merge. A failed `block` rule stops the merge with exit 1. See [Data rules](#data-rules).                                                                                    |
| `--strict`               | Write the documents and report, then exit 1 if any placeholder has no column.                                                                                                                                                       |
| `--report [file]`        | Write the report. A bare flag writes `<out>/merge-report.json`; a path writes there; no flag writes no report.                                                                                                                      |

To check a batch later, run:

```bash
node packages/cli/dist/bin.js verify --report out/plain-letter/merge-report.json --zip documents.zip
```

| Verify option      | Meaning                                    |
| ------------------ | ------------------------------------------ |
| `--report <file>`  | The report to check. Required.             |
| `--zip <file.zip>` | A ZIP with the merged documents. Required. |

`verify` checks the report digest first. Then it checks that every report output is in the ZIP,
that its byte size and SHA-256 hash match, and that the ZIP has no file that is not in the
report (except `merge-report.json`). It prints `Verified N documents. All hashes match.` and
exits 0 when all checks pass. It prints each problem to standard error and exits 1 on a mismatch,
a missing file, an extra file, an invalid report or an unsafe ZIP. The ZIP limit is 20,000 files
and 200 MB total uncompressed size. Only `reportVersion` 1 is supported.

Exit codes: `0` on success, including a run with unresolved placeholders when `--strict` is not
set. `1` on a usage error, a bad input, a blocked preflight check, `--missing error` with a missing
column, or `--strict` with unresolved placeholders. Errors go to standard error and show the
error message plus the suggested next step.

`legalmerge --version` (or `-v`) prints the app version and exits 0. `legalmerge --help` prints
the usage text.

The CLI is deterministic. Entry order and zip timestamps are fixed, output files are sorted, and
`generatedAt` is `null`. Two runs with the same template, data, and options give byte-identical
documents and report. That lets CI compare hashes.

`scripts/check-cli-fixtures.mjs` runs the built CLI on the manifest pairs marked `cli`:
`plain-letter`, `header-footer-case`, `split-placeholder`, and `rows-500`. It checks every output
file name and SHA-256 hash, the report counts, and the template, dataset-row, and file hashes. It
also runs `missing-column.csv` with `--strict` and expects exit code 1.

### Token names in file names

The report `options.fileNamePattern` records what was used. The default in the CLI and engine is
`Document_{{Index}}`. The web app starts with `{{Name}}_{{Index}}`; when the data has no `Name`
column, files fall back to `Document_1.docx`, `Document_2.docx`, and so on. File names replace
illegal characters with `_`, normalize to NFC, collapse spaces, trim dots and spaces, cap the base
name at 120 characters, prefix reserved Windows names with `_`, always end in `.docx`, and add
`-2`, `-3` on duplicates (case-insensitive).

## Reading `merge-report.json`

The report is UTF-8 JSON with two-space indentation and a final newline. The same shape is used by
the browser download and the CLI.

```json
{
  "reportVersion": 1,
  "appVersion": "0.1.0",
  "algorithmVersion": 2,
  "generatedAt": null,
  "template": { "fileName": "plain-letter.docx", "bytes": 1031, "sha256": "3ca0f3..." },
  "dataset": { "fileName": "clients.csv", "rowCount": 4, "sha256": "5e0ad0..." },
  "options": { "missing": "keep", "fileNamePattern": "{{ClientName}}_{{Index}}" },
  "preflight": { "status": "ok", "warnings": [] },
  "summary": {
    "status": "ok",
    "documentCount": 4,
    "documentsWithIssues": 0,
    "unresolvedPlaceholders": [],
    "issueCounts": {},
    "valuesChecked": 20
  },
  "outputs": [
    {
      "fileName": "Priya Shah_1.docx",
      "bytes": 1070,
      "sha256": "25609e...",
      "issues": [],
      "trace": [
        { "row": 1, "column": "ClientName", "placeholder": "ClientName" },
        { "row": 1, "column": "Matter", "placeholder": "Matter" },
        { "row": 1, "column": "Reference", "placeholder": "Reference" },
        { "row": 1, "column": "Date", "placeholder": "Date" },
        { "row": 1, "column": "Amount", "placeholder": "Amount" }
      ]
    }
  ],
  "digest": "4c1d..."
}
```

| Field                                  | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reportVersion`                        | Format version. It is `1`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `appVersion`                           | App version that made the report. It comes from `package.json` through `__APP_VERSION__` and matches the footer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `algorithmVersion`                     | Merge rule version. It goes up when merge behaviour changes, so old reports stay readable. Current value: `2` (blocks and repeat rows).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `generatedAt`                          | ISO timestamp from the web app. `null` from the CLI, so runs are comparable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `template`                             | File name, byte size, and SHA-256 of the exact template bytes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `dataset.fileName`, `dataset.rowCount` | The data file name and the number of rows merged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `dataset.sha256`                       | Hash of the merged rows as canonical JSON: sorted keys, missing values as `""`. The column order in the file does not change this hash. It is not the hash of the raw file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `options`                              | `missing` mode and the resolved file name pattern.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `preflight`                            | `status` (`ok`, `warn`, `block`), `warnings` and, when the template has data rules, `rules`. Each warning has `id`, `title`, `detail`, and optional `names`. Warning ids: `parts`, `rows`, `placeholders`, `unmatched`, `empty`, `extra`, `names`, `rules`, `health-tracked`, `health-comments`, `health-controls`, `health-fields`, `health-protected`, `health-macros`, `health-embedded`. Only warnings are stored; this is the check that ran before the merge. The preflight view also lists `blocks` (each conditional branch with its row count and each repeat block with its item count per row); that check is green and is not stored as a warning. `preflight.rules[]` holds one entry for each declared rule, passed or failed: `kind`, `column`, `level`, `status` (`pass` or `fail`), `failureCount`, up to 20 `failedRows` (1-based row numbers), any rule setting (`format`, `min`, `max`, `pattern`), and `problem` when the rule could not run, for example a missing column. The field is absent when the template has no rules. |
| `summary.status`                       | `ok` when no document has an issue, `issues` otherwise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `summary.documentCount`                | Number of output documents.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `summary.documentsWithIssues`          | Number of documents with at least one issue.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `summary.unresolvedPlaceholders`       | Sorted unique placeholder names left as `{{Name}}` because the data has no matching column.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `summary.issueCounts`                  | Count of each issue code across all documents.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `summary.valuesChecked`                | Sum of `outputs[].trace` lengths: the number of placeholder values checked for the batch. A kept unresolved placeholder is not counted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `outputs[]`                            | One entry per row, in row order: `fileName`, `bytes`, `sha256`, `issues`, and `trace`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `outputs[].issues[]`                   | `code`, `part` (for example `word/document.xml`), optional `placeholder`, optional `detail`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `outputs[].trace[]`                    | One entry for each placeholder in the document that got a value: `row` (1-based data row), `column` (source data column after mapping, or `null` for a blank fallback), and `placeholder` (name as written in the template). A placeholder that appears more than once is listed once. The trace holds no cell text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `digest`                               | SHA-256 over the report as sorted-key JSON with no whitespace, without `digest` or `signature` fields. Any change to a field changes the digest. Check it with `legalmerge verify`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `signature`                            | Optional. Not written today. If present, it is left out of the digest input.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

Issue codes:

| Code                     | Meaning                                                                                                                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UNRESOLVED_PLACEHOLDER` | The template has `{{Name}}` (or a block field) but the data has no matching column. With `missing: keep` the placeholder stays in the document and a block keeps its content once. Reported once per placeholder per part. |
| `SPLIT_RUN_REPAIRED`     | Word split the placeholder across runs. The engine joined the runs and merged the value. Reported once per placeholder per part.                                                                                           |
| `INVALID_XML_CHAR`       | The value had a character that XML 1.0 or Word cannot store. The character was removed and the value was written without it.                                                                                               |

To fail a CI job on issues, use `--strict` for unresolved placeholders, or read the report in a
script. For example, fail when `summary.status !== "ok"` or when `summary.issueCounts` has any
code you do not accept.

The web app always merges with missing values kept (`missing: keep`) and downloads the report from
the results step. The report is also written to `<out>/merge-report.json` by the CLI with
`--report`.

## Checking a report and ZIP

`legalmerge verify` recomputes the report digest and the SHA-256 hash of every output in the
ZIP. Use it in CI after the download step, or in a script on an archive:

```bash
legalmerge verify --report merge-report.json --zip documents.zip
```

You can also run `npm run cli -- verify --report ... --zip ...`. To make a ZIP from a CLI output
directory, zip the `.docx` files only. A ZIP with the report file inside is also accepted; the
report file itself is not hashed. To check a tampered file or report, change one byte or one
field, then run `verify` and look for exit code 1.

## Diffing two runs

Because the CLI output is deterministic, the simplest comparison is a direct diff of two report
files:

```bash
node packages/cli/dist/bin.js merge --template old.docx --data clients.csv --out out/old --report
node packages/cli/dist/bin.js merge --template new.docx --data clients.csv --out out/new --report
diff -u out/old/merge-report.json out/new/merge-report.json
```

For a summary keyed by output file name (for example when row values change file names), save this
as `compare-reports.mjs` and run it with the two report paths:

```js
import { readFileSync } from 'node:fs';

const [beforePath, afterPath] = process.argv.slice(2);
const before = JSON.parse(readFileSync(beforePath, 'utf8'));
const after = JSON.parse(readFileSync(afterPath, 'utf8'));

const beforeByName = new Map(before.outputs.map((output) => [output.fileName, output]));
const afterByName = new Map(after.outputs.map((output) => [output.fileName, output]));

const added = [...afterByName.keys()].filter((name) => !beforeByName.has(name)).sort();
const removed = [...beforeByName.keys()].filter((name) => !afterByName.has(name)).sort();
const changed = [...afterByName.keys()]
  .filter((name) => {
    const old = beforeByName.get(name);
    const next = afterByName.get(name);
    return old && next && old.sha256 !== next.sha256;
  })
  .sort();

console.log(
  JSON.stringify(
    {
      templateBefore: before.template.sha256,
      templateAfter: after.template.sha256,
      datasetBefore: before.dataset.sha256,
      datasetAfter: after.dataset.sha256,
      status: { before: before.summary.status, after: after.summary.status },
      counts: {
        before: before.summary.documentCount,
        after: after.summary.documentCount,
      },
      issues: {
        before: before.summary.issueCounts,
        after: after.summary.issueCounts,
      },
      added,
      removed,
      changed,
    },
    null,
    2,
  ),
);
```

`changed` lists outputs whose bytes differ. `added` and `removed` cover renamed or dropped
documents. For a source-level comparison of two app versions, run the same fixture pair through
both builds and compare the `sha256` values in the report or the golden manifest.

## Compatibility matrix

### Word template constructs

| Construct                                              | Status            | Notes                                                                                                                                                                                                                                                       |
| ------------------------------------------------------ | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body paragraphs and runs                               | Supported         | Formatting, styles, and run properties are kept. A merged placeholder takes the formatting of its first run.                                                                                                                                                |
| Tables                                                 | Supported         | Placeholders in table cells are merged. Table XML is kept. Covered by `table.docx`.                                                                                                                                                                         |
| Text boxes                                             | Supported         | Text inside `w:txbxContent` in `word/document.xml` is merged. Covered by `text-box.docx`.                                                                                                                                                                   |
| Headers and footers                                    | Supported         | Every `word/header*.xml` and `word/footer*.xml` part is merged. Covered by `header-footer-case.docx`.                                                                                                                                                       |
| Footnotes and endnotes                                 | Supported         | `word/footnotes.xml` and `word/endnotes.xml` are merged when present. No dedicated golden fixture.                                                                                                                                                          |
| Placeholder split across runs                          | Supported         | The runs are joined and the value is written once. Issue: `SPLIT_RUN_REPAIRED`. Covered by `split-placeholder.docx`.                                                                                                                                        |
| Tracked changes                                        | Partial by design | Text in `w:ins` is merged. Text in `w:del` / `w:delText` is not merged and is left as it is. Covered by `tracked-changes.docx`.                                                                                                                             |
| Right-to-left text                                     | Supported         | Paragraph and run direction markup is kept. Covered by `rtl.docx`.                                                                                                                                                                                          |
| Images, styles, numbering, themes, media               | Supported         | Copied unchanged. Only the mergeable text parts are rewritten.                                                                                                                                                                                              |
| Comments                                               | Not merged        | `word/comments.xml` is copied unchanged, so placeholders in comments are not replaced.                                                                                                                                                                      |
| Native Word `MERGEFIELD` fields                        | Supported         | Simple (`w:fldSimple`) and complex fields in one paragraph. Switches such as `\* MERGEFORMAT` are ignored. The result keeps the first result run format. Covered by `fields.test.ts`; unsupported fields give `health-fields`.                              |
| Conditional blocks and repeat rows                     | Supported         | `{{#if Field}}`, `{{#unless Field}}` and `{{#each Field}}` with `{{.}}` and `{{@index}}`. Inline, paragraph, table row and nested blocks. No two blocks over the same paragraph range or table row. Covered by `blocks.test.ts` and `blocks-merge.test.ts`. |
| Data rules (preflight and report)                      | Supported         | Optional JSON rule table per template, pack or `--rules` file. Kinds: `required`, `date`, `number`, `unique`, `pattern`. Level `warn` or `block`. Covered by `rules.test.ts`, `preflight.test.ts`, `pack.test.ts` and `run.test.ts`.                        |
| Corrupt zip, `.doc` renamed to `.docx`, zero-byte file | Rejected          | Error code `DOCX_INVALID` with a plain message and next step.                                                                                                                                                                                               |
| Zip bomb or very large package                         | Rejected          | Limits: 20,000 zip entries and 200 MB total uncompressed size. Error code `DOCX_TOO_LARGE`.                                                                                                                                                                 |

### Data rules

A data rule table is a JSON list. Each rule checks one data column for every row before the
merge. Rules are data only: there is no script, no `eval` and no `new Function`. The table is
rejected with `RULE_INVALID` (or `PACK_INVALID` inside `pack.json`) when a field is wrong.

```json
[
  { "kind": "required", "column": "ClientName", "level": "block" },
  { "kind": "date", "column": "Date", "format": "YYYY-MM-DD" },
  { "kind": "number", "column": "Amount", "min": 0, "max": 100000 },
  { "kind": "unique", "column": "Reference" },
  { "kind": "pattern", "column": "Reference", "pattern": "^[A-Z]{2}-\\d{3}$" }
]
```

| Kind       | Fields                          | Pass rule                                                                                                                                                                                                                                                        |
| ---------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `required` | `column`, `level`               | The trimmed value is not empty.                                                                                                                                                                                                                                  |
| `date`     | `column`, `level`, `format`     | The trimmed value is a real calendar date in one of: `YYYY-MM-DD`, `YYYY/MM/DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, `DD-MM-YYYY`, `DD.MM.YYYY`. Empty cells pass.                                                                                                       |
| `number`   | `column`, `level`, `min`, `max` | The trimmed value is a plain decimal number (no thousands separators or exponent) inside the inclusive bounds. `min` and `max` are optional. Empty cells pass.                                                                                                   |
| `unique`   | `column`, `level`               | No earlier row has the same trimmed value. Empty cells pass.                                                                                                                                                                                                     |
| `pattern`  | `column`, `level`, `pattern`    | The trimmed value matches the regular expression as written. Use `^` and `$` for the whole value. Empty cells pass. The pattern is at most 200 characters and must not repeat a group that already has a repeat, like `(a+)+`, or overlapping branches, like `(a | aa)+`. |

`level` is `warn` (default) or `block`. A failed `warn` rule is an amber preflight warning and
the merge can go ahead. A failed `block` rule is red and stops the merge in the app and in the
CLI. `column` matches with no regard to case, spaces or underscores. A rule whose column is not
in the data fails with `problem`. Up to 100 rules are allowed. The failing row list keeps the
first 20 row numbers; `failureCount` has the total.

### Guided fill form

The review step in the web app lists placeholders with no column and mapped cells that are
empty. Values typed or picked there are applied to a copy of the rows for the preflight check,
the preview and the merge. The saved data file does not change, and the values stay in the tab
memory only. **Clear entered values** removes them. `src/lib/data/fill.test.ts` covers this
helper; it is app-only and not part of the CLI or the merge report.

### Mask values

The data preview and the result preview have a **Mask values** toggle for screen sharing. It is
a display control only: it hides cell text, the result row summary values and the readable
document text. File names, search, downloads and the merge use the real data. The toggle is off
by default, stays in tab memory and does not change the data file or the merge report.
`src/lib/data/mask.test.ts` covers the helper; it is app-only and not part of the CLI or the
merge report.

### Data inputs

| Input                        | Status        | Notes                                                                                                                                                            |
| ---------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.csv`, `.tsv`, `.txt`       | Supported     | Papa Parse detects the delimiter (comma, tab, semicolon, pipe), quoted cells, quoted line breaks, and BOMs.                                                      |
| Text encoding                | Supported     | UTF-8 (with or without BOM), UTF-16LE and UTF-16BE with a BOM, and Windows-1252 as fallback.                                                                     |
| Column names                 | Supported     | The first row holds the column names. Matching ignores case, spaces, and underscores, so `Client Name` matches `{{ClientName}}`. Duplicate names get `_2`, `_3`. |
| Empty header or no data rows | Rejected      | Error codes `DATA_INVALID` and `DATA_NO_ROWS`.                                                                                                                   |
| `.xlsx`, `.xlsm`             | Supported     | First worksheet only. Values use the cell display format, so dates and currency come out as shown in Excel. Covered by `dates-currency.xlsx`.                    |
| Legacy binary `.xls`         | Not supported | The reader requires a zip-based workbook. Save as `.xlsx` first.                                                                                                 |
| Row limit                    | No hard cap   | The UI runs in a Web Worker with progress and Cancel. The performance test covers 500 rows and 2,000-row data is in the corpus.                                  |

### Runtime

| Environment | Status                                                                                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser app | Chrome, Edge, Firefox, and Safari are the intended targets. It needs ES2022 modules, a Web Worker, Web Crypto, and IndexedDB. CI browser tests run in Chromium only. |
| CLI         | Node 20 and newer (`engines.node: >=20`). Built to a single file in `packages/cli/dist/bin.js`.                                                                      |
| Network     | None after the page loads. A guard test scans `src/` for network APIs and remote assets.                                                                             |

## Review integrity regressions (December 2026)

Run `npm run build`, `npm run evals`, then `npm run test:e2e` with Chromium installed.
Check the report, names and actual document XML independently.

- A disconnected Name must leave {{Name}} unresolved under keep, and a Name-only filename
  must fall back to Document_1.docx. A manually entered replacement may populate Name.
  A Seller explicitly bound to the original Name must keep that source value. Cross-check
  mixed case spellings, conditional visibility and duplicate filename warnings.
- Keyboard generation uses the same current preflight as the button. Change the template or
  data selection and verify temporary answers and overrides no longer apply.
- Verify two distinct lists in one row, one repeated in a header. Two source columns must be
  reported, regardless of list lengths. Empty lists add no item trace. The count measures
  distinct placeholder/source pairs per output. It does not establish truth or approval.
- Save a template, enable session mode, rename it, delete and undo. The edited version is
  visible in the tab, the original after reload. Delete again and reload. Neither should return.
  Session mode still shows existing saved work. Use separate browser profiles for isolation.

Unbound manual answers have null column in the trace. Filled empty source cells still show
the column and cannot be distinguished from imported values in v1. The report hashes the
effective dataset, not the original input file. See the [audit](AUDIT-2026-12.md).
