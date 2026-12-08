# LegalMerge

Client-side mail merge for Word templates. Upload a `.docx` with `{{placeholders}}`, add
`.csv`, `.tsv` or `.xlsx` data, generate one document per row, download as individual files or
a ZIP. All processing stays in the browser.

Stack: React 19, TypeScript, Vite 7, Tailwind CSS 4, JSZip. Static deploy on Vercel.

```bash
npm ci
npm run dev      # local dev server
npm run build    # typecheck + production build
```

Known state: the merge engine works for the document body, headers, footers and text boxes,
including placeholders that Word splits across runs. The merge runs in a Web Worker with progress
and a Cancel button. Each run also builds a `merge-report.json` with the SHA-256 hash of the
template, the data, and every output, plus the issues found. Data files are read with Papa Parse
(`.csv`, `.tsv`, `.txt`) and SheetJS (`.xlsx`), so quoted commas, a byte order mark, CRLF line
endings and Excel shared strings all work. Saved templates live in IndexedDB as real file content,
so a large `.docx` no longer hits the small `localStorage` quota, and templates saved by older
versions move over once on start. It is covered by 97 unit tests. Data files still use
`localStorage` until Phase 3 is finished. See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for
the defect register and the phases.
