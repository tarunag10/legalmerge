# Implementation contracts

These are proposed interfaces. Existing public functions and v1 file formats remain valid. Names below are fixed for the first implementation unless a reviewed design change records why they cannot work. The ordinary mode keeps current semantics. The proposed governed profile can hold a batch before controlled export. Do not label an ordinary download approved.

## B01–B02 · inputs, decisions and documents

Begin with the first four fixtures selected by the existing CLI script. Read its actual fixture flags. Use `npm run build` before invoking that CLI. For example, run the following in a disposable checkout with an unused destination.

```sh
npm run cli -- merge --template fixtures/templates/plain-letter.docx --data fixtures/data/clients.csv --pattern 'Document_{{Index}}' --missing keep --out .work/parity-01 --report
```

Check four DOCX files and the separate report. Inspect Document_1.docx for “Dear Priya Shah,”. Compare the library result for the same effective data. Do not assume full ZIP bytes or a clocked JSON file agree. Compare exact DOCX bytes. Evaluate the report's own digest on each original before comparing stable fields.

```ts
type SourceRef = {
  inputId: string;
  sheet: string | null;
  sourceRecord: number;
  sourceColumn: number;
};
type Finding = {
  code: string;
  severity: 'info' | 'warn' | 'block';
  recipientId?: string;
  fieldId?: string;
  part?: string;
};
type Projection = {
  recipientId: string;
  outputOrdinal: number;
  sourceRecord: number;
  row: Record<string, string>;
};
type Prepared =
  | { state: 'held'; revision: string; findings: readonly Finding[] }
  | {
      state: 'ready';
      revision: string;
      findings: readonly Finding[];
      report: PreflightReport;
      rows: readonly Projection[];
      template: Uint8Array;
      columnMap: Record<string, string | null>;
    };
```

Place the new types in src/lib/merge/prepare.ts. Import the existing PreflightReport, MissingBehaviour, DataRule, FillValues and MappingOverrides. Core input is template bytes, parsed dataset with optional source index, explicit mode, ordered selection, overrides, fills, rules, pattern, missing policy and a caller revision. Avoid browser File, UI hooks, Node paths and inline callbacks in the serialised snapshot. SourceRecord is 1-based including header and blank records. A quoted newline stays in one CSV record. SourceColumn is 1-based. Output ordinal and v1 trace row remain 1-based within the selected batch. Never join on a display name. B02 may use source-order synthetic IDs for parity only. B07 and B08 must replace them with checked references for governed use.

1. Copy inputs, check size and parse. Detect invalid or duplicate IDs, mismatched row counts, unknown mappings, unknown selection members and empty final selection. These are blocking in governed mode.
2. Resolve all mappings against the unmodified dataset. Bind fills to original row identity before applying selection. Translate keys for selected rows only after the association is known. A fill for row 3 must not move to row 1 when row 1 is removed. Editing the template or changing the data clears stale fills.
3. Build two views. Source rules see actual mapped source-cell corrections only. Rendered checks see the final projection after unbound fills. A disconnected party does not inherit its prior value. Unmapped source columns may still serve an explicitly authorised alias. Document-field rules and source-column rules are distinct.
4. Calculate output names, block truth and repeat counts using exactly the projected rows to be merged. Compare generated names after sanitisation, case and Unicode normalisation. Existing duplicate suffixing is fine for ordinary mode. In governed mode require explicit resolution if identity would be ambiguous.
5. Return held on any blocking issue. Warnings require recorded disposition before controlled export. Hold malformed inputs with a stable code and a human-readable next action. Do not return data-bearing error text in diagnostics.
6. The UI binds one immutable revision to the active worker. Reject late progress or completion. A transient component re-render must never change legal state. Guard click, shortcut, retry, fallback and CLI using the same predicate. A successful draft does not confer approval.

### B03–B05 · first supported Word subset

Treat this as a narrow implementation target, pending desktop comparison. Parse existing field code before normalisation. Preserve separate occurrence IDs as part name plus ordinal. Derive clone IDs by appending the repeat index path. Use a tokenised parser with explicit states for instruction, quoted argument and switch. Compose split instruction fragments before decoding escapes. Distinguish Word field instructions from visible bracket syntax. Never apply a field instruction embedded in a cell value.

