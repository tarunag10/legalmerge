# LegalMerge

Client-side mail merge for Word templates. Upload a `.docx` with `{{placeholders}}` and
optional `{{#if}}`, `{{#unless}}` and `{{#each}}` blocks, add
`.csv`, `.tsv` or `.xlsx` data, generate one document per row, download as individual files or
a ZIP. An optional data rule table checks each column before merge. All processing stays in the
browser.

Stack: React 19, TypeScript, Vite 7, Tailwind CSS 4, JSZip. Static deploy on Vercel. Current
version: 0.1.0.

Docs: [evals and quality gates](docs/EVALS.md), [release and launch](docs/RELEASE.md),
[compatibility and limits](docs/COMPATIBILITY.md), [security policy](SECURITY.md),
[contributing](CONTRIBUTING.md), [changelog](CHANGELOG.md).

```bash
npm ci
npm run dev              # local dev server
npm run build            # typecheck + production build + CLI build
npm run typecheck        # TypeScript check only
npm run lint             # ESLint
npm test                 # unit tests (Vitest)
npm run test:coverage    # unit tests with coverage thresholds
npm run test:perf        # 500 rows x 60 kB template under 6 s
npm run test:e2e         # Playwright flows and axe checks
npm run check:bundle     # initial bundle under 300 kB gzip
npm run eval:cli         # built CLI against the golden fixtures
npm run evals            # coverage, perf, bundle and CLI checks
npm run format           # Prettier
```

The app version comes from `package.json` through `__APP_VERSION__`. The footer and every
`merge-report.json` show the same value. The production build on Vercel uses Node 20
(`.nvmrc`), runs `npm run build`, and serves `dist/`.

CI runs the production dependency audit, typecheck, lint, unit tests with coverage, the
performance test, build, bundle budget check, CLI fixture eval, and Playwright tests (including
axe) on every push and pull request (`.github/workflows/ci.yml`). Playwright needs Chromium once:
`npx playwright install chromium`.

## Before using a legal precedent

Review the [December audit and implementation sequence](docs/AUDIT-2026-12.md).
Try the sample project first. Use an isolated browser profile. Check every recipient,
filename, amount, conditional paragraph and header in Word before release. Word field
format switches are ignored. Supply final display strings and compare the generated document
with the approved precedent. A data-rule pass and matching hashes do not approve a document.
Session mode keeps new work temporary but leaves earlier files visible. Delete and Undo also
affect saved originals. Downloads are outside browser storage.

## Fixtures and evals

`fixtures/` holds a fixed corpus of Word templates (valid and invalid) and data files.
`fixtures/golden/manifest.json` stores the SHA-256 hash of every fixture and every merged output,
plus issue counts and text snapshots under `fixtures/golden/`. A unit test fails when a fixture
hash, an output hash or a snapshot changes. Change the golden files only with
`npm run golden:update` and review the diff. `npm run fixtures:build` rebuilds the corpus. See
[docs/EVALS.md](docs/EVALS.md) for the CLI, the merge report fields, how to diff two runs, and the
compatibility matrix.

Known state: the merge engine works for the document body, headers, footers and text boxes,
including placeholders that Word splits across runs. The merge runs in a Web Worker with progress
and a Cancel button. Each run also builds a `merge-report.json` with the SHA-256 hash of the
template, the data, and every output, a digest over the report, plus the issues found. The CLI
command `legalmerge verify --report merge-report.json --zip documents.zip` checks the digest and
every document hash. Data files are read with Papa Parse
(`.csv`, `.tsv`, `.txt`) and SheetJS (`.xlsx`), so quoted commas, a byte order mark, UTF-16 files,
CRLF line endings and Excel shared strings and number formats all work. Saved templates and saved data files both live in
IndexedDB, as real file content and as JSON, so a big file no longer hits the small `localStorage`
quota. Saved files from older versions move over once on start. A failed save shows a message with
the next step. Delete asks for a confirm and can be undone for 5 seconds, Settings has "Delete all
data" and a session-only switch that skips writes, and a saved template can be exported back to
its original file. Before a merge, a preflight check lists the template parts, matched and unmatched
placeholders, conditional branches, repeat row counts, data rules, empty values and repeated
file names. Templates can use `{{Name}}` placeholders or native Word `MERGEFIELD` fields (simple
and complex, in one paragraph). A template health check flags tracked changes, comments, content
controls, unsupported Word MERGEFIELD fields, editing restrictions, macros and embedded objects. Each finding is an
amber warning that says what the merge does, and it goes into the merge report. The review step also has a guided fill table for placeholders with no column and
empty cells. Entered values stay in the tab memory, do not change the saved data file, and can
be removed with **Clear entered values**. The data and result previews have a **Mask values**
toggle that hides cell text for screen sharing without changing the files. Green is fine, amber asks first and red blocks. A template can carry a JSON rule
table (required, date, number, unique or pattern) with a `warn` or `block` level. The CLI takes
the same table with `--rules <file.json>`, and the report records each rule check.
The merge engine also expands `{{#if Field}}...{{/if}}`, `{{#unless Field}}...{{/unless}}` and
`{{#each Field}}...{{/each}}` blocks (with `{{.}}` and `{{@index}}`) inline, across paragraphs
and across table rows. The result list has a search box, the merged text of each document and the issues for each row.
The app makes and reads template packs on your device. The report records a source trace for each document (row, column and placeholder for each value)
and the results show how many values were checked. A saved template can be exported as a pack ZIP
with `template.docx`, `pack.json`, `README.md` and optional `sample.csv`. `pack.json` can also
hold a `rules` list. Import checks the ZIP limits, entry names, manifest, rule table and
placeholder list, and shows a preview before it saves the template.

## Privacy and security

The app makes no network requests after the page loads. A guard test scans `src/` for network
APIs (`fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`, `importScripts`, service
workers), remote scripts, styles, fonts, images and tracking code. The allowlist is empty. The
Privacy page explains what the app stores in IndexedDB and `localStorage` and how to delete it.

`vercel.json` sends security headers on every response: a Content Security Policy that allows
only the inline theme bootstrap script (by SHA-256 hash), `nosniff`, `Referrer-Policy:
no-referrer`, a restrictive `Permissions-Policy`, HSTS, `X-Frame-Options: DENY` and
`Cross-Origin-Opener-Policy: same-origin`. `src/lib/security/policy.ts` holds the same values;
a test fails if `vercel.json`, the policy module or the inline script hash drift apart.
`npm run preview` sends the same headers, so the policy can be checked locally. CSP failures go
to the browser console only; there is no report endpoint.

Dependency policy: install from the lockfile with `npm ci`. CI fails on high or critical
advisories in production dependencies (`npm audit --omit=dev --audit-level=high`). Run full
`npm audit` before a release. Use `npm audit fix` for patch or minor fixes and review the
lockfile diff. Do not add a package or an override for a known transitive fix without a test run.
Dev-only advisories that need a major upgrade are tracked as follow-ups; the current Vitest 3
tooling has known advisories that do not ship in the static build.

## Support and licence

The footer and Settings show the app version. Settings has **Report a problem**, which opens
a GitHub issue with a prefilled template, and **Download diagnostics**. The diagnostics file
holds the app version, the browser name and the last 50 redacted app events. It holds no file
content.

LegalMerge is proprietary software. See [LICENSE](LICENSE).

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the defect register and the phases.
