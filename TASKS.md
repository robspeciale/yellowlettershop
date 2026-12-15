# YLS active work

[Master roadmap](ylsbrain/knowledge/roadmap.md#delivery-sequence) · [Development history](docs/development-history.md)

## P0.9 · Local 4×6 postcard qualification

**Local simulations passed · Supplier and launch checks open.** The owner selected 4×6 for local testing. Keep the catalog closed. See the [test record](docs/development-history.md#postcard-4x6-local-qualification) and [roadmap decisions](ylsbrain/knowledge/roadmap.md#decision-register).

- [x] Check local rates and vendor configuration. Keep product approval separate from local qualification.
- [x] Verify the two-sided 6-inch wide, 4-inch high PDF, trim, bleed, static content and reserved mailing space.
- [x] Exercise manual, upload, saved list, exclusions, quote, approval, rejection, retry and refund. Verify outgoing data offline.
- [x] Run regression tests, lint, type checks and build. Record limitations, recovery and next review.
- [ ] Confirm the actual stock, finish, color, postal layout, quantities, costs and payment rules. Resolve how to specify the stock and finish.
- [ ] Verify the local YLS database and test the signed-in browser flow with synthetic data. Check both proof sides, recovery after interruption and duplicate prevention. Keep real provider calls disabled.
- [ ] Get separate approval before printer contact, spending or any external rehearsal. Verify a matching accepted job, customer notices and recovery before release.

**Next review.** Confirm B1 and B2 with the owner. Treat 14 pt matte, first-class stamps, the simulated supplier and $1.18 per piece as test assumptions. Keep the supplier check, customer rehearsal and release open. Retain the holds below.

### Prior P0.1–P0.3 evidence and continuing holds

- [x] Check local order and payment totals. Identify missing payment and printer evidence without calling a provider.
- [x] Bind one payment attempt to each owner, draft and quote. Test duplicate requests, a failed insert and a lost capture reply with local substitutes.
- [x] Check artwork, price, recipients, exclusions and approval before authorization and capture. Stop when the proof, count or rights change.
- [x] Verify local refund reservations, balance limits and concurrent updates. Retain unresolved webhook receipts and test replay.
- [x] Recheck recipients after staging on the shared printer path. Test missing legacy evidence, changed recipients and repeated exclusion checks locally.
- [x] Verify canceled orders without proofs cannot capture. Exercise stale draft and proof recovery.
- [x] Record local checks and limits in development history. Keep the production and supplier checks open.
- [ ] Reconcile prior references before any retry. Two local authorizations lack mode and expiry evidence. Six captures lack recorded printer acceptance.
- [ ] Prove the customer and staff recovery paths against the approved product. Include interrupted authorization, challenge, decline, expiry, disputes and partial refunds.
- [ ] Agree the cutoff and escalation rules. Test timely release, notifications, dispute resolution and fresh consent after changes. Prove changed orders cannot use prior payment or approval.
- [ ] Verify a fresh database install, additional permission and list histories, and all remaining G1–G7 checks before release.

**Prior payment follow-up.** Review the exceptions from `scripts/order-review.sql` with the owner. Match each to the original environment and provider evidence before changing anything. Keep unmatched items in review. Confirm B1, B2, B5 and B6 before approving customer orders.

**Recovery.** Pause checkout and handoff. Keep attempts, proof files, payment records and validation receipts. Reconcile each reference before any release, refund, new hold or dispatch. For a changed mailing require a new quote, proof and consent. Never replay a supplier request of unknown outcome.

**Limits.** Use local simulations and Stripe test mode only. No spending, printer contact, external writes, production changes or release. The owner authorized one local commit of the four development documents. Keep code changes uncommitted. Any further Git action requires separate approval. No Tessaras changes.

### Remaining work in roadmap order

1. **P0.0b–c and G1–G4.** Confirm actual rates and print support. Check account isolation, imports, list history and saved designs. The default now waits for the first approved format.
2. **P0.4–P0.7 and remaining P0.3.** Verify batch and reuse costs, private proof delivery, final production files, exclusions on every retry, actual supplier acceptance and recovery. Verify that deleted or reimported data cannot undo exclusions.
3. **P0.8–P0.9 and G5–G7.** Assign responders and deadlines. Test alert delivery, recovery and a complete pilot before release.

Retain the [six original checks](ylsbrain/knowledge/roadmap.md#original-open-checks). B3 excludes new single-address checks. Keep genuine batches, eligible reuse and verified one-piece orders in the regression suite. Batch access, fees and limits remain open.