| Input instruction                         | Value          | Expected visible text           |
| ----------------------------------------- | -------------- | ------------------------------- |
| `MERGEFIELD Completion \@ "d MMMM yyyy"`  | 2028-02-29     | 29 February 2028                |
| `MERGEFIELD Completion \@ "dd/MM/yyyy"`   | 2028-02-29     | 29/02/2028                      |
| `MERGEFIELD Price \# "£#,##0.00"`         | 001250.50      | £1,250.50                       |
| `MERGEFIELD Price \# "#,##0.00"`          | -1200.5        | -1,200.50                       |
| `MERGEFIELD Note \b "(" \f ")"`           | A & B          | (A & B)                         |
| `MERGEFIELD Note \b "(" \f ")"`           | present, empty | empty                           |
| `MERGEFIELD "Client Name" \* MERGEFORMAT` | Cedar Ltd      | Cedar Ltd in result-run styling |

Use a tagged union with ok and value or error and code. Accept ISO YYYY-MM-DD strings for date pictures only. Years 0001–9999. Leap if divisible by 4 and either indivisible by 100 or divisible by 400. Use the fixed English month list for the documented picture. Reject a timezone, time component or ambiguous date. Distinguish absent field, present empty and zero. Process missing policy before rendering. Require independent required-value checks. Accept amounts as optional minus, at least one ASCII digit, optional dot with one or two fractional digits. First profile allows 1–30 integer digits. Strip excess leading zeroes, group from the right, pad fractional digits and display zero without a negative sign. Reject exponent, separators in source, symbols, binary float conversion and excess precision. GBP pictures require a confirmed GBP context. No exchange rate, tax calculation or legal interpretation. Unknown pictures, money units or signs outside the validated subset require review.

Use one optional prefix and suffix each. Treat whitespace-only optional text as empty in this proposed profile. Space within non-empty text is preserved. Reject duplicate instructions, date plus number, broken quoting and unsupported switches. Keep ordinary brace placeholders unchanged. Preserve tables, character style, spacing and part relationships. Kill the test if two pictures for one value both render the same display string. Record the observed behaviour of Word for each supported version before widening the grammar.

## B06–B10 · limits and release boundaries

Keep the documented 20,000 entries and 200 MiB expanded ceilings, plus stricter existing pack limits. Use a test-injected accounting object with consumeEntry, consumeBytes, enterNested and cancel. Do not double-charge chunks within one stream. A compressed inner package counts as bytes read from its parent and its expansion counts again. Reject unsupported nested packages. Choose production batch memory and time limits after recording peak memory on the target devices. Until then, leave governed large-batch mode off. Reject missing budget configuration. Split integration with the streaming reader into its own reviewed change if a dependency is needed.

For each output, compare expected recipient ID, source position, selected group, final filename and byte hash with the staged manifest. Require one occurrence of each intended recipient and zero others. Check document body, headers, footers, notes, comments, tracked deletions, hidden text, links and existing embedded material. If a part cannot be assessed by the reader, hold it for manual inspection. Body preview and hashing alone cannot certify this check.

Use the existing CLI reader for v1 verification. An independent external report is required even if the ZIP carries one. Report digest mismatch, unlisted entry or missing member is a hard failure. For atomic output, reject non-local and unverified filesystem semantics. A previous job's lock must not be broken solely because it is old. Record a recovery outcome and require owner confirmation for ambiguous files.

## B11–B13, B20–B22 · storage

Open a private workspace before constructing IndexedDB or migrating legacy data. A caller must explicitly open the saved workspace. Preserve the existing Session only preference as a different feature. On startup never infer an authenticated user from an opaque browser ID. Each new store uses a versioned schema in db.ts.

| Store        | Key                                          | Minimum record                                                           |
| ------------ | -------------------------------------------- | ------------------------------------------------------------------------ |
| matters      | matterId                                     | revision, status, display label, jurisdiction, createdAt, updatedAt      |
| matterFiles  | matterId, fileId, version                    | kind, original byte digest, protected content reference, createdAt       |
| draftRuns    | matterId, runId, revision                    | ordered selection, prepared hash, policy ID, findings, output references |
| reviewEvents | matterId, runId, sequence                    | event ID, actor reference, action, snapshot hash, reason code, instant   |
| presets      | matterId, templateDigest, sourceLayoutDigest | mapping coordinates, worksheet ID, pattern, rule version                 |

Add a by-matter index to every child store. Use compound IndexedDB keys. Keep template and dataset v2 stores intact. Include explicit foreign-key checks in the transaction. Increment revision exactly once. Reject edits to closed matters. A successful reopen appends an event and invalidates stale review. Process large hashes before opening the transaction and compare the parent revision again inside it. Notify sibling tabs only of changed opaque IDs. A local event store is useful history but cannot provide tamper-proof identity.

