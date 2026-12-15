# Security policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | Yes       |
| < 0.1   | No        |

## Report a vulnerability

Do not open a public issue for a security problem.

Use GitHub private vulnerability reporting:

https://github.com/tarunag10/legalmerge/security/advisories/new

That form is the only security contact. We check it on each working day and acknowledge every
report within 7 days.

Include:

- the app version from the footer, or from `package.json`;
- the browser name and version, or the Node version for the CLI;
- the steps to reproduce the problem;
- the impact you expect;
- a small test file that you made yourself. Do not attach a real client file.

## Scope

LegalMerge runs in the browser and has no backend. A vulnerability in these areas is in scope:

- the `.docx` reader, the merge engine and the XML writer;
- the `.csv`, `.tsv`, `.txt` and `.xlsx` readers;
- IndexedDB storage, saved template export and data deletion;
- Content Security Policy, security headers in `vercel.json`, and the network guard test;
- the CLI in `packages/cli`.

A report that a file is sent to a server, if true, is a critical issue. The app is designed to
make no network request after the page loads.

## Dependency policy

- Install from the lockfile with `npm ci`.
- CI fails on high or critical advisories in production dependencies with
  `npm audit --omit=dev --audit-level=high`.
- Run full `npm audit` before a release. Use `npm audit fix` for patch or minor fixes and
  review the lockfile diff.
- Do not add a package or an override for a known transitive fix without a full test run.
- Dev-only advisories that need a major upgrade are tracked as follow-ups. They do not ship in
  the static build.
