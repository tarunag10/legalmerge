# Release and launch

This page holds the Vercel settings, the release checklist, the rollback step and the
production smoke test.

## Versioning

LegalMerge follows semantic versioning: `MAJOR.MINOR.PATCH`.

- `package.json` holds the version. It is the only source.
- Vite, Vitest and the CLI build replace `__APP_VERSION__` with that value.
- The footer and every `merge-report.json` show the same value.
- Each release has a git tag `vX.Y.Z` and a section in [CHANGELOG.md](../CHANGELOG.md).
- A merge rule change also bumps `ALGORITHM_VERSION` in `src/lib/merge/report.ts`.

## Vercel project settings

Set these in the Vercel project (`legalmerge`):

| Setting             | Value                                        |
| ------------------- | -------------------------------------------- |
| Production branch   | `main`                                       |
| Preview deployments | One for each branch and pull request         |
| Node.js version     | 20 (also pinned by `.nvmrc` and `engines`)   |
| Install command     | `npm ci`                                     |
| Build command       | `npm run build`                              |
| Output directory    | `dist`                                       |
| Rewrites            | None. The app has no client-side URL routes. |

`vercel.json` holds the same build commands, the output directory and the security headers.
The app is a single page at `/`. Static files, `robots.txt`, `sitemap.xml` and `og-image.png`
come from `public/` and `dist/`.

## Release checklist

1. Start from a clean `main`. Pull the latest changes.
2. Run `npm ci`.
3. Run the full gate from [docs/EVALS.md](EVALS.md) and both `npm audit --omit=dev --audit-level=high` and `npm audit --include=dev --audit-level=high`. Review the dependency workflow for the release commit.
4. Check that the fixture corpus and golden files did not change by accident:
   `npm run fixtures:build && git diff --exit-code -- fixtures`. If a merge rule changed on
   purpose, run `npm run golden:update`, review the diff, and commit it.
5. Bump `version` in `package.json` and in the two root entries of `package-lock.json`.
6. Move the `## [Unreleased]` notes in `CHANGELOG.md` to `## [X.Y.Z] - YYYY-MM-DD`.
7. Commit the release: `git commit -m "chore: release vX.Y.Z"`.
8. Tag it: `git tag -a vX.Y.Z -m "LegalMerge vX.Y.Z"`.
9. Push `main` and the tag: `git push origin main && git push origin vX.Y.Z`.
10. Wait for the CI run on the tagged commit to pass.
11. Wait for the Vercel production deployment of `main`. Open the deployment URL and check
    the headers with `curl -I https://legalmerge.vercel.app/`.
12. Run the production smoke test below in a fresh browser profile. Record the result in the
    table at the end of this page.
13. Announce the release with the changelog link and the tag.

## Rollback

Vercel keeps every production deployment. To roll back in one action:

1. Open the Vercel project, then **Deployments**.
2. Find the last good deployment with the **Production** label.
3. Open its menu and choose **Instant Rollback** (or **Promote to Production**).

The rollback is live in one action and points the production domain back to the old build.
Then fix the problem on `main` and release again. Do not delete the old deployment.

If the release commit is bad in git, revert it on `main` with a new commit. Do not force push
to `main`.

## Production smoke test

Run this before launch and after each release. Use a fresh browser profile with no saved data.
Use one real `.docx` template that you made and one real `.xlsx` workbook that you made. Do
not use a client file with real personal data.

Time needed: about 30 minutes.

### Test file preparation (5 minutes)

1. Make a `.docx` with a header, a footer, a table with one placeholder and at least three
   `{{Name}}` placeholders. Save it in Word.
2. Make a `.xlsx` with the same column names, three rows, one date cell and one currency
   cell.
3. Close Word and Excel, so the files are not locked.

### Check the site and its privacy (5 minutes)

1. Open `https://legalmerge.vercel.app/` in the fresh profile.
2. Open the browser developer tools. Check that the console has no errors and no Content
   Security Policy violations.
3. In the Network panel, check that every request goes to `legalmerge.vercel.app`. Reload,
   then run a merge and check that no new request goes out.
4. Check the footer shows the version from `package.json`.
5. Open the Guide. Check the Known limits and Compatibility sections are present.
6. Open the Privacy page. Check it matches the storage you see after the run.

### Main flow (10 minutes)

1. Upload the real `.docx`, save it and select it. Check the detected placeholder count.
2. Upload the real `.xlsx`, save it and check the column names and row count.
3. Check the preflight result. If there are warnings, read them.
4. Set the file name pattern to `{{Name}}_{{Index}}`.
5. Choose Generate. Check the progress text and that the step changes to the download step.
6. Download the ZIP and the report.
7. Open two documents from the ZIP in Word and in a second app if you have one (LibreOffice
   or Google Docs). Check the body text, the table, the header and the footer. Check that no
   `{{...}}` text remains.
8. Open `merge-report.json`. Check `appVersion`, `summary`, the output hashes and the preflight
   warnings. Check `generatedAt` is an ISO time.
9. Test one row download.

### Failure and storage checks (7 minutes)

1. Upload a `.csv` with a missing column. Check the amber preflight warning, merge anyway, and
   check the issue label and the report.
2. Upload a `.doc` file renamed to `.docx`. Check the plain message and next step.
3. Reload the page. Check the saved template and data file are still there, then merge one
   document again.
4. Delete one item, then choose Undo within 5 seconds. Check it is back.
5. Open Settings. Turn on Session only, save a new data file, reload, and check it is gone.
6. Open Settings and choose Download diagnostics. Check it holds the version, the browser
   string and recent events, and no file content or names.
7. Choose Report a problem. Check the GitHub issue form opens with a prefilled body. Close
   the tab without submitting.
8. Open Settings and choose Delete all data, then confirm. Check the lists are empty.

### Rollback and release checks (3 minutes)

1. Check the Vercel Deployments page shows the current production deployment and an earlier
   one you could roll back to.
2. Check the latest CI run on `main` is green.
3. Record the result below.

### Smoke test record

| Date       | Version | Browser                                  | Deployment                                      | Result | Notes                                                                                                                                                                                                                                                                                                             |
| ---------- | ------- | ---------------------------------------- | ----------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-15 | 0.1.0   | Chromium 160 (Playwright, fresh profile) | https://legalmerge.vercel.app/ (commit c193b27) | Pass   | Automated run with `plain-letter.docx` and a new 2-row `.xlsx` with a date and a currency cell. Checked merge, ZIP, report, support link, diagnostics, reload persistence and Delete all data. No external requests, console errors or CSP violations. A manual open in desktop Word or LibreOffice was not done. |
