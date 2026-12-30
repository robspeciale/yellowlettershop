# Redstone proof review and written approval

December 21, 2026 · [Master roadmap](../ylsbrain/knowledge/roadmap.md#p01-through-p09) · [Requirements and API findings](redstone-requirements.md) · [Stages 1 and 2](../docs/development-history.md#redstone-proof-preparation-and-comparison) · [Stage 3 evidence](../docs/development-history.md#local-shadow-review)

## Decision boundaries

1. The customer approves the exact private proof. Close new approvals and captures four hours before the card hold expires.
2. Capture payment once. Independently confirm the amount, currency, order, owner and revision. Resolve unknown results before acting.
3. Check the current list, exclusions, payment, cancellation and holds. Only submit for proof preparation when Redstone has verified a mandatory production hold.
4. Check the latest Redstone proof against the original customer approval. An order receipt cannot authorize printing.
5. Check eligibility again immediately before the written decision. Stop on a changed approval, list, revision, refund, dispute, cancellation or hold.
6. Require specific approval for the supplier job and current proof revision. Confirm receipt before treating the release as complete. Notify the configured parties once.

Rob requires written approval. The [API guide](https://redstonemail.com/apis/documentation#proof-decisions) describes a decision that advances production. Verify the legal and operational effect with Redstone for YLS. No live action, email, automatic decision, real data evaluation or deployment is enabled by this document.

## Supplier approval and revision checks

**Current manual process · B5/B6.** Rob uploads the artwork and list through Redstone's website. Redstone emails PDF proofs, sometimes grouped in a ZIP. Rob replies “Approved” or describes corrections. He repeats the review for each revision, then separately approves the order on the website. Rob reports no proof preparation charge and a hold for both initial and revised proofs. These observations cover today's manual process only.

[Freddie confirmed on February 3](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19c25e69571c8764) that job-board approval alone still required written approval to process payment. Track written proof approval and website order approval separately from each other and from YLS customer payment capture. Neither supplier step alone proves both occurred.

**December 21 supplier notice.** [Marquis's email footer](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a299f07561ba3c5) requires written proof approval by email and places responsibility for proof approval, content compliance and post-print errors on the client. It disclaims responsibility for late or misdirected USPS mail. The message itself grants no production approval. Keep the written email and separate portal confirmation as distinct evidence. An API response alone cannot satisfy the current workflow. Require written Redstone confirmation of any replacement, its exact effects and the current revision before changing this rule. Never send a second decision by email after an uncertain API response.

**December 21 evidence.** The review covered Gmail messages, attachment names and file sizes. It did not compare rendered artwork with final proofs. The original artwork was submitted through the portal. Use fictional equivalents for local checks. Keep actual artwork, mailing lists, invoices and proof files out of test fixtures.

| Example | Observed change | Required test |
| --- | --- | --- |
| [Marquis · spacing](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a0f486b2e8344e6) | Letter and envelope PDF names stayed identical while their byte counts changed. | Detect different content under the same name. |
| [Marquis · formatting and QR placement](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a19d29d8a7d9e57) | The letter suffix changed from TA to YB to MG. | Reject stale and out-of-order revisions regardless of suffix. |
| [Marquis · disclosure color](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a2661ac11c62b55) | Letter changed from MF to MG. Envelope retained its name and size. | Verify the complete set, including unchanged-looking files. |
| [Marquis · postcard](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1996345c2449b9b2) | Moving container and sequence numbers produced a near-identical filename with different spacing. | Never use normalized filenames as revision IDs. |
| [Freddie · name and address formatting](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19db71697ae9d779) | Three different-sized proof packages used the same ZIP name. | Retain each version and verify individual files. Hold unsupported archives for private review. |
| [Freddie · photo replacement](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19c0aec4c5220f54) | The initial ZIP covered multiple letters. A corrected PDF for one item was [sent again](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19c0fff49be6589b) with the same name and size. | Distinguish possible resends from corrections. A partial approval cannot release the entire job. |

**Target API workflow · supplier capability confirmed.** [Travis's December 21 replies](redstone-requirements.md#december-21-api-reply) permit automatic download, approval, denial with notes and API order release. Test each effect separately with fictional data. Keep manual approval until YLS verifies written email equivalence, portal release, supplier payment and revision-specific receipts. Free sandbox availability does not authorize use.

1. Bind each authenticated delivery to the correct tenant, order, supplier job, current revision and complete expected files. Verify each digest independently. Neither arrival order, filename, size nor digest alone establishes the latest authorized version.
2. On correction, keep the job held. Retire the old decision key and require a new verified revision and key. Recompare against the original approval. Obtain fresh customer consent for changed customer content. Rob must approve correction requests before transmission.
3. Treat API approval as potentially releasing production immediately. Keep production release manual. Require Redstone to confirm the hold, written authorization, payment effect and website equivalent before enabling any supplier decision. Record both confirmations against the current revision, or one receipt only if Redstone explicitly confirms it satisfies both.
4. Test either confirmation missing, an old key after revision, a duplicate notification and a lost order or decision response. Hold ambiguous outcomes. Reconcile the original reference and receipt with Redstone before any retry. Never switch channels to repeat an uncertain action.

## Fictional notification exercise

The [form parser](../lib/fulfillment/proof-delivery.ts) treats the
Redstone job number as a lookup hint. The form alone remains unassociated.
Repeated dotted URL fields and the earlier bracketed arrays are fictional
encodings. Mixed syntax fails. No network request follows a link.

The [bundle](../lib/fulfillment/proof-bundle.ts) requires a simulated
trusted source and one independent current job lookup. Match the tenant,
order, revision, key and all expected local PDFs. Reject ambiguous or
partial deliveries. A repeated valid form cannot create another revision.
Only an independently confirmed rejection retires the key as a correction.
Hold the job until a newer complete revision with a different key passes
review. A key, a note or an API receipt never grants payment or release.
See the [fictional checks](../tests/fulfillment/proof-notification.test.ts).

## Fictional revision and receipt exercise

**December 21, 2026 · B5/B6 · P0.7–P0.9.** No supplier files or network
access are needed. Run `node tests/fulfillment/fictional-proof-revisions.mjs`
on the local PDF runtime. Use `node scripts/check-redstone-proofs.mjs`
for the earlier proof and correction regression. The default Mocha suite
also runs the [bundle checks](../tests/fulfillment/proof-bundle.test.ts)
and [decision checks](../tests/fulfillment/proof-bundle-review.test.ts).

1. A separate fictional lookup registers tenant, owner, order, job, product,
   mailing list, original approval, revision, one-time decision key and
   required file digests. Check every slot. Filenames, suffixes, byte counts
   and ZIP labels are descriptive only. The exercise receives separate
   PDFs. It does not extract ZIP files. A new verified registration retires
   the old key immediately, before the next delivery.
2. Compare each admitted piece against its original customer proof and
   independently prepared merge. Named regions locate changes without
   hiding any pixels or relaxing the total tolerance. Distinguish a defect
   that persists from one that returns after correction. Missing pages,
   incomplete files or uncertain comparisons cannot resolve earlier issues.
3. The [offline review](../lib/fulfillment/proof-bundle-review.ts) qualifies
   only static `postcard_4x6` pieces for one fictional proof record. Generic
   letter and envelope file checks establish membership only. They do not
   qualify letter layouts, folds, envelope fit or postal clearances.
4. Check current customer approval, confirmed capture, supplier receipt,
   mandatory hold, list and order eligibility at each decision. The owner
   simulates written approval first. Require its exact receipt before the
   separate simulated portal decision. A timeout blocks repeats and channel
   changes. A late receipt can settle its original history only. Hold both
   affected jobs on conflicting receipt ownership in one exercise.
5. Even two current receipts cannot print, mail or charge. These in-memory
   tests do not provide a durable ledger, real notification authentication,
   supplier idempotency or an approved production path. Keep approval manual.

Await the [existing supplier follow-up](redstone-requirements.md#outstanding-supplier-evidence).
Obtain the matching notification example and file set for an initial and
revised proof, the timeout lookup, replacement receipts, hold and release effects,
written and portal equivalence, payment effect and current-revision receipts.
Confirm a nonbillable environment before any supplier test. See
[evidence and limitations](../docs/development-history.md#fictional-proof-revisions).

## Combined proof rehearsal

P0.5 uses a separate [fictional comparison](../lib/fulfillment/combined-proof.ts) and the existing bundle revision checks. A combined PDF is one file. Its accompanying manifest identifies every approved row, side and page in order. Verify both against the original per-recipient proofs and mailing list. A corrected file invalidates the previous review immediately. Recheck the entire revision before permitting a one-time simulated decision.

The [local exercise](../tests/orders/README.md#compare-a-combined-proof) uses private test tags on individual pages and deterministic PDF bytes. Confirm Redstone's actual record references, layout and revision receipts before relying on supplier output. The static comparison below retains its original limits. No supplier action follows a local match.

### Local restart rules

The [restart rehearsal](../tests/orders/README.md#restart-a-combined-proof-review) keeps an ordered local record of fictional registrations, rejections and consumed decisions. A matching comparison ticket expires on restart. Resume only with the same approved source, the latest pending revision, exact proof digest and key, then recompare every page. A newer revision needs a new key. Persist consumption before returning a simulated success. Hold missing or inconsistent history for review.

The [rollback rehearsal](../tests/orders/README.md#restore-a-pre-approval-backup) keeps each checkpoint outside the application backup. Verify the job, ordered events and latest checkpoint before resuming or consuming a decision. Record the checkpoint before reporting success. If the checkpoint is ahead, hold the job for staff review. Missing, conflicting or damaged evidence also requires review. Never reconstruct a checkpoint from the restored application history.

These checks do not establish recovery after rollback of both stores, Redstone approval status or authorization to repeat a supplier decision. Keep actual decisions and release disabled.

### Staff review after a restored proof decision

Only one exact gap can be reconciled locally. The original decision must be the single missing final event. Verify the full approved reference, customer, tenant, order, supplier job, product, list, revision, decision key and PDF. Require one independent current receipt that confirms approval with production still held. A local record alone is insufficient.

Two distinct authorized staff must each obtain fresh evidence of that same decision. Recheck access and the original records at confirmation. Use a five-minute window in the fictional drill. If confirmation stops after use, require two new observations and a new request. Keep the previous attempt visible to authorized staff. Missing or inconsistent records stay on hold.

[Run the local recovery exercise](../tests/orders/README.md#resolve-a-restored-proof-hold). Recognition is terminal for this decision. It sends no new approval and grants no permission for payment, portal approval or production. Real receipt fields, recovery access, independent retention and supplier effects still need verification.

## Stage 1 · P0.9a, local comparisons

Use fictional static 4 x 6 orders only. P0.5 provides the original proof. P0.6 supplies the exact product configuration.

- Preserve the approved PDF bytes, SHA-256, customer, approval time, order, quote, source artwork and product revision. Preserve sizes, fonts, colors, positioning, asset bytes and hashes, print settings, mailing list version, ordered rows, merge rules and individual piece references. Future image or variable jobs require immutable resources for every piece.
- The [local reference](../lib/fulfillment/proof-reference.ts) uses private copies of the verified snapshot, list CSV and PDF. Verify the file checksum and repeat the render. The current static profile permits supported text and simple shapes. It excludes personalized and image-based orders. No permanent supplier proof store exists.
- [Compare](../lib/fulfillment/proof-comparison.ts) both sheets against the approved PDF and an independent expected merge. Only the expected overlay may add content in the marked regions. Check fixed pixels against the original. Compare every final pixel, including sender, postage, indicia, barcode, address and production marks. Check sequence, name, address, unit, ZIP+4 and every other merge field against the approved record. Never use the received proof as its own expected merge.
- The [offline renderer](../scripts/redstone-proof-pages.mjs) uses local PDF.js resources at 144 dpi. Compare page geometry, cut and bleed boxes, orientation, text runs, font names, positions, images and RGBA pixels. Use page numbers and PDF points from the sheet’s lower-left corner. Check both sides and all expected files. A missing page is a mismatch. Missing independent evidence requires review.
- Before broader use, verify barcode content and placement against real specifications. Obtain a trusted record-to-proof mapping. A single sample cannot validate an entire list. Different printer marks require a verified definition and position. Never ignore the whole region.
- The simulation checks one fictional record against the approved CSV and its hash. Require exact name, company when supplied, street, unit, city, state and ZIP. A second record requires review. The supplied merge is an independent test input. Never infer the correctness of a batch from a sample.
- The simulation compares a drawn barcode pattern and fictional postage text. It cannot decode postal data, verify ink separations, simulate physical print quality or certify the supplier merge. Unsupported text extraction needs local OCR or manual review. No OCR, AI service or real supplier input is connected. External AI use requires Rob's explicit authorization. A model cannot grant approval.

### Local rules

| Grade | Meaning and required action |
|---|---|
| A | All tested properties match. Eligible for a simulated decision only. |
| B | Up to four near-white background pixels outside the bleed differ by at most one channel level. Only this narrowly defined difference can qualify. |
| C | Minor background difference outside B, within 32 pixels and four channel levels. Hold for correction. |
| D | Critical mismatch or larger change. Hold for correction. Examples include a digit, price, URL, phone, offer, graphic, position, face, page or postal mark. |
| E | Insufficient evidence, unsupported file, unreadable text, failed render or unverified association. Require manual review. |

Count changed pixels across both pages together. The B limits accept configuration from zero through eight pixels and zero through two levels. Record both in the rule version. These are test thresholds. A single changed pixel inside the bleed boundary or a text mismatch defeats B. No average score can cancel an error. Treat altered crop marks as critical. Unresolved cases always stop release.

## Stage 2 · P0.9b, local decisions

[Delivery parser](../lib/fulfillment/proof-delivery.ts) · [Decision simulator](../lib/fulfillment/proof-review-simulation.ts)

Use only local fixture bytes. The form parser accepts fictional HTTPS origins and fictional keys. Bracketed and consecutive zero-based indices are assumptions. Parsing never authenticates a callback. Independently register the job, owner, order, product, list, approval, revision, file checksum and current unique key. A URL, filename or key alone cannot establish this link.

- Keep one review history for each supplier job in the shared simulation registry. Retain every original and revision. Always compare to the original. Track corrected, recurring and new differences separately. Serialize comparisons and reserve new revisions immediately. Block reused keys and stale, ambiguous or conflicting deliveries. Check the simulated emergency stop immediately before every approval. These protections last only for the current process. Require durable concurrency controls before real use.
- A/B may produce a simulated written approval only after the full current eligibility check. Record the job, revision, digest and original approval. Reserve the decision before any response. Require one matching receipt. Never retry after a lost response. Resolve conflicting replies manually.
- C/D produce a numbered correction draft with page, location, expected and actual values and severity. Rob can edit the draft or hold the job. Only his approval of the exact draft and a reason can simulate denial. A changed customer design requires new customer approval. A denial consumes the key. Wait for a new proof and new key.
- E stays in review. No automatic approval or correction. Any changed critical content, uncertain association or active safety hold blocks an override.
- Run `node scripts/check-redstone-proofs.mjs` on Node 22.13 or later. Run `npm test` for the service and workflow regressions. The offline integration script is separate from the Node 18 CI suite.

## Stage 3 · P0.9c, shadow review

### Local exercise

Use only fictional records. Run `node scripts/generate-shadow-proofs.mjs` from the repository root. Use `--check` to verify reproducibility without overwriting files. Start `npm run dev` and open `/dashboard/admin/proofs` with an existing local administrator session. The endpoint requires development mode, a loopback host and the YLS local Supabase API on port 42440. It rejects cross-origin updates. The page and endpoint are unavailable in production.

The generator compares two-sided PDF files with the frozen artwork, sample list and expected merge. It stores the source set and rendered results in two ignored local files under `.cache/`. The dashboard loads those offline results. It never downloads vendor files or accepts uploads. Check the expected merge against the unmerged original, then inspect both sides against the simulated proof. The exact-match fixture also checks the expected merge. Failed image loading blocks local acceptance and correction review.

- Use YLS-1048 to review a ZIP change. Mark the local draft reviewed and load the next fictional proof. The error recurs. The next revision fixes the address but changes the price. The fourth revision matches. Every step requires manual review.
- Use YLS-1045 to record an acceptable minor difference with a reason. Only a super admin can record a final local decision. A change to approved content requires new customer consent. No button sends a message or approves production.
- Use YLS-1040 to reconcile an unknown receipt. Never resend. Use the urgent queue to acknowledge incidents and see 15- and 30-minute deadlines. Routine delays require action within four business hours. Demonstration due times do not establish a business calendar. Alerts are local previews only.
- Pause stops pending and new acceptance recommendations and correction decisions. Only a super admin can resume with a reason. The automatic approval queue remains empty. Tolerance changes apply only to measured background variation outside the bleed. They cannot downgrade a critical issue.

Review actions use the current evidence fingerprint, state version, order, revision and file hash. The server assigns the reviewer identity. Each saved action creates an exclusive numbered record in `.cache/yls-shadow-history/`. A separate checksum in `.cache/yls-shadow-receipts/` binds that record to its result. This is a local save receipt only. Reload after a conflict or a lost response. Inspect history before acting. Stop on missing or inconsistent files. Preserve the original pair, history and receipts together. Never enter real order data or secrets. This local rehearsal cannot establish independent audit completeness, tenant isolation or delivery.

For UI checks without actual accounts, run `node tests/fulfillment/shadow-dashboard.preview.mjs` **instead of the application server** on a free port 3010. Visit `http://127.0.0.1:3010/dashboard/admin/proofs`. This isolated test shell uses a fictional reviewer and volatile history. It shares no account or order endpoints with the application.

The [local pilot policy](pilot-policy.md) describes the validation simulation. Only a non-backup super admin may run it.
Open `/dashboard/pilot-incidents` for the [backup drill](../docs/order-incident-response.md#backup-drill).
The preview substitutes fictional identities. The development application requires a confirmed, non-anonymous local account matching the private backup contact.
The desk shows incident summaries and action times. It omits artwork, contact details, raw notes, proof decisions and administration controls.
The backup can place a hold, acknowledge, note and escalate an incident. The server checks every action and the current revision.
The local incident history records an escalation without delivering it. All payment, production and resubmission decisions remain outside this desk.

### Before real shadow review

Require the [matching supplier notification](redstone-requirements.md#outstanding-supplier-evidence) with its merged proof. Reconcile delivery, ownership, revision, replacements and the original decision receipt. Requesting a sandbox key does not authorize decision emails or live tests.

Require separately authorized data, a verified supplier hold, an authenticated callback contract, secure file retrieval, immutable private storage and B9 staff coverage. Establish a manual reconciliation method before handling live data. Require confirmed tenant boundaries, access logs, retention and recovery. A shadow recommendation must never send a decision. Rob continues manual review.

Build the administrator dashboard before entering shadow mode. Include queues for waiting, comparing, manual review, automatic approvals, corrections, drafts awaiting Rob, revised proofs, overdue work, failed comparisons and failed communications. Show the complete revision, decision and communication history. Provide synchronized page navigation and zoom, side-by-side pages, highlighted issues, overlays and difference views. Link each numbered issue to its page and location.

Let Rob edit and authorize a specific correction, request more changes, or hold an order. Allow a documented manual exception for an acceptable difference only after mandatory checks. Never change a critical mismatch into an approval. Require new customer consent for changed content. No correction email may be sent without Rob's approval.

Version approval rules, tolerances, permissions and notification settings. Include a global emergency stop that blocks pending decisions as well as new ones. Alert Rob through the dashboard and email under separately authorized notification settings. Halt urgent orders immediately. Kim covers if Rob is unavailable or misses the 15-minute acknowledgment deadline. Escalate unresolved incidents 30 minutes after detection. Review routine delays within four business hours. Staffed coverage and actual delivery remain unverified.

Store files privately by tenant. Restrict acceptance keys as secrets. Keep them out of logs, tickets, URLs in reports and browser state. Verify message authenticity, unique delivery, expected file origin, redirects, size, type and checksum before use. Preserve immutable communication evidence with timestamps, actor, version, result, discrepancy evidence, override reason, delivery confirmation and reconciliation. Separate receipt, processing, notification and status updates so recovery never duplicates a decision.

## Stages 4 and 5 · P0.9d–e

With separate authorization, compare predictions with independent human decisions. Count incorrect approvals per proposed approval, missed critical issues per known critical issue and unnecessary rejections per acceptable proof. Report uncertain cases separately. Split by product, revision, print mode and failure type. Include difficult examples and previously unseen jobs. Record the engine, rules, sample size and uncertainty. Agree acceptance limits and minimum evidence with Rob before evaluating. A small clean sample cannot establish safety.

Enable automatic approvals only for verified products after Rob accepts the results and explicitly enables the capability. Confirm written approval, production hold, latest-revision lookup, delivery receipts, duplicate prevention, failure recovery and emergency stop first. Recheck payment, proof, exclusions and authorization at decision time. Suspend automation after any false approval, unexplained receipt or material change. Preserve evidence and reconcile the original job with Redstone. No fallback to email or a second submission.