Backup format v1 contains schema version, export ID, original matter ID, file lengths and hashes, reference graph, audit history, product version and export time. Use organisation-approved protected storage. Never invent an encryption scheme. Do not provide unattended backup until encryption, recovery ownership and deletion policy are approved. Restore in quarantine, verify every record before committing, allocate new IDs, keep the original mapping privately and mark previous approvals historical. On quota failure keep the original workspace unchanged. Delete only authorised records after checking retention and holds. Browser deletion cannot recall downloaded copies.

## B15–B18 · evidence and decisions

The independent bundle contract in [LM-X03](../INTEROPERABILITY.md) applies to every adapter. Require UTF-8, strict duplicate-key detection, maximum 2 MiB, maximum depth 16, lowercase 64-hex hashes, positive integer versions, unique opaque IDs and no unknown keys. Use canonical serialisation under a versioned standard, e.g. a reviewed RFC 8785 implementation for metadata. Hash original document bytes exactly. Never change the v1 report canonicaliser or imply the report is a signature. Unavailable original data bytes have an explicit unavailable state. No synthetic replacement hash.

A decision binds matter ID, run ID, input versions, exact template, ordered recipient IDs, input byte digests, effective rows, corrections and their origins, rules, policy, capture time basis, engine version, report bytes, ordered outputs and warning dispositions. Record actor and decision time separately. All time providers are injected in tests. Use UTC instants for events and explicit local calendar dates for applicability.

| Current state    | Request and conditions                                                                                        | Result                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Draft            | Prepare with missing evidence, conflict or unknown required field                                             | Held with all applicable reasons                 |
| Draft            | Checks pass, draft rendered and manifest matches                                                              | Awaiting review                                  |
| Held             | Correct with new revision                                                                                     | New draft, old decision historical               |
| Awaiting review  | Local user confirms without trusted identity                                                                  | Acknowledged locally, controlled export disabled |
| Awaiting review  | Verified reviewer with authority, distinct where required, exact snapshot, no blocker, every warning resolved | Reviewed draft                                   |
| Reviewed draft   | Recheck authorised actor, current version, live identity, exact output set and no cancellation                | Allow this controlled file export only           |
| Any active state | Cancel, supersede, restore, source expiry or content change                                                   | Revoke existing capability, require new review   |
| Any state        | Email, payment, service, filing, signature or legal acceptance                                                | Denied                                           |

Evaluate input validity and scope before positive decisions. Cancellation, mismatch and blockers win over an approval flag. Reject requests not listed above. Test the full transition matrix including repeated events. A reviewed draft is never evidence of completion of a legal step.

Pack register keys are pack ID, version, jurisdiction and byte digest. Require author, exact official URL, document ID, permissible use, attribution, retrieval time, raw and normalised text hashes, layout check, affected fields, effectiveFrom inclusive, effectiveTo exclusive or explicitly open-ended, governing event, transition rule, source reviewer, decision evidence and next review date. Decision states are proposed, reviewed, suspended and retired. Never infer the governing date from upload time. If applicability is unknown stop. See [professional controls](../PROFESSIONAL-USE.md) before creating any template.

## B23–B27 · optional private host

Preserve the pinned profiles in [LM-X04 to X07](../INTEROPERABILITY.md). Host file paths in TASKS.json starting jobs/, formal/ or adapters/ refer to a separately authorised private project. Do not create a backend here. Use a local queue keyed by matter, tool version, input digest and policy. Enforce unique generation at claim, completion and promotion. Reuse an exact replay. Reject a reused key with changed bytes. Only transient I/O may be retried, twice, with bounded backoff. Parsing, permission and evidence failures never retry automatically. All service configuration limits must be explicit and enforced before starting work.

Example private request shape is {"operation":"preview","matterId":"m01","runId":"r01","revision":4}. The identity comes from the authenticated transport. Successful response is {"state":"awaiting_review","revision":4,"issues":[]}. No file paths or document text are required. Return the same denial for absent and unauthorised objects. Reject unknown operations and parameters. Implement validate, preview and inspect only. Do not register or deploy these interfaces as part of a client-side task.

For optional models, allow a proposal with fieldId, sourceId, locator and abstainReason. Accept a complete evidence reference or an abstention, never both. No legal conclusion or free-form action field. Compare three runs per model on the same hidden examples, including deterministic controls. Compute exact valid mappings divided by all answerable fields and correct abstentions divided by all unanswerable fields. Report numerator and denominator. Mark zero denominator untested. Preserve critical errors per run, cost and latency. Require no worse valid coverage than the deterministic baseline and zero critical incidents independently. Human reviewers decide ambiguous cases. No live model credential belongs in the application.
