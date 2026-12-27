# Agent guide: LegalMerge

Client-side Word mail merge and document checks. React 19, TypeScript, Vite 7, Vitest 4, JSZip.
The production app is static; the CLI in `packages/cli` calls the same shared library.

## Commands

Use Node 20 or newer (`.nvmrc` holds `20`). Install with `npm ci`.

```bash
npm test               # unit tests (Vitest), fast
npm run test:coverage  # coverage with thresholds (85% lines/statements, 80% branches, 90% functions)
npm run test:perf      # 500 rows x 60 kB template under 6 s
npm run typecheck      # app and CLI
npm run lint           # ESLint, includes jsx-a11y
npm run format:check   # Prettier check (CI runs it)
npm run build          # typecheck + Vite build + CLI bundle
npm run check:bundle   # initial bundle at or below 300 kB gzip
npm run eval:cli       # built CLI against the golden manifest pairs
npm run evals          # coverage + perf + bundle + CLI checks (build first)
npm run test:e2e       # Playwright flows and axe (needs Chromium, or PW_NO_SANDBOX=1)
```

Format with `npm run format` before a pull request. Create `.docx` and `.xlsx` test files with
the builders in `src/lib/**/__fixtures__/`, not with committed binaries.

## Layout

| Path               | What lives there                                                                       |
| ------------------ | -------------------------------------------------------------------------------------- |
| `src/lib/docx`     | `.docx` package reading, text runs, fields, blocks, merge, health checks               |
| `src/lib/data`     | CSV/TSV/XLSX reading, dataset, column mapping, guided fill, mask                       |
| `src/lib/merge`    | Engine, report and digest, ZIP verify, worker protocol, file naming, deterministic ZIP |
| `src/lib/packs`    | Template pack export and import                                                        |
| `src/lib/rules`    | Data rule table validation and checks                                                  |
| `src/lib/zip.ts`   | Shared ZIP limits, entry name checks and bounded entry reads                           |
| `src/lib/evals`    | Golden manifest and fixture tests                                                      |
| `src/lib/storage`  | IndexedDB storage, migration and undo                                                  |
| `packages/cli/src` | CLI argument parsing, merge and verify                                                 |
| `scripts/`         | Fixture build, golden update, CLI eval, bundle check, CLI bundle                       |
| `fixtures/`        | Fixed corpus; `fixtures/golden/manifest.json` holds hashes and text snapshots          |

`CLAUDE.md` has the longer design record and historical notes; this file is the short operating
guide.

## Rules

- Keep the app static: no backend, accounts, database, analytics, remote scripts, fonts, images
  or network calls after load. `src/lib/security/no-network.test.ts` fails on a new network API.
- No `eval`, `new Function` or `innerHTML` in merge code. Templates are plain text syntax.
- Every user-facing failure is a plain sentence with a next step. Use `AppError(message, hint)`.
- Do not log or put cell text in reports and support files; reports hold counts, hashes, columns
  and placeholder names.
- A merge or report change must keep `merge-report.json` version 1 readable. Bump
  `ALGORITHM_VERSION` only for a merge rule change and update `docs/EVALS.md`.
- Preserve XML escaping for values and run properties. Values are escaped by `renderTextNode`.
- ZIP reads go through `src/lib/zip.ts`: entry count, unsafe names (including JSZip's
  `unsafeOriginalName`), declared sizes and a bounded read. Do not inflate an entry with
  `entry.async()` without a budget.
- Treat objects from data cells as data: keep `__proto__` and `constructor` columns working by
  using null-prototype rows (`src/lib/data/dataset.ts`).
- Data rules are data only: no code in a rule. Keep the ReDoS check in `src/lib/rules/rules.ts`.
- No new dependencies unless a standard library option is too large; no frameworks or paid APIs.
- Keep `LICENSE` as it is (proprietary, all rights reserved) and do not relicense.

## Fixtures and goldens

`fixtures/` is a fixed corpus built by `scripts/make-fixtures.mjs`.

1. Change `scripts/make-fixtures.mjs` only when you mean to change a fixture.
2. Run `npm run fixtures:build`.
3. Run `npm run golden:update`.
4. Review `git diff -- fixtures` and commit fixture bytes, `manifest.json` and text snapshots
   together.

Do not edit `fixtures/golden/manifest.json` by hand. `fixtures/golden/*.txt` snapshots are the
plain text of merged output; they are the review view of a merge rule change.

## Security checks

- ZIP limits: 20,000 entries and 200 MB total uncompressed per package, pack and verify ZIP.
- Unsafe entry names: empty, absolute, backslash, control characters, `..` and any name JSZip had
  to rename.
- Values: control characters, lone surrogates and invalid XML code points are removed and
  counted as `INVALID_XML_CHAR`.
- Report digest: SHA-256 over sorted-key JSON without `digest`; `legalmerge verify` checks it.
- Deterministic output: fixed ZIP dates, sorted entries, `generatedAt: null` in the CLI.
