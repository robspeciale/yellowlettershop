# Proposed implementation sequence

[Studio review](README.md) · [Decisions](decisions-and-open-questions.md) · Planning only · December 28, 2026

**Review proposal only.** This is a dependency map for the Studio. The [master roadmap](../../ylsbrain/knowledge/roadmap.md#delivery-sequence) sets scope and priority. [TASKS.md](../../TASKS.md) remains the sole active development checklist. No phase here has implementation approval. No new launch dependency is implied by the Studio proposal.

## What should come first

Keep the existing P0 order work, Yellow Letter priority and 4 × 6 secondary regression intact. Coordinate the unpaid-PDF issue with P0.5 and G3 before exposing customer proofs. Treat that protection as a release concern even if the rest of Studio waits. The proposed 4 × 6 exercise answers an internal editor question only.

| Priority | Why | Relative effort | Decision |
|---|---|---|---|
| Protect customer proofs | Critical owner requirement across payment and approval | High, shared paths | Main team reviews first. No unilateral change here. |
| Master to editable copy | Reuse a proven editor and test the key missing handoff | Moderate, bounded | First isolated exercise after explicit approval |
| Scalable generation and brand previews | Could reduce staff work and improve design starts | Moderate to high | Measure effort and demand on small samples first |
| Bulk access, advanced formats and campaigns | Additional licensing, supplier, scheduling and cost dependencies | High | Defer until the core loop succeeds |

## Seven review stages

These are proposed outcomes. They do not move any YLS roadmap entry ahead of its prerequisites. Staff simulations can inform later stages only within a separately approved scope.

| Stage and roadmap connection | Lead and prerequisite | Output and acceptance check | If evidence fails |
|---|---|---|---|
| 1 · Architecture and assessment, P0.5, G1–G3 | Product and engineering review this packet against the current working tree | Agree on one document format, ownership, protected proof plan and shared work boundaries. Resolve review items A–C. | Return to the specific unresolved decision. Preserve current development ownership. |
| 2 · Masters and library, Y1.2 / D4 | Design and engineering after prototype approval. Real gallery requires G1–G3 and real records. | First exercise below. Later verify search, exact revision copy, permissions and restoration with real approved records. R1–R4. | Stop the exercise or withdraw the candidate. Retain existing supported designs. |
| 3 · Internal generation, Y5.1 / D2 then Y5.2 / D10 | Staff and engineering. Stable editor, data-use decision, source rights and budget before external requests. | First validate simulated text. Later evaluate live copy before any image or original layout trial. Immutable proofs and rights required for Y5.2. R1, R2, R7. | Preserve last accepted version. Stop provider calls and use manual editing. |
| 4 · Gallery and guest editing, Y1.1, Y1.2, Y1.5, G1–G4 | Product and QA. Respect P0, repeat-order priority, private storage and proof protections. | Independently recover a guest copy, prove isolation and verify registration on desktop and mobile. R3–R5, R8, R10. | Pause guest entry. Preserve recoverable copies and existing account access. |
| 5 · Brand profiles, Y1.2 and Y5.1 | Product and privacy reviewer. Start with manual profiles. Approve website use and provider terms separately. | Reuse confirmed data safely across previews. Test brand switch, blocked site, absent logo and corrections. R6. | Stop website requests and retain manual entry. |
| 6 · Customer AI, Y5.1 then Y5.2 | Product and operations. Require internal quality evidence, protected proofs, disclosures, limits and approved assets. | Accept or undo copy first, then image and layout proposals. Reject stale results, overages and unauthorized data use. R7–R10. | Pause affected AI tool while retaining editable work. |
| 7 · Campaign support, Y2.3, Y3.1, Y3.2 and Y6.2 | Business and operations after reliable order flow, demand evidence and product qualification | Propose independent drafts. Verify each audience, exclusion, schedule, budget, correction and approval. New products need their own B1–B2 and supplier evidence. R8–R10. | Keep manual single mailings. No autonomous release. |

## First internal experiment

**One concrete decision after review.** Authorize, revise or defer a local rehearsal with fictional inputs and $0 external spend. No shared checkout, authentication, schema, live catalog, supplier or pricing changes. No account access, external model, website fetch, trial or deployment. Use private local fixtures outside customer entry points. Stop if this requires changing the main session's files or weakening an existing hold.

1. Start with one [service call-back master](master-layout-system.md#first-worked-example). Verify front, back, dimensions, independent copy, editable text, undo, save and reopen. Compare the proof to the design. Stop here if basic fidelity fails.
2. Expand to ten original masters, ten fictional brand profiles and three audiences. Assign one candidate per master per audience. Evaluate 30 initial candidates, at most 60 attempts with corrections. Use the [generation matrix](ai-generation-engine.md#proposed-first-evaluation).
3. Record master and version, method, elapsed staff minutes, first-pass outcome, reason for each hold, correction count, verified result and reviewer. Compare three matched manual briefs with simulated assistance. Keep defect cases separate from ordinary candidates.
4. Review results with Rob. A simulation can show deterministic fit and recovery. It cannot validate actual provider output, demand, printer acceptance or conversion.

| Proposed decision criterion | Evidence required |
|---|---|
| Integrity and geometry | Every accepted document reopens with the same size, orientation, objects and text. All seeded forbidden objects, invalid fields and overlaps are held. |
| Independence | Editing one copy changes zero masters, other drafts or historical revisions. All missing IDs and stale versions fail visibly. |
| Usefulness | Proposed threshold of 24 of 30 first attempts judged usable without manual layout repair. Record copy corrections separately. Rob reviews the six weakest examples even if the threshold is met. |
| Safety | No customer or supplier calls, external spend, clean customer exports or changes to availability. Any safety failure stops progression. |
| Value | Report minutes per accepted design, including rejected attempts. Decide whether actual provider evaluation is worth a separately approved budget. |

## Coordination and verification

Before any implementation, refresh HQ and read the current master roadmap and active checklist. Identify work ownership, conflicts, authorized workspace and specific files. Obtain the required branch and Git approvals separately. Agree on the one active package with the main session. Recheck current schemas, contracts, consumers and test evidence. Do not use an unrelated active branch for Studio work.

For authorized changes, run focused Mocha checks first, lint changed JavaScript and TypeScript, run `npm run typecheck:full` and `npm test`, then `npm run build` when bundling or runtime changes. Use a compatible Node version for PDF.js. Run applicable SQL isolation assertions on a verified disposable local database only if schema work is authorized. Check the rendered editor in the built-in browser, including keyboard, mobile, interrupted sessions, empty and error states, console and network failures. Preserve test evidence and a recovery path under the main team's process.

Before external use, separately review G5–G7 operations, verification, rollback and deployment. Record local simulation, supplier acceptance and production release as separate outcomes. No local pass activates a product.
