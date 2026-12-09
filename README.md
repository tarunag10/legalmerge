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

CI runs typecheck, lint, tests and build on every push and pull request
(`.github/workflows/ci.yml`).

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
The result list has a search box, the merged text of each document and the issues for each row. See
[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the defect register and the phases.
