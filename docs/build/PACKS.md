# B18 · ten original drafting exercises

Use fictional data only. These are build specifications for supervised draft correspondence. No official form is reproduced. No sample proves title, execution, authority, service, payment, a deadline or the legal effect of a contract. Use the source links and review rules in [professional use](../PROFESSIONAL-USE.md). Each packet needs its own approved precedent and exact-version record before use on a client matter.

## Files and run order

Create one directory for each ID in fixtures/professional/. Each directory holds a deterministic build.mjs, template.docx, sample.csv, rules.json, expected.json and README.md. Assemble only template.docx, pack.json, sample.csv and README.md into the existing ZIP. Keep rules inside pack.json for distribution. Inspect the TypeScript manifest fields first. Never add a new key or file to the v1 pack without a separate schema change. Test author, rights, provenance and review status independently of pack parsing.

Common required columns are MatterRef, RecipientId and RecipientName. Each example uses synthetic m01, r01 and Morgan Example unless a case specifies otherwise. Require every placeholder in the sentence unless explicitly optional. Render the salutation once as Dear {{RecipientName}}, and the reference on its own line. A reviewer checks the recipient against the matter instructions separately. For ordinary samples provide ready-to-display amounts and dates. Never derive an amount from another field. A body without a header check cannot pass this exercise.

| ID and proposed output          | Additional sample columns                             | Body sentence to render                                                                              | Condition that must hold the batch                                                   |
| ------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| P01 property enquiry            | Title=TEST001, Tenure=whole, Price=£215,000.00        | Please confirm the agreed price of {{Price}} for title {{Title}}.                                    | Different title, part transfer on whole-title path, contrary £215,500.00 instruction |
| P02 client report               | Property=14 Sample Lane, Outstanding=planning reply   | We are awaiting the {{Outstanding}} for {{Property}}.                                                | Unsupported statement that enquiries are complete                                    |
| P03 completion correspondence   | ProposedDate=11 January 2027, Property=14 Sample Lane | Please confirm whether {{ProposedDate}} is suitable for completion of {{Property}}.                  | Unverified date, instruction to confirm completion or change bank details            |
| P04 witness review              | Witness=Ceri Vale, Language=Welsh                     | Please arrange for {{Witness}} to review the draft in {{Language}}.                                  | Missing language, inserted signature or using hearing date as signing date           |
| P05 court application checklist | Court=Commercial Court, Application=extension request | Please confirm the applicable form and supporting evidence for the {{Application}} in the {{Court}}. | Unverified form variant, fee, hearing or filing assertion                            |
| P06 evidence schedule           | CaseRef=EX-001, Items=Letter A;Notice B               | Evidence for {{CaseRef}} followed by individual item paragraphs using the repeat example below       | Missing source ID, duplicated exhibit or out-of-case document                        |
| P07 board meeting papers        | Company=Oak Sample Ltd, Agenda=proposed lease         | Please review the papers for {{Company}} concerning the {{Agenda}}.                                  | Conflict information absent or conclusion that quorum exists                         |
| P08 draft resolution cover      | Company=Oak Sample Ltd, Topic=proposed appointment    | Please review the proposed wording for {{Company}} concerning the {{Topic}}.                         | Unsupported statement that a resolution passed or was signed                         |
| P09 commercial renewal          | Supplier=Elm Example Ltd, Term=12 months              | Please review the proposed term of {{Term}} for {{Supplier}}.                                        | Competing durations, disputed authority or inserted acceptance                       |
| P10 batch reconciliation        | Office=North, Batch=EX-240, Reference=REF-010         | Please check reference {{Reference}} against batch {{Batch}} for {{Office}}.                         | Cross-office member, wrong address, duplicate receipt or unmatched output            |

For P06, create three separate paragraphs containing `{{#each Items}}`, `{{@index}}. {{.}}` and `{{/each}}`. Assert the two visible lines are 1. Letter A and 2. Notice B. Verify item order and one Items trace for the dot field. Use a second list in a separate regression to protect the multi-source fix.

## Worked P01 success and refusal

```csv
MatterRef,RecipientId,RecipientName,Title,Tenure,Price
m01,r01,Morgan Example,TEST001,whole,"£215,000.00"
```

```json
[
  { "kind": "required", "column": "Title", "level": "block" },
  { "kind": "required", "column": "Price", "level": "block" },
  { "kind": "unique", "column": "RecipientId", "level": "block" }
]
```

The example rules cover three column checks only. Add required checks for the common columns and Tenure. The proposed policy layer separately verifies scope, rights, evidence and conflict. It must not pretend a required or unique rule checks title or currency.

Expected sentence is “Please confirm the agreed price of £215,000.00 for title TEST001.” Require one price occurrence in that sentence, exactly one letter for r01, no terms from another record, no signature and no claim of completion. The state is awaiting review. In the conflict variant, add a second current instruction for £215,500.00 linked to the same proposed price. Expected state is held with EVIDENCE_CONFLICT and zero controlled exports. Never resolve by taking the more recent document without a recorded supersession decision.

## Forty minimum pack evaluations

For each pack P01 through P10 generate four distinct test records. Use IDs such as P01-OK, P01-MISSING, P01-CONFLICT and P01-SCOPE. Keep these separate from the 76 core specifications.

1. OK uses the given values with current authorised provenance. Compare exact text, recipient, header, filename and no external action. Require awaiting review.
2. MISSING removes the first additional required column. Expect REQUIRED_MISSING, identify the field and hold export. Do not source the value from a prior run.
3. CONFLICT supplies contradictory current evidence for the material fact indicated above. Expect EVIDENCE_CONFLICT or the precisely defined specialist blocker in the independently authored expected.json. Choose one before running. No silent tie-break.
4. SCOPE supplies an otherwise valid reference from m02 while opening m01. Expect MATTER_MISMATCH, no display of foreign content, no output and no leakage into the next case.

Store per-case ID, input paths, template version and digest, policy version, evidence references, exact body assertions, forbidden strings, expected issue codes, decision, document count and controlled export count. Link each case in the root fixture index. Have a different reviewer sign off the expected outcomes. A failed critical case removes the pack from governed selection even if the other 39 pass.
