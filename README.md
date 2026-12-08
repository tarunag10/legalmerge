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
including placeholders that Word splits across runs. It is covered by 39 unit tests. Still to do:
move the merge into a Web Worker, add the run report, read real `.xlsx` files, and replace the
`localStorage` storage. See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the defect
register and the phases.
