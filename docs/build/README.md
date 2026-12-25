# LegalMerge implementation workbook

Start with **B01**. This is the implementation order for the work remaining after [PR 1](https://github.com/tarunag10/legalmerge/pull/1). It replaces older priority lists where they differ. The current application already has Word field detection, browser and CLI rendering, saved files, template packs, checks and report verification in the CLI. Do not rebuild those features or reopen the resolved mapping, repeat-trace and session corrections. See the [audit](../AUDIT-2026-12.md) for evidence.

## Give a coding model one assignment

Run from the repository root. Node is sufficient for the selector. No package installation, account, model key or generated project is required to read the plan.

```sh
node docs/build/task.mjs --check
node docs/build/task.mjs
node docs/build/task.mjs B01
```

[Task records](TASKS.json) contain file targets, prerequisites, instructions, reviewer, acceptance checks and rollback. [Case records](CASES.json) contain the case inputs and independent expectations. These are specifications to convert to regression tests. They are not completed tests or an application feature. The selector checks structure and references only. [Contracts](CONTRACTS.md) settle input semantics and [packs](PACKS.md) provide worked drafting examples.

### Copy this instruction into the next coding session

> Work in tarunag10/legalmerge. Implement only B01 from docs/build. Substitute a different ID only if I expressly assign it. Read repository instructions, this workbook and the selected task using node docs/build/task.mjs B01. Locate the exact functions and tests on current main. Check prerequisites against merged commits and test evidence, not a model summary. Read the corresponding contract and linked source section. State the expected observable change. Reproduce the problem or add a failing test before product changes. For a baseline task add a passing characterisation test and a deliberate failing mutation without committing the mutation. Preserve current public interfaces and default behaviour unless the task explicitly changes them. Do not update golden files merely to match new output. Keep unrelated files untouched. Do not add services, dependencies, credentials, external actions, legal wording or integrations outside the assignment. If the expected result conflicts with the current code, show the smallest example and identify the specific decision needed. Run the task tests followed by the release checks below. Report exact results, skipped items, residual risk and rollback. Stop after one reviewable change. Do not merge or deploy without authority for that task.

Replace both B01 occurrences for subsequent assignments. If a card is too large for one context, complete one numbered step on a feature branch and hand over the exact next failing test. Keep its status in progress until all acceptance checks pass. The reviewer is responsible for judging the evidence. A model cannot approve its own legal or security conclusions.

## Schedule and source mapping

| Order   | Scope and earlier reference                                                                  | Dependency rule                                                                            |
| ------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| B01–B02 | Characterisation, shared preparation, first slice of LM-21                                   | Start B01 on a clean branch. B02 must retain existing adapters until parity is proven.     |
| B03–B05 | Word instructions, formatting and rendering, LM-11                                           | Parse first, then format, then integrate. Add no generic Word interpreter.                 |
| B06–B10 | Package limits, mappings, recipient selection, atomic CLI and browser checks, LM-12 to LM-14 | Resolve before any unattended output.                                                      |
| B11–B13 | Private mode, local standalone workspace, backups and accessible review, LM-PRO-01 and LM-21 | Migration and restoration are a paired deliverable.                                        |
| B14–B16 | Independent evaluation, evidence bundle and decision controls, LM-X02, LM-X03 and LM-PRO-02  | No controlled export until these pass.                                                     |
| B17–B19 | Authority maintenance, pack exercises, privacy and CI, LM-PRO-03, LM-PRO-04 and LM-22        | Domain owner signs off source use. B19 can start after B01.                                |
| B20–B22 | Paste, settings, offline installation and languages                                          | Optional product tracks. Keep disabled until separately accepted.                          |
| B23–B27 | Adjacent repositories, jobs, API/MCP, AI evaluation and formal checks, LM-X04 through LM-X07 | Conditional private-host work. No live integrations or model calls in this public project. |
| B28     | Pilot and evidence review                                                                    | Requires the core work only. Optional tracks cannot delay or silently enter a pilot.       |

### Assigning work safely

For a sequential build use B01 through B19, then B28. Introduce optional tracks later as justified. Within a track the exact requires list controls. Safe bounded tasks include fixture transcription with independently supplied answers, regression tests, UI copy and small pure functions with fixed examples. Require an experienced reviewer for parsing, decimal behaviour, storage isolation, authentication, approval, legal applicability, archive budgets and migration. A developer may implement a reviewed contract but must not decide an ambiguous legal or security policy.

Do not edit src/App.tsx, preflight.ts, the lockfile, a shared fixture manifest or a schema in two concurrent branches. B03 and B06 can be prepared separately after B01 if file ownership allows. Rebase and rerun parity before integration. The prior standalone Word formatting experiment is not a repository dependency. Implement against the checked-out source and independently verified fixtures. No private patch or external conversation is needed.

## Per-task execution

1. Record base SHA, clean status and affected files. Read the existing tests and current package scripts. Use a separate branch such as build/b01-parity. Review node and lockfile requirements. Establish baseline before installing new dependencies.
2. Write the selected cases as concrete assertions. A W-case about output is a parser assertion in B03, a pure value assertion in B04 and a document assertion in B05. D, Z and X cases are similarly staged. B14 checks integrated outputs. Do not pretend an earlier component alone proves the end result.
3. Add only the smallest required change. File lists include proposed new files. Adjacent tests and the relevant existing documentation belong with the change. Record an explicit reason for any additional production module. Use deterministic synthetic examples, inject time and never rely on live client records.
4. Run focused tests, e.g. `npm test -- src/lib/data/mapping.test.ts`. Build before checking the CLI or running browser tests. The examples below assume a clean checkout with a supported Node version. Use npm ci only in a disposable working copy where replacing node_modules is safe.
5. Inspect the entire diff and compare outputs independently. A failed control must prevent progression even when averages improve. Keep new snapshot versions isolated until reviewed. Never weaken existing checks, flags, audit levels, content security policy or test coverage thresholds.
6. Record separate observed, failed, skipped and unavailable results. Link the exact commit and CI job. A user request to implement one task is not approval to publish legal templates, change live records, send messages or release a product.

```sh
npm ci
node docs/build/task.mjs --check
npm audit --include=dev
npm audit --omit=dev --audit-level=high
npm run typecheck
npm run lint
npm run build
npm run evals
npx playwright install --with-deps chromium
npm run test:e2e
npm run format:check
git diff --check
git diff --cached --check
```

Run commands individually and record failures. npm run evals includes coverage, performance, bundle and CLI fixtures. Formatting is a separate check. Compare pre-existing formatting issues to the base without rewriting unrelated files. Preserve coverage floors of 85% statements and lines, 80% branches, 90% functions, the 500-row under-six-second performance test, 300 kB gzip initial bundle and existing golden data. The latest pre-workbook checkpoint had 459 unit/integration tests, 21 Chromium cases and 512 CLI comparisons. Counts describe a baseline, never an upper limit. Test rejection and side effects together. A thrown error with a published file is a failure.

## Handoff record and pilot

Put one record in the PR body for each completed assignment. The following is a blank format, not a claim of completion.

```json
{
  "task": "B01",
  "base": null,
  "head": null,
  "requiresEvidence": [],
  "status": "planned",
  "changedFiles": [],
  "caseResults": [],
  "commandsAndExitCodes": [],
  "negativeControl": null,
  "manualChecks": [],
  "unverified": [],
  "rollback": null,
  "reviewerDecision": null,
  "nextFailingTest": null
}
```

Use planned, in_progress, blocked, in_review or accepted. Accepted requires a reviewed change, passing required checks and evidence against each acceptance criterion. Where a manual check is outstanding keep the affected capability unverified. Do not assume all earlier IDs have been accepted because a later ID exists.

For B28 use 20 fictional recipients in two matters. Seed wrong addresses on r04 and r17 plus an expired precedent for the second matter. Compare the approved recipient register against each generated part. Require two recipient holds, one pack-level hold and zero controlled exports from affected batches. Correct inputs with new evidence, rerun, verify old decisions remain invalid, then reconcile exactly 20 unique draft recipients across the two corrected batches. Repeat with a late edit and a restored workspace. Record false alarms, misses, preparation time, review time and recovery outcome separately. A practitioner and an independent technical reviewer must inspect specimens. No standard of legal correctness follows from the timings or the CI result.

## Decisions outside the core build

Keep the application usable without a model, external account or server. An Office add-in, central template catalogue, direct PDF conversion, remote API, hosted database or new language runtime needs a separate decision describing demand, rights, operating costs, data flow and a measurable benefit. Do not port the renderer for novelty. See [interoperability](../INTEROPERABILITY.md) for the pinned neighbouring contracts and [professional use](../PROFESSIONAL-USE.md) for source references.
