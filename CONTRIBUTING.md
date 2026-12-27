# Contributing

LegalMerge is proprietary software. See [LICENSE](LICENSE). Open an issue before you start a
large change, so the design can be agreed first.

## Set up

Use Node 20 or newer (`.nvmrc` holds `20`).

```bash
npm ci
npm run dev
```

## Before a pull request

Run the checks that match your change. The full gate is:

```bash
npm run format:check
npm run typecheck
npm run lint
npm run test:coverage
npm run test:perf
npm run build
npm run check:bundle
npm run eval:cli
npm run test:e2e
npm audit --omit=dev --audit-level=high
```

The first Playwright run needs Chromium: `npx playwright install chromium`. On Linux without
user namespaces, set `PW_NO_SANDBOX=1`.

## Rules

- Keep the app static. It has no backend, no accounts and no database.
- Do not add network requests, remote scripts, fonts, styles, images or analytics. The guard
  test in `src/lib/security/no-network.test.ts` fails if you do.
- Every user-facing failure needs one plain sentence and a next step.
- Keep controls labelled and keyboard reachable. `npm run test:e2e` runs axe on the main
  pages.
- Do not log file content. App events hold counts and steps only.
- Add or change tests for behaviour changes.

## Fixtures and golden files

`fixtures/` is a fixed corpus. Treat a change there as a merge rule change:

1. Change `scripts/make-fixtures.mjs` only when you mean to change a fixture.
2. Run `npm run fixtures:build`.
3. Run `npm run golden:update`.
4. Review `git diff -- fixtures/golden`. Commit the fixture bytes, `manifest.json` and the
   text snapshots together.

Do not edit `fixtures/golden/manifest.json` by hand.

## Versions and releases

Version and release steps are in [docs/RELEASE.md](docs/RELEASE.md). Add a note under
`## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md) for each user-visible change.
