# LegalMerge

Client-side mail merge for Word templates. Upload a `.docx` with `{{placeholders}}`, add
`.csv`, `.tsv` or `.xlsx` data, generate one document per row, download as individual files or
a ZIP. All processing stays in the browser.

Stack: React 19, TypeScript, Vite 7, Tailwind CSS 4, JSZip. Static deploy on Vercel.

```bash
npm ci
npm run dev         # local dev server
npm run build       # typecheck + production build
npm run typecheck   # TypeScript check only
npm run lint        # ESLint
npm test            # unit tests (Vitest)
npm run format      # Prettier
```

CI runs the production dependency audit, typecheck, lint, tests and build on every push and pull
request (`.github/workflows/ci.yml`).

Known state: the merge engine works for the document body, headers, footers and text boxes,
including placeholders that Word splits across runs. The merge runs in a Web Worker with progress
and a Cancel button. Each run also builds a `merge-report.json` with the SHA-256 hash of the
template, the data, and every output, plus the issues found. Data files are read with Papa Parse
(`.csv`, `.tsv`, `.txt`) and SheetJS (`.xlsx`), so quoted commas, a byte order mark, CRLF line
endings and Excel shared strings all work. Saved templates and saved data files both live in
IndexedDB, as real file content and as JSON, so a big file no longer hits the small `localStorage`
quota. Saved files from older versions move over once on start. A failed save shows a message with
the next step. Delete asks for a confirm and can be undone for 5 seconds, Settings has "Delete all
data" and a session-only switch that skips writes, and a saved template can be exported back to
its original file. Before a merge, a preflight check lists the template parts, matched and unmatched
placeholders, empty values and repeated file names. Green is fine, amber asks first and red blocks.
The result list has a search box, the merged text of each document and the issues for each row.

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

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the defect register and the phases.
