# YLS development history

[Master roadmap](../ylsbrain/knowledge/roadmap.md) · [Current checklist](../TASKS.md)

This file records completed work, limits and recovery notes. Use the roadmap for current priorities and release checks.
For new entries, record the date, roadmap ID, code revision, environment, checks, outcomes, unresolved issues and recovery steps.
Keep secrets and customer records out of this file.

**Scope through revision .7.** The earlier December 14 tests used local application changes on top of `234bd35`. The four-document commit excludes those changes, including tests, SQL and migrations. A checkout of that commit alone cannot reproduce the recorded application results.

## Change designs without losing a draft

**December 29, 2026 Eastern · Revision 2026-12-29.35 · G1 / G2 / G3 / P0.0c · Local verification.** Uncommitted work on `codex/repair-customer-orders` at `957c4a9`.

**Finding.** The editor discarded a draft's first reply if the customer had just selected another design. When they returned before the switch finished, the same editor stayed open with nothing left to load, so it showed Loading permanently. The remaining timing cases then exposed three more defects. A draft link waiting on the login check was still sent after the customer left. A late link receipt replaced a newer copy from another tab. After a failed or running save, leaving did not check that the browser still held the latest edit.

**Change.** Keep the late reply in its own hidden editor and open a submitted order only while its link is selected. Owner and sign-out checks are unchanged. Check the selected draft again immediately before sending a link. Compare the browser copy with the one this editor last saw before recording a receipt. Treat running and failed saves as unsaved work, and ignore a time-only difference when confirming the copy.

**Evidence.** Windows, Node 24, mounted React in JSDOM and the built-in browser with one fictional account. The original failure was reproduced before the fix. 78 focused and all 1,619 full-suite tests passed. Changed-file lint and application types passed. The offline build generated 118 pages. In the browser, an unsaved edit survived a switch, Back and Forward. A return during a held first read opened the draft with a single request. A refused online save kept its copy. Blocked browser storage held the switch until Retry succeeded. Empty, malformed and duplicate references were refused. After logout, Back asked for sign-in and showed no design. The console showed one 403 for a blocked resource. The rehearsal was built and served on 127.0.0.1 through a temporary launcher outside the repository. The service was stopped.

**Limits and recovery.** A separate type check of all test files reported 8 errors in `background-image-source`, `checked-image`, `campaign-evidence` and `order-proof` tests. This change did not edit those files. On December 30, 28 signed-out loopback checks passed on the fictional build: four public pages opened, the dashboard redirected to sign-in, 20 private routes returned 401 and three file transfers returned 503. No outbound request was attempted. The earlier list of 28 was not saved, so this is a new list of the same size. The browser used one saved draft and the blank editor. Two saved drafts, linking and other-tab copies ran in mounted tests only. Live login, hosted storage and phone layout were not tested. The current `.next` folder holds the fictional build, so rebuild before normal use. If a switch is held, return to the current design and retry the browser copy.

## Signed in preview history

**December 29, 2026 Eastern · Revision 2026-12-29.34 · G1 / G2 / G3 / G4 / P0.0c / P0.5 · Local verification.** [Repeat the checks](../tests/orders/README.md#rehearse-private-previews-in-the-browser).

**Finding.** The earlier mounted tests did not exercise a real browser history traversal with both viewers open. The regular local database and existing browser identities were outside this exercise.

**Change.** Added a disposable service for a separate loopback origin. It serves the existing pages, sign-in controls, PDF renderer and checkout download handler. Authentication replies, draft and validation data, approvals and PDF files live in memory. The service refuses payment, submission, provider calls and unlisted operations. The launcher verifies the fictional build and uses cached fonts.

**Evidence.** Windows, Node 24 and the built-in browser. The restricted listener timed out. The same loopback-only runner worked outside that restriction. Both directions passed with the regular login and logout controls. Three logins and logouts, four designer files, three successful checkout PDF reads and seven denied draft reads were observed in the first run. The first post-logout check showed neither prior recipient nor preview. Back and Forward and the old links did not restore either file. A second checkout tab was already away before logout. It also denied the old draft on Back. Both 1280 × 720 and 390 × 844 showed both pages. Consent stayed disabled through page one. Continue remained disabled without both acknowledgments. The phone proof was about 245 pixels wide. The signed-out header required 820 pixels at 795. Browser diagnostics disconnected once. I recovered the test tabs and checked the console and server counts. After the first run blocked static resources, I added only the four public font names and a favicon fallback. A clean repeat showed no failed requests or console errors. An empty payment setup request first broke fixture parsing. The corrected service refuses that path before reading content. An address search and no matches displayed the expected fictional recipient and the empty sample respectively. Both services stopped. 13 focused, 581 related and all 1,618 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 28 loopback checks passed. The browser files (238) contained none of the four checked server-only markers. The existing process.versions Edge Runtime warning remains.

**Limits and recovery.** The browser ran with fictional data and simulated service replies, including synthetic artwork. The test reached review only. It did not test live login, durable storage, card entry, actual approval, a printed piece or automatic release. A browser history traversal cannot prove every frame on every device. Close the fictional session and stop the server. If the rehearsal fails, start fresh with no user signed in. The tablet header overflow and small phone proof text were repaired on December 30: the full menu now starts at 1280 pixels, and the checkout and designer proofs zoom to 2.4 screen widths on phones. The header was checked at 390, 640, 768, 795, 820, 1024 and 1280 pixels, with 820 and 1280 on the final build. The proofs were checked at 390 pixels. 146 related tests, changed-file lint, app types and the offline build passed.

## Checkout owner at each step

**December 29, 2026 Eastern · Revision 2026-12-29.33 · G1 / G3 / P0.1 / P0.3 / P0.5 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-the-checkout-owner).

**Finding.** Several payment helpers used the customer from an earlier read. A changed login or an interrupted response could leave an older form ready to start the next action.

**Change.** Match the expected viewer on private checkout requests and check again in the active draft before using the response. Recheck the billing customer before new work. Stop on a changed login, link or draft and preserve completed references. For a new order require the selected payment method to match the original authorization. Previously linked orders remain recoverable by their original owner. Require the new card to appear in a fresh list before confirming it. Repeat the read on a failure.

**Evidence.** Windows, Node 24, mounted React in JSDOM and simulated provider replies. An account switch during the response body first left the old form open. Extra owner checks closed it before applying a draft, address check, review, card update, authorization or submission. A retry initially returned a mismatched payment reference. It now checks the original receipt, quote, attempt, customer and account mode. An incorrect challenge card previously reached submit. A failed list refresh could also report a saved card. The corrected flow requires the selected card for new orders, checks a refreshed card list and retries that read without repeating setup. Legacy linked orders remain recoverable. One test expected an empty attempt table after a separate test had reserved a payment. Moving the interruption check before that reservation verified the intended boundary. PostgreSQL 17.11 exercised independent transactions, retries and 11 competing-session interactions. The recovery run rolled back to seven empty tables and both disposable clusters were removed. 111 focused, 580 related and all 1,617 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 28 loopback checks passed. The browser files (238) contained none of the four checked server-only markers. The existing process.versions Edge Runtime warning remains.

**Limits and recovery.** Synthetic tests only. A local check cannot undo a request already accepted elsewhere. Reconcile uncertain results with their original account and attempt. Keep provider access, new schema, payment capture, live approvals and dispatch disabled.

## Current designer recipient

**December 29, 2026 Eastern · Revision 2026-12-29.32 · G2 / G3 / P0.4 / P0.5 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-a-designer-recipient).

**Finding.** The picker could send recipient fields chosen in a separate browser session. A current sender or image did not establish that the person printed on a preview still belonged to the selected mailing.

**Change.** Use one draft session. Search by private POST and return display fields plus a reference. Resolve the printed details against an owned list or the matching approved mailing revision and verified deliverable. Recheck the selection after rendering, after storage and on reopen. Tie the marker to this owner, selection, sender, PDF and preview ID. Refresh on return. Separate personalized designer samples from checkout approval.

**Evidence.** Windows, Node 24 and synthetic lists, simulated jobs and in-memory storage. The first optional text check could not start pdftotext. The installed PDF.js reader verified exact front and back text on two samples and the selected deliverable and return address on a third. A 501-row exercise reproduced an edit during a read, a different origin with identical printed data and a withdrawn image publication. Rechecking the selected row revisions, permitted origins, original artwork and publication blocked stale reads. Post-upload withdrawal left private artwork pending. A two-list test initially exposed a generic error on a bodyless conflict. Five mounted React cases then passed in JSDOM, including switching sources, explicit reselection, stale replies and return to focus. The browser rehearsal uses static samples and no invented validation receipt. Checked its query and signed-out API behavior separately. 24 focused, 580 related and all 1,617 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 25 loopback checks passed. The browser files (238) contained none of the four checked server-only markers. The existing process.versions Edge Runtime warning remains.

**Limits and recovery.** Local simulations only. No supplier validation or hosted files. Subjects of prior unmarked PDFs cannot be reconstructed from the new marker. Retain access checks, the 30-minute expiry and existing cleanup holds. Open the current source and select again on a conflict. Hosted storage metadata, full-scale performance and a signed-in browser remain separate checks.

## Pending checkout protection

**December 29, 2026 Eastern · Revision 2026-12-29.31 · G1 / P0.0c / P0.1 / P0.5 / P0.9 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-the-checkout-reservation).

**Finding.** A save could pass the idle check before another request reserved the same approved draft. The later check withheld success after the edit had already committed. Releasing the protection at order attachment also left a window for a delayed write before the draft closed.

**Change.** Add an isolated migration proposal for two temporary foreign keys on the private attempt. Match the exact owner, revision and approved sample, including PDF, price and times. Check the saved receipt before continuing. Return a conflict for a late save. Keep both references through order association until the service confirms closure of this exact revision. Submit replay can finish that step using the original link. Inspection remains read-only. Recover pre-existing links only against the original draft and receipt.

**Evidence.** Windows, Node 24, PostgreSQL 17.11 and synthetic records. The pre-migration probe lacked the reference. Nine two-session cases passed initially. Review identified an attachment-to-close gap and a stale fixture expectation. A private-image regression still expected an artwork error for account changes and interruption. The revised fixture verifies the distinct conflict, no handle and no new approval. Another payment fixture supplied no approved sample. Added complete fictional evidence and a wrong-preview check. The first full suite also caught the omitted migration inventory entry. The new SQL is pinned to deferred group 6. The simulated runner retained all previous executable groups. This is a 49-file inventory check. A full installation and restoration with the platform extensions remain open. The corrected run confirmed eleven outcomes over restart, including edits during interrupted closure. An isolated savepoint restored one legacy association over two submissions. The current receipt survived two more interruptions and one submission replay completed the closure. The simulated main flow recorded one capture and one handoff. Rollback and restart left seven tables empty. The three signed-out payment and submission checks returned 401 without a cache directive. Follow up on owner and cancellation checks in these routes. 110 focused, 522 related and all 1,614 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 23 loopback checks passed. The browser files (238) contained none of the four checked server-only markers. The existing process.versions Edge Runtime warning remains.

**Limits and recovery.** Exercise only in a disposable cluster. The application needs this migration before fresh checkout can proceed. Existing databases, policies, generated schema, customer access, prices and provider settings stayed unchanged. A direct edit outside the application that keeps the same revision still needs the content checks. Keep uncertain holds and legacy receipts for reconciliation. Do not backfill approval evidence or start a new payment on missing proof. Live and hosted behavior remain unverified.

## Interrupted order draft saves

**December 29, 2026 Eastern · Revision 2026-12-29.30 · G1 / P0.0c / P0.9 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-interrupted-draft-saves).

**Finding.** The first wizard save could commit without returning its receipt. A later edit then inserted a second draft. Switching before the first save could strand the recovery link. The read route also opened an editor while a reserved checkout was waiting for its first provider reference.

**Change.** Use one UUID for creation and reload. Freeze the ordered input before a queued save, bind it to the current owner and advance the exact revision on an update. After an uncertain response, read the original ID. Compare complete JSON independently of object key order. Stop automatic writes if the read is inconclusive. Retry the same ID or update the confirmed revision only on request. Preserve another destination while switching and recover the correct link on return. Back and Open Designer wait for the save. Hold both reads and writes on an unresolved checkout. Keep submitted-order recovery separate.

**Evidence.** Windows, Node 24, PostgreSQL 17.11 and fictional data. The same mounted wizard went from two creates to one create, one read and one update. Both interrupted switch cases recovered the same ID. The second-tab checkout read changed from editable 200 to private 409. Two simulated clients on a single serialized backend produced one winning edit. The probe initially assumed a positive time zone offset. After correcting the test, the original timestamp with its negative offset worked. Added the shared JSON helper to the offline test loader after its import check stopped the run. Both approval and reconciliation drills recorded a single simulated capture and handoff each. All seven tables were empty after rollback and restart. 75 focused, 496 related and all 1,606 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 19 loopback checks passed. The browser files (238) contained none of the four checked server-only markers. The existing process.versions Edge Runtime warning remains.

**Limits and recovery.** A reload can recover committed work only. Preserve open edits after an uncertain response. Compare a conflicting revision separately before continuing. A reservation can still arrive between independent reads and a write. The second check withholds confirmation but cannot roll back a committed edit. Test a database constraint next. Browser navigation was simulated. No customer, supplier or payment service was connected.

## Saved job status and recipient privacy

**December 29, 2026 Eastern · Revision 2026-12-29.29 · G2 / P0.4 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-saved-status-and-recipient-privacy).

**Finding.** An expired fictional job still reported completion and returned a stored diagnostic. Its old full CSV link included an accepted contact and private diagnostic. No current application screen used that export. A pending review beside an old completed ID could pass the server reference check. Two list-entry authentication errors lacked an explicit cache rule.

**Change.** Use the same owner, receipt, expiry, source, exclusion and mapping checks for completed status, order recipient reads and rejected addresses. Keep unfinished status separate and withhold unverified counts and internal diagnostics. Old full CSV links give directions to the rejected addresses in the signed-in draft without reading a row. Reject any pending validation review at the server, including one beside a completed legacy reference. Bind list import and selection to the signed-in viewer and return private no-store responses on failures.

**Evidence.** Windows, Node 24, fictional accounts and isolated transports. The same expired job now returned 409 with no private detail. The old report returned 410 without a single data query. List entry and selection returned private no-store errors on mismatched accounts and signed-out requests. The simulated postcard refused pricing, payment and stored-order verification when a pending review survived beside an older ID. The valid case retained one simulated payment and one handoff. 119 focused, 480 related and all 1,583 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 18 loopback checks passed. The browser files (238) contained none of the four checked server-only markers. The existing process.versions Edge Runtime warning remains.

**Limits and recovery.** These are local route and component simulations. Old downloads already saved elsewhere cannot be revoked. Review a known receipt before another request. A completed job alone cannot establish the current designer draft or a manual selection. Check those with the active draft at preview time. Hosted policy, full browser behavior, supplier receipts, licensing and approval remain open. No external or paid operation.

## Draft switching and interrupted checkout

**December 29, 2026 Eastern · Revision 2026-12-29.28 · G1 / P0.9 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-order-link-and-interrupted-checkout-recovery).

**Finding.** Changing the draft in a mounted order URL left the first order on the screen. A delayed payment response could continue checkout after the address changed. The active draft could also reopen for editing when the checkout attempt was gone but an order still linked to the draft. A separate test caught navigation during the autosave delay.

**Change.** Accept a single current or legacy draft ID. Clear the previous form during a switch. Wait for its outstanding edits and flush the last edit before opening the next order. Keep a failed save available on return. Only the first save of the current page may name its own draft. Recheck the actual page and signed-in session during payment, submission and recovery. Check both the original checkout attempt and surviving order. Return only the submitted order ID on a complete match. Hold an uncertain or conflicting payment instead of proceeding with another checkout. Editors can still open an older artwork-only draft. The wizard requires a valid step.

**Evidence.** Windows, Node 24 and disposable PostgreSQL 17.11. The repeated page probe read both drafts and showed only the selected one. The interrupted, conflicting and missing-attempt simulations each returned 409 without draft data. Agreement returned 200 with only the original order ID. The delayed intent, authorization, challenge, submission and lookup checks made no unintended continuation or redirect. Both database runs rejected another checkout when the original order survived. Each rollback and restart left the seven tables empty. 50 focused, 462 related and all 1,582 full-suite tests passed. Lint, test and application types, the offline build and 15 loopback checks passed. The build generated 118 static pages. None of the four server-only patterns appeared in 238 browser files. The existing Edge Runtime process.versions warning remains. Two separate upload-list denials lacked an explicit cache directive. Review those alongside the other private routes.

**Limits and recovery.** Use the original order and payment reference for review. The tests use simulated history events, accounts, payment and printer responses. They do not establish native browser behavior or supplier acceptance. The draft, attempt and order use separate writes. This check cannot reconstruct both missing records or guarantee concurrent recovery across independent systems. Keep the pilot, all real operations and deployment closed.

## Order wizard validation recovery

**December 29, 2026 Eastern · Revision 2026-12-29.27 · G2 / P0.4 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-wizard-validation-recovery).

**Finding.** An expired result, inconsistent totals and a contradictory legacy reference could reach Design. A saved preference could skip Address Validation. After a failed result read, saving the draft could erase the only reference to the completed job. The prior summary also allowed Continue during a rejected-address lookup.

**Change.** Keep one job, source, mapping, mode, date and reconciled count for each review. Require a matched account response. Check the current input again on the server after intake and before restoring a completed draft. Save a separate, blocked reference while the read is incomplete. Allow a retry of the review without a new upload. Clear that reference when the selection changes or the check expires. Show only rejected addresses in pages of 20. Block Continue during an open read. Close and clear the panel on selection or account changes. Check expiry at navigation, proof review and payment. A hold that already started stays available for recovery only.

**Evidence.** 25 direct, 107 focused, 435 related and 1,580 full-suite tests passed. The sets overlap. The original four inconsistent or stale states now stay at Address Validation. A component check caught a missing source label and a saved-draft check reproduced the lost retry. A test type check caught an assertion that retained a stale narrowed type. All were corrected. The broader run first passed 434 tests and caught one older nested draft fixture that supplied a job ID without the current counts and timestamp. That fixture now verifies the incomplete case stops at step two and a fully documented case reopens at step five. Its payment, approval and dispatch doubles still check for a single request.

The real React components ran in JSDOM. One upload survived failed summary and rejected-address reads, two saves, reopening and read-only retries. The test covered 21 rejected rows, page mismatch, a changed unit, stale selections, Back, delayed replies, expiry, sign-out and switching users. During a simulated checkout the validation expired while the proof remained current. Authorization stopped before a hold or stayed locked for lookup once requested. Both type checks passed. Changed-file lint had no errors and one existing explicit-any warning in the legacy design type. The offline build produced 118 pages with the existing Edge warning. The scan of 238 browser files and 14 anonymous HTTP checks passed.

**Limits and recovery.** The tests use fictional accounts, lists, provider replies and payments. Reopen the current draft and review the original job. If no receipt came back, reconcile the interrupted request before another operation. Keep an uncertain payment separate from a new order. Native browser rendering, real supplier results, paid eligibility and hosted behavior remain unverified. No new pilot, payment, supplier, permission or release action.

## Private review of saved validation results

**December 29, 2026 Eastern · Revision 2026-12-29.26 · G2 / P0.4 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-saved-validation-results).

**Finding.** The original results handler accepted an expired fictional job. It returned the accepted recipient's email and a provider message without a cache directive. A saved job had no read-only way to verify the current manual selection.

**Change.** Use the same selection logic for intake and verification. Verify the owner, mapping, row order, source values, fingerprint, original reusable evidence, unresolved jobs, age, count, current exclusions and validation mode. Keep personal input in the request body. Return a summary or only the requested rejected addresses in pages of 20. Preserve the source row and apartment. Do not treat an accepted warning as a rejection. Keep detailed diagnostics private. Check viewer identity at the authenticated route and prevent caching on failures as well as successes.

**Evidence.** 52 direct checks passed, including new cases for an archived, reassigned or edited list, a conflicting cached mapping, and missing standardized city and state. 153 focused, 422 related and 1,574 full-suite tests passed. The sets overlap. The actual Next handlers used fictional authentication and a local Supabase transport. No saved-result operation wrote a record or invoked a provider. One early test loaded a server-only dependency. The isolated runner now refuses that operation explicitly. Testing also caught a type-only import and incomplete parent relationships in the checkout and list doubles. The corrected checks passed. A disposable PostgreSQL 17 cluster held 501 active rows across two pages. Archive, reassignment and pending markers blocked reads. An initial attempt to place a pending marker on an active list was correctly refused by the database. The corrected test also verified inactive pending rows and detected a same-count unit change after restart. The cluster was removed. Changed-file lint, test and full app types, offline build, client bundle scan and 14 loopback HTTP checks passed. The existing Edge warning remains.

**Limits and recovery.** This is a read-only check against fictional stored data. The client must send the current selection to confirm an unsaved manual draft. Reading a stored job alone cannot establish what the customer currently has open. Recheck on restoration and before downstream use. If a read fails, keep the original job for recovery. Never infer approval, initiation or permission to bill from a missing response. Test hosted limits, native behavior and licensed supplier evidence separately. No external calls, real data, trial, payment, deployment or pilot opening.

## Mailing exclusions before validation

**December 29, 2026 Eastern · Revision 2026-12-29.25 · G2 / P0.4 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-mailing-exclusions).

**Finding.** One fictional opt-out reached a simulated validation request. It returned HTTP 200 with one simulated operation and four writes. Four additional failing cases reproduced a missed ID when UUID case differed, a conflicting standardized result and a new opt-out during receipt recovery.

**Change.** Check each selected address against the owner's current exclusions across lists, including inactive lists. Verify the parent and exact count on each page. Compare IDs without regard to UUID case. Match original and corrected addresses using the same unit rules through checkout. Stop on missing or uncertain evidence. Recheck before returning cached results, after saving new results and after recovering an interrupted receipt. If an opt-out arrives late, keep the result and receipt private. Do not start another validation or silently remove a piece.

**Evidence.** All 48 direct cases, 138 focused checks, 405 related tests and 1,571 full-suite tests passed. The sets overlap. A checkout double initially lacked the joined parent. It now projects that owner for late changes as well. A typed simulated verdict now supplies its standardized fields. The service client ran against an injected transport. In a separate disposable PostgreSQL 17 cluster, the upload schema, real foreign key and owner-filtered join returned 502 unique exclusions in two pages. The 501 archived exclusions and one unknown status were present. An active record and a second owner's record were absent. The second page matched after restart. The first test reader left carriage returns in its output. It passed after normalizing line endings. The cluster was removed. Changed-file lint, fixture types, full application type checking, offline build, client bundle check and 11 local HTTP guards passed. The existing Edge warning for Node process.versions remains.

**Limits and recovery.** Use the original job for investigation. Preserve exclusions through a correction. Review the entire updated list again before checkout. Separate reads cannot guarantee a single database snapshot during equal-count concurrent edits. Repeat checks at use and retain the release hold. PostgREST, hosted permissions, supplier behavior and native browser review remain unverified. No real data, external validation, paid service, permission change or pilot activation.

## QR proof comparison

**December 29, 2026 Eastern · Revision 2026-12-29.24 · G3 / P0.5 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-qr-proof-content).

**Finding.** A rectangular frame stretched an example symbol to 129.6 × 64.8 PDF points. A white cover, faint code, tiny frame and broken merge still produced previews. The editor read two lines as one. A separate review identified overflowing copy and a rotated outline that reached the border. With those layers added, 3,801 pixels in one 4 x 6 code and 193 in a 6 x 9 code changed at 300 dpi.

**Change.** Center a square in both views. Keep four blank modules per edge and use the same content, colors, correction level, version and mask. Remove an earlier symbol immediately on an editing error. Preserve line breaks and show a message for unresolved fields. Use the actual merged content before generating the PDF. Check trim, postage, mailing areas, contrast, size and layers on each side in paint order. Include rotated strokes and check the actual fit of later text above tables and codes. Keep the legacy static postcard bytes and the 4 x 6 production restriction. No print product was qualified.

**Evidence.** Windows and Node 24.22.1. The initial reader check caught a missing test annotation. All 40 mask and content controls passed. The second review reproduced four failures including lost line breaks and overprinting. A typed fixture lacked a font weight. Moving the overflow control clear of both the return address and long delivery area isolated the intended error. Each address limit also has its own test. The corrected run passed 81 focused and 325 related tests. The simulated React editor read the QR from the SVG, including multiline edits, locks, errors and reopening. Poppler output at 300 dpi yielded the expected payload on all 12 QR pages and passed all nine table pages. Both affected artwork cases were withheld and no invalid upload or receipt was created. The static postcard with and without marks retained its original file hashes. An earlier full run used the overlapping test and reported 1,554 passes and two failures. The corrected run passed all 1,556 tests. Full app and focused test types, changed-file lint and an offline build passed with 118 pages and the existing Supabase Edge warning. A scan of 238 browser scripts found none of the selected server markers. The compiled loopback server returned 401 for the signed-out proof and list checks and 503 for all seven paused transfers, then shut down.

**Limits and recovery.** The reader requires known module positions and small single-segment byte samples. The four-module border, minimum three pixels per module at 300 dpi and conservative brightness checks are local safeguards. A bounding rectangle can flag a close but non-overlapping rotation. Retain the editable draft, fix the flagged content and review a new proof. Never reuse approval after an edit. No URL was followed. Native browser interaction, physical scans on the intended stock, merged vendor proofs and production acceptance remain open. The pilot stays closed.

## Verified upload publication

**December 29, 2026 Eastern · Revision 2026-12-29.23 · G2 / P0.0c / P0.4 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-upload-revisions).

**Problem.** The first save returned 200 and exposed a fictional list even though a ZIP on the second page had changed. Row counts alone matched. The mapping step accepted an unrelated list ID and a different name. A second review also caught an empty but renamed list being discarded, and an active flag contradicting a pending upload.

**Correction.** Verify every stored position, ID, mapped field, extra value, exclusion and validation state before making the list available. Read the parent twice and check the current team. A child edit changes the pending version even if the count stays the same. Check that version and team again at activation. Hold an already active team membership row through the transition. A concurrent first team enrollment on a personal upload still needs full integration review. Preserve active record edit timestamps independently of the parent. Exclude pending markers from the saved-list pickers, detail queries and direct validation. Keep partial and uncertain rows inactive. Only an unchanged empty reservation can be discarded after an initial insert error. Match the current file, attempt, list ID, name and total before leaving the mapping step. A lost response can recover the same confirmed list.

**Evidence.** Windows, Node 24.22.1. Five additional tests first failed on changed empty lists, picker filters and direct validation. After correction, 18 targeted, 111 focused and 331 related checks passed. The simulated editor handled CSV and spreadsheet replacements, late replies and retries. The PostgreSQL 17 rehearsal checked a duplicate counter, unchanged grants and policy state, a rollback and reinstall, both edit and publication orderings, suspension during publication, restart, a single winner and independent record edits. The fixture removed its temporary cluster. The first broad run had 1,548 passes and one expected inventory refusal for the unregistered migration. Pinning the new file as deferred left the earlier upgrade groups intact. The simulated planner, PowerShell parsing and offline assembly of 48 files and 19 assertions passed. The complete Docker install was not repeated. The repeat passed all 1,549 tests. App and test types, changed-file lint and the offline build passed. The build generated all 118 pages with the existing Supabase Edge warning. No selected server markers appeared in 238 browser scripts. Signed-out list and proof requests returned 401 and seven transfers returned 503.

**Limits and recovery.** The SQL rehearsal used disposable list and team tables with fictional accounts. The transport and React tests simulated their connections. No policy, grant, role, service, customer list or existing database changed. Before any future rollout check the single counter, active-team index, installed policies and prior pending markers. Apply the reviewed migration before the app. Missing versions stop publication. Do not re-enable counts-only uploads on rollback. Keep saves paused and inspect pending lists under the original owner. A fresh file selection or browser restart cannot prove an earlier attempt. Consult saved lists before retrying. Distinct uploads and later edits still require ordinary approval, validation and exclusion checks. Native browser, full Supabase integration, hosted isolation and scale remain open. The pilot remains closed.

## Complete table proofs

**December 29, 2026 Eastern · Revision 2026-12-29.22 · G3 / P0.5 / G2 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-complete-proof-tables).

**Findings.** The renderer inferred the number of columns from the first row. In a two-row fictional example it printed just Label and Phone, dropping the second row's phone field. A single word of 46 W characters was accepted in a 120-unit cell. Preflight caught neither issue. A later white rectangle could cover the final value even though the text remained in the file.

**Change.** Require all declared cells, including explicit blanks. Measure each actual replacement with the proof fonts and preserve line breaks. Stop a malformed, obscured, overflowing or off-page table before publishing or registering either preview. Keep rotated tables out of postage and mailing areas. Use equal columns, a single grid stroke and the same shaded bold header in the canvas and PDF. Apply opacity to the assembled table. Independent review revealed that a focused cell could delete or move another selected layer. The shortcut test reproduced seven unrelated actions before the fix and zero after it. An extra black-background check caught the PDF applying opacity twice. The corrected header and body strokes matched to within two gray levels. The inspector respects locks. Edit one plain text cell at a time. Preserve undo and literal fields. Do not enable tables in the static 4 x 6 product.

**Evidence.** The initial full run passed 1,546 tests. After the additional overlap check, all 1,547 tests passed. On Windows with Node 24.22.1, 67 focused and 307 related checks, nine rasterized pages at four angles, masked failures on both routes and the two original static file hashes passed. The initial PDF stream lookup used an unsupported type overload. The corrected runtime check, application and test types, changed-file lint, offline build with 118 routes and a scan of 238 browser scripts passed. Existing Supabase Edge warning remains. Seven transfers stayed paused and two signed-out proofs stayed private.

**Limits.** Table rendering is bounded locally to 128 rows or columns per axis, 6,144 cells per table and 12,288 per PDF. The overlay check uses enclosing rectangles. It may flag transparent areas or clear rotated corners. It does not prove optical contrast against all backgrounds. Native browser input and assistive technology, installed fonts, printed copies and supplier acceptance remain open. No customer access, production approval, charge, trial, deployment or permission change.

## Shared request and budget checks

**December 29, 2026 Eastern · Revision 2026-12-29.21 · G1 / P0.4 / G5 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-shared-request-limits).

**Request limits.** Count an authenticated owner's uploads, original reads, access requests and save checks independently. Require a valid server policy and an integer reply. Stop before reading bytes on failure, timeout, cancellation, sign-out, account change or a full quota. A lost answer may have consumed a request. The database adapter no longer logs raw errors. An independent review identified that the older opt-in outage policy allowed malformed success responses. The new regression case failed on a string count. After the correction the adapter rejects that and five other bad replies in both modes. Keep access disabled without connected services.

**Budget.** The separate fictional CASS ledger only permits a single reservation per job. Two processes competed for the last 400 simulated cents with a job slot still free. In another run they competed for the fifth slot with 1,500 simulated cents left after acceptance. Each run accepted one. Exiting both workers, retrying with the reservation unsettled, settling once and racing again left the totals intact. No supplier requests or financial operations ran.

**Evidence.** On Windows with Node 24.22.1, 59 focused checks and 201 related checks passed. Four waiting SQL clients produced counts 1 through 4. Exactly two were admitted. Account, action, lost reply, restart and a later window passed in both disposable runs. Both clusters were removed. The first test type check exposed an inferred UUID type that excluded malformed test inputs. After correcting the test, changed-file lint, test and app types and the offline build passed. The build retained the existing Supabase Edge warning. All 118 static routes generated. No selected server markers appeared in 238 browser chunks. On loopback, seven transfers stayed paused and both signed-out proof reads were denied with private no-store responses. The full suite passed all 1,539 tests. Focused and related checks also passed after the adapter correction.

**Limits.** Counter checks used the existing SQL in an isolated PostgreSQL 17 cluster under a test owner. The adapter check used an isolated client. The job rehearsal started workers together against the existing single-host test files. The SQL rehearsal separately required four simultaneous blocked writers. Hosted grants, actual shared budgets across computers or apps, live rate settings, other endpoints, sustained traffic and provider reconciliation remain open. No new permissions, accounts, deployment, trial or pilot access.

## Personalized proof text

**December 29, 2026 Eastern · Revision 2026-12-29.20 · G3 / P0.5 / G2 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-text-and-personalization-in-proofs).

**Findings.** The letter heading centered at 233.25 in a frame centered at 280 in the designer's 100 units per inch. A longer message reached 283.5 below a frame ending at 134. The inspector used a single-line field. Property Address repeated the mailing street even though the preview and order inputs lack a verified property field. Blank or unknown values could disappear.

**Change.** Preserve explicit lines in the canvas and inspector. Use the selected standard PDF face, unkerned advances, actual line lengths, four units of padding, alignment, opacity and rotation about the frame center for letters and larger postcards. The static editor shows those line positions. Drafts retain literal merge fields. Check every referenced value before publication and measure the merged lines. Hold malformed fields, missing values, unsupported fonts or glyphs and overflow. Keep the property token unavailable. Preserve the mailing alias. Text previews give specific repair instructions without echoing recipient data. Keep the approved static 4 x 6 rendering and independent product checks.

**Evidence.** 55 focused and 249 related checks passed. The full suite passed 1,533 tests. TypeScript for the app and the changed tests, lint on 25 source and test files, the offline 118-page build, local route checks, browser chunk scan and file review passed. Ten rendered pages and 2,592 visible glyphs were checked with Poppler. The heading centered at 280 and the overflowing message was held. A first regression caught a rotated frame with an empty corner outside trim. We checked ink against trim and retained full rotated clearance for reserved areas. Three fictional letters and three postcards passed a separate 15-page comparison that rejected wrong and obscured addresses. The 1,820-byte marked and 1,579-byte unmarked static controls matched their prior hashes. The existing Supabase Edge warning about process.versions remains.

**Limits.** The local viewer supplies substitute fonts. This establishes coverage for the installed renderer only. The SVG is a layout aid. Native browser interaction, screen readers, supplier samples, actual typefaces and physical output remain open. The Yellow Letter fixture explicitly references the mailing street. Check the intended property source and copy before offering real mailing. Table layout, unsupported print effects and nonpilot products need separate checks. No access, trial, paid request, order, release, permission or deployment change.

## Private image placement

**December 29, 2026 Eastern · Revision 2026-12-29.19 · G1 / G3 / P0.0c / P0.5 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-private-image-placement).

**Finding.** The old picker expected a URL and let a drag carry the entire saved image record. The drop calculation used the viewport origin. The page was centered elsewhere. Replacement and background uploads also needed to keep their original destination through a slow verification. The first test needed a simulated board and a wait for the replacement to finish. Further checks reproduced a lost custom name after interruption. We also found that Next could leave during a selection and a late placement check could suggest a second upload.

**Change.** In a local rehearsal, use the current personal directory and original. Check the requested action before transfer, verify the owner, original bytes, directory, latest receipt and expiration and check the destination again. Keep a private reference in the design. Drag only a short-lived random handle, scoped to the tab and usable once. Measure the pointer from the transformed board. Apply the full frame including rotation when protecting mailing areas. Keep the existing layer label, frame, fit and opacity. Discard an old source or inline crop during replacement. Check for duplicate upload names under the browser lock. Require a matching interrupted operation before reusing a saved name. Preserve the custom label until confirmation or concealment. If a placement check fails after confirmation, select the saved original. Pause saving, preview and Next during placement. Pause placement while saving or handing the design to an order.

**Evidence.** 62 focused and 238 related checks passed. The full Mocha run passed 1,522 tests. Both application and test TypeScript checks, ESLint on 21 source and test files, the 118-page offline build and the change checks passed. A separate comparison checked 4,925,000 matching pixels on four rendered pages. The local server withheld seven transfer routes (503) and both signed-out proof links (401), all private and uncached. No server-only marker was found in 238 browser chunks. The build still warns about Supabase reading process.versions at the Edge. The first simulated window needed a supplied page rectangle. We changed the replacement check to wait for the new source, and checked the full saved payload after the autosave delay.

**Limits.** The standard application supplies no transfer service. A fictional service exercises the actual designer and local backup with a simulated browser. Save responses and credentials are synthetic. Native pointer layout, accessibility, multi-device transfer recovery, storage permissions, production receipts and supplier acceptance remain unverified. Keep proof, payment, print, trial, deployment and customer access holds.

## Protected editor display

**December 29, 2026 Eastern · Revision 2026-12-29.18 · P0.5 / G1 / G3 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-protected-images-in-the-editor).

**Finding.** A saved reference alone could not reopen artwork in the editor. The background occupied trim while the PDF fitted it to bleed. The full canvas fixture reproduced a two-pixel inset around every image. The empty-page hint also covered background-only designs. An initial library check could miss a withdrawn storage receipt during another image read. A decoded file could still fail when mounted.

**Correction.** Resolve visible private placements on the current side only. Hold conflicting references and enforce placement, byte and pixel limits. Verify each distinct source once for display, including the owner, original digest, file properties and actual decode. Before display, check the current directory, independently verify the complete set on the server and match a fresh request ID and all returned references. Keep the original permission deadline. That read-only check cannot sign, approve or release anything. A failed display, incorrect receipt, lost authority, late response or expired permission withholds the entire protected set. Reopen only after a new verification. Dispose of temporary URLs on changes of side, account, tab visibility or image set.

**Geometry and editing.** The canvas fits the background in the same bleed rectangle used by PDF output. A ring marks the selected layer without reducing its size. Preflight uses the actual contain or cover scale. It flags zero opacity and distinguishes pending private access from a missing file. Keep private cropping paused. Inline crops retain their existing workflow. The current landscape 4 x 6 print check accepts only simple shapes and static text on solid backgrounds with a white address side. Display of a private image does not relax that restriction.

**Regression found.** Two full runs each passed 1,500 tests and failed 14 batching and staff form checks. A batching input passed alone but failed when the editor test loaded first. Running the new background render in a separate process fixed that pair. The full suite still failed. A module trace showed the original image tests also loaded the account provider and React DOM client before the form tests had a window. Separated the lightweight renderer context from the account provider. Restored both original rendering checks in-process. The same input passed with all test files loaded and no early React DOM client initialization. No batching logic or assertions changed.

**Checkout timing.** A wider run passed 229 tests and caught a separate check that assumed the loading label and PDF engine start were simultaneous. The page shows the label before the asynchronous module and byte reads finish. The fixture now waits for the expected second-page task, verifies the exact render count and checks the approval hold before and after that wait. Interruptions and sign-out still require separate recovery. An additional run passed with all 15 Blob reads delayed by 85 ms. No payment or approval code changed.

**Evidence.** Windows with Node 24.22.1. All 47 focused, 230 broader and 1,514 full tests passed. Application and test TypeScript checks and lint on 24 files passed. The full canvas kept a selected or unselected 100 by 50 image at the same dimensions. Background-only artwork remained visible. Both sides and orientations matched the 4 x 6 bleed with and without crop marks. Four independent PDF raster comparisons matched across 4,925,000 pixels at 200 dpi. The offline build generated 118 pages with the existing Supabase Realtime Edge warning for process.versions. Four server-only markers were absent from 237 browser chunks. The compiled local server returned seven 503 transfer holds and two 401 signed-out preview responses with private no-store headers and stopped. Checked 28 paths and the working diff.

**Limits.** The ordinary private reader, verification endpoint and picker remain disconnected. The local test used the actual React canvas with a simulated browser and decoded fictional pixels. Browser rasterization, screen readers, physical printing, permanent storage and live receipt persistence remain unverified. The verification is a point-in-time check. A separately authorized production service must provide durable, consistent reads. Every later PDF needs its own check. No hosted database, supplier, payment, deployment, customer access or trial. Next, test explicit private image selection and placement without persisting temporary data.

## Private media recovery

**December 29, 2026 Eastern · Revision 2026-12-29.17 · G1 / P0.0c / P0.5 / G4 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-personal-file-transfers).

**What changed.** The personal library can exercise a private PNG or JPEG upload, preview and original download against a deliberately injected local service. The ordinary page supplies none. The ordinary API has no connected original store. Names and tags keep their existing controls. Public links, sharing, deletion, external storage and customer access remain disabled.

**Findings and corrections.** Three negative cases initially failed. A damaged image could strand a same-name correction, two simultaneous requests could miss one another while waiting for sign-in, and a stalled response could keep the upload lock after cancellation. Reserve one browser upload slot before any slow work. Abort releases that slot even if the connection stays open. Check cancellation and the exact pending record before changing it. Only a matching, definite rejection before storage can retire a new failed attempt. A plain error or a rejected retry cannot clear an older uncertain result. Corrected two initial test typing mismatches, explicit empty React references and a duplicate dialog key warning. Kept the test auth and directory bound to the same fictional example on every restart.

**Recovery.** Retain an opaque browser ticket per owner and name, with a random operation ID and a fingerprint of the expected upload. Do not retain the file, raw filename, account ID, credential, read permit or URL there. The signed-in owner explicitly reselects the original in that browser. Verify the saved receipt, original bytes, MIME type, length, fingerprint and a fresh owner check. Preserve any newer title or tags. Each preview and download obtains a new matching permit. Pass it only in a header. Release temporary object URLs when the preview closes, expires or leaves the active tab. Hold uncertain, unsupported or changed records.

**Evidence.** Windows, Node 24.22.1 and the installed dependencies. The 37 focused and 209 broader checks passed. All 1,508 Mocha tests passed. The 16 changed or new source and test files passed ESLint. The app and test TypeScript checks passed independently. The offline build generated all 117 pages with the existing Supabase Realtime Edge warning for `process.versions`. None of four server-only markers appeared in 236 browser chunks. Local HTTP returned six 503 responses for held transfers and two 401 responses for signed-out previews, all private with no storage caching. The server stopped. The working-file checks and a scan of 20 paths passed.

**Limits.** Browser storage, Web Locks, file selection, downloads and navigation were simulated. Clearing the browser record or selecting a file independently on another computer cannot recover its operation ID. A new upload after confirmed completion is a separate action. This test does not establish shared deduplication by content, native browser behavior, control over copies already downloaded, production storage, operator permissions or printer approval. No hosted changes, pilot, provider call, spending, trial or deployment. Next, keep protected artwork out of saved editor history while an authorized viewer checks visible layers.

## Published private previews

**December 29, 2026 Eastern · Revision 2026-12-29.16 · G1 / P0.5 / G3 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-published-private-previews).

**Finding.** In the local rehearsal, both authenticated routes could reopen a saved preview after the original lost its private owner status. A confirmed viewer and an unexpired file alone were insufficient. The first correction depended on a storage label and a separate receipt. If both went missing, a protected file could resemble a legacy preview. A late change to the saved sender or current checkout sample could also occur during original verification.

**Correction.** A temporary PDF containing a protected original carries an uncompressed, nonprinting indicator outside its page instructions. It grants no access. Reserve the owner, route, ID, complete reference set, PDF hash, issuance and any sender binding in an independent server record before upload. Keep the original cleanup label and add an opaque fingerprint. Confirm the matching pending record only once. On a fresh GET, verify the original evidence, owner, file and current selection again. Withhold a protected file on partial, absent, conflicting or unavailable evidence. A legacy unmarked PDF still goes through the existing owner, storage, draft and time checks even if the new register is unavailable. No preview reopens the 30-minute window. Hold a marked sample at approval, payment and submission.

**Recovery.** A confirmed write can survive a lost response. A pending receipt is insufficient even if the file exists. A later review gets a new ID. Never publish a pending file by retrying a download. Retain the 30-day abandonment rule, seven-day review and fresh checks before cleanup. Existing proofs and order links remain untouched.

**Evidence.** 56 focused cases and 207 broader cases passed. The authenticated designer and checkout recovery tests used simulated cookies or explicit credentials with fictional accounts. The ordinary checkout rehearsal rejected a marked preview at approval, intent creation, authorization and submission. Poppler found 4,925,000 identical rendered pixels at 200 dpi on four page comparisons, including crop marks. The full suite passed 1,506 cases. Type checks passed for the application and eight test files. Lint passed on 19 files. The offline build generated 117 pages with the existing Supabase Realtime Edge warning. The 235 client chunks had no matches for the four checked server markers. Signed-out requests to both compiled proof routes returned private, no-store 401 responses. Six file actions returned private, no-store 503 holds. Reviewed 23 files.

**Limits.** Only the test process supplies the record adapter and private originals. One restart reconstructs the adapter from the saved fictional records. No production service, cross-system transaction, hosted policy, physical separation, portal acceptance or live signer has been established. This assumes the underlying temporary PDF is immutable. The independent marker protects a surviving file after loss of its labels and record. Wholesale replacement of all evidence is outside this rehearsal. The server cannot recall a copy a user has already downloaded. Keep the customer pilot closed. No vendor call, trial, payment, order, deployment or active storage change. Check personal uploads and interactive recovery next.

## Private artwork in proofs

**December 29, 2026 Eastern · Revision 2026-12-29.15 · P0.5 / G1 / G3 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-private-proof-images).

**Evidence.** A saved reference failed its first local render while the same inline image worked. An image layer or background now carries a versioned original ID and SHA-256 digest. No storage URL, credential, filename or image bytes belong in that reference. Saving preserves it but confers no right to open it. Each proof resolves it using the current owner, the private directory and the independent original and acceptance record. Validate each placement before using the per-PDF cache. Keep the byte and pixel limits. Block missing files, stale IDs, mixed source fields, conflicting checksums and ambiguous or changed ownership. Hiding a layer excludes that placement. No remote fallback.

**What failed during review.** The first file could lose access while a second file was being checked. A linked designer preview and a checkout sample also returned success after a simulated change during final sender or price verification. Reproduced all three failures. Recheck the complete directory set in one owner-filtered query after the byte checks, verify the linked sender before the last artwork check, and verify again just before registering a checkout sample and before returning its handle. The request carries the active viewer on both POSTs. An aborted request or lost authorization withholds the handle. A temporary upload or an unapproved review row can still have completed. Retain existing cleanup and require fresh review. Independent systems do not provide an atomic write.

**Checks.** Owner-scoped backup, saved-design create and edit retries, foregrounds and backgrounds, PNG and rotated JPEG, matching two-page PDF bytes, tampered originals, viewer headers, user changes and aborted requests. All 37 focused and 199 broader cases passed. The simulated checkout exercised the actual sample registration boundary. Three disposable PostgreSQL clusters checked the SDK query shape against explicit SQL. Three original IDs matched together after restart. A changed checksum, another owner or a public file failed. The clusters were removed. Independent Poppler coverage matched 248 samples on four reference pages. Lint passed for 20 source and test files after a fixture naming fix. Application and eight test file type checks passed. The complete local suite passed all 1,499 cases. The offline build generated 117 pages with the existing Supabase Realtime Edge warning. The 235 browser chunks had no matches for the four checked server markers. Six loopback HTTP operations stayed closed with private, no-store responses. File checks covered 24 paths.

**Limits and next check.** Private storage has no configured destination. The route exercise injects fictional services and simulates pricing eligibility to reach rendering. The ordinary 4 x 6 print qualification still excludes images. Full checkout, official proof and printer release with private originals remain unqualified. Test reopening a temporary file, including an interrupted registration and loss of access after issuance. Preserve the existing 30-minute expiration and 30-day plus seven-day cleanup policy. Keep supplier verification and real browser testing open. No new permissions, hosted access, payments, messages, supplier submissions, trials, pilot access or deployment.

## Private artwork recovery

**December 29, 2026 Eastern · Revision 2026-12-29.14 · G1 / P0.5 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-private-artwork-recovery).

**Scope.** Use an injected private store with original files and independent acceptance records. Neither API path has an active destination in the app. Requests to the closed paths stop before reading the body. Keep the avatar bucket, former shared links, hosted storage, permissions, pilot and release settings unchanged. No real accounts, personal files, supplier calls, purchases, trials, approvals or deployment.

**An original is distinct from its directory entry.** The prior service derived public URLs from the shared avatar bucket and attempted deletion after an uncertain index response. In the local exercise the current owner supplies one stable upload UUID, original name, digest and bounded PNG or JPEG. Validate the original before persisting it. Use the original bytes for a personal download. Use normalized image data for rendering. Keep the filename in the directory editable. Never issue an object path or a public or signed storage URL. Both upload and receipt writes are create-only. No automatic removal, reindexing of confirmed missing records or rollback of later name or label edits.

**Recovery.** Query the original, directory and acceptance record on the same operation. Compare content, original identity, expected owner, verified destination, timestamp and private scope. Resume an interrupted insert only on confirmed absence. A receipt with a missing index, an altered original or conflicting evidence requires review. For an uncertain write, retry the same bytes under the same operation. Never send another request with a fresh ID just to bypass an uncertain result.

**Read access.** The client supplies a scoped file selection. Require the authenticated owner, original uploader, no team and no public flag. Bind a short-lived permit to the exact revision and verified original. The local lifetime uses the same 30-minute interval as temporary proof review. Recheck sign-in, private status and expiry across the read. Return private uncached bytes with a neutral download name. This protects future requests. An owner can still retain a downloaded file.

**Findings and corrections.** A deterministic race initially rejected a matching upload when the other request finished between two reads. A change during receipt lookup could permit one extra internal read or index write. No wrong-account download completed. An incomplete storage response also looked like absence. Forced timing checks now require a fresh matching row, current session and unexpired permission before byte access, a fresh check before indexing and explicit confirmation of absence before creation.

**Evidence.** Passed 15 focused, 157 broader and 1,493 full Mocha tests including the Windows fixture checks. Both TypeScript checks and ESLint on 13 files passed. The offline build generated 117 pages. No server markers appeared in 235 browser chunks. Verified six closed operations over loopback HTTP against the built app. Each returned a private, uncached 503. The temporary server closed. The first launch command repeated a local variable and stopped before listening. Corrected the local command. Replayed three interrupted writes, restarted the two databases independently and concurrently tested matching and conflicting byte uploads. An empty replacement directory remained empty. Verified removal of all three temporary PostgreSQL 17 clusters. File checks passed. The existing Supabase Realtime Edge Runtime warning remains.

**Limits.** The test adapter uses the installed PostgREST client and validates its queries before applying equivalent SQL to the existing table and timestamp trigger. A second temporary database simulates protected object storage. These are local, single-host simulations. They do not verify hosted access policies, real session revocation, object immutability, quota, account-wide rate limits, key management or physical failure independence. Test authenticated designer resolution next. Exclude sharing, permanent deletion, bulk downloads, unverified file types and active transfers until their separate gates pass.

## Complete image proofs

**December 29, 2026 Eastern · Revision 2026-12-29.13 · P0.5 / G1 / G3 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-images-and-codes).

**Reproduction.** A missing URL and a damaged PNG each produced a two-page PDF without the expected image. One fictional URL reached a transport stub. An older design lost both background images. A QR destination could lose one recipient field and still encode. A second review found a visible layer with zero opacity, three-digit color codes, missing sources in the editor and an error message that only suggested retrying. Direct React checks reproduced the editor and image measurement crashes.

**Corrections.** The renderer accepts bounded inline PNG and JPEG files. No supplied URL is fetched. It checks the container, decodes pixels, applies orientation and normalizes to sRGB PNG with transparency. It keeps a separate cache and budget for each PDF. Centered cover and contain, rotation, clip and opacity apply to the image frame. Keep both legacy backgrounds. Reject incomplete layers and unverified references. A visible QR must have a complete destination, valid distinct colors and a frame within trim. Stop either simulated route before saving or registering a rejected proof. The designer and checkout show an approved correction message and withhold the PDF. Clear stale review, price and consent. Keep other failure details private.

**Editor.** Reject supplied remote, temporary and unresolved image sources before DOM display, measurement or cropping. Flag missing artwork, hide paused upload controls and allow removal of a broken background. Clear dimensions when a source or account changes. A new crop requires readable dimensions and inline output. Remove the original link from the cropped layer. Do not infer print quality from the editor check.

**Evidence.** Passed 176 focused and 1,474 full Mocha tests on repeat. After a fixture-only change, 60 restore and reservation checks passed. Both TypeScript checks and ESLint on 33 files passed. The offline Next.js build generated 116 pages. No server markers appeared in 233 browser chunks. Checked both PDF pages visually and verified 248 independent color samples in four Poppler renders. Exercised the real React components in a simulated document with fictional files and a simulated crop canvas. Corrected the damaged 1-pixel example, retained a negative check, supplied explicit data for positive QR samples and covered missing values separately. Verified the previously failing endpoints with synthetic transports and no remote fetch. File checks passed. The existing Supabase Realtime Edge Runtime warning remains.

**Windows verification.** The first full run had 1,472 passes and two EPERM errors moving temporary proof and reservation directories. Both tests passed unchanged in the sandbox. The complete repeat outside the sandbox passed before integrating the fixture change. Only the Windows fixture move now allows five bounded retries on EPERM or EBUSY. It checks the approved temporary roots, original directory identity and snapshot metadata and refuses an existing destination. Persistent, changed or ambiguous states fail the test. No application decision, permission or checkpoint write is retried. Four synthetic tests include a completed move with a lost reply. The next full run includes those four checks.

**Scope.** The 10 MiB per-file limit follows the existing file dialogs. Other bounds are interim local processing limits. Check the installed Sharp runtime before any future rollout. Missing decoder support blocks the proof. Tests use generated images, fictional identities, simulated sign-ins and storage. The checkout fixture isolates rendering behind simulated prerequisites. Real product eligibility remains closed. The directory, old links, permissions and hosted objects are untouched. Browser connection, camera scanning, native cropping, production color, supplier acceptance, private storage and full printer output remain unverified. No new dependency, paid action, trial, pilot or deployment.

**Recovery.** Correct or remove the affected artwork. Regenerate the complete proof and review every page again. Keep previous evidence separate. Test an independently controlled private artwork store next using fictional files and disposable services.

## Personal files and interrupted edits

**December 29, 2026 Eastern · Revision 2026-12-29.12 · P0.0c / G1 / G2 / G4 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-personal-file-edits).

**Reproduction.** Two fictional owners. The old library returned another person's public file, a storage path and a custom field without a private cache policy. It accepted both edits from the same initial state. The second edit removed the first label. The tag dashboard also counted three records where the new file directory showed one.

**Personal directory.** Authenticate the current login, confirm the expected viewer and use that principal for database calls. Require an owner upload, no team and no public flag. Verify exact page totals, lengths, ID order and field types. Match tag counts to that scope. Send file details and label strings only. Do not infer a transfer right from this response. Recheck account and results across both dialogs. The dashboard now links to the same library.

**Changes.** A rename affects the display name. Keep the extension, original filename, bytes and storage path. Tag actions change one complete label at a time. Verify ID, normalized name and owner. A comma stays within one label. Check the latest selected revisions before creating a tag. Decline label collisions on unselected files too. Compare the full timestamp in the conditional update, confirm the returned metadata and read back the file and tag. Require a later instant down to PostgreSQL microseconds. An earlier check accepted an equivalent instant with a different offset. The corrected test distinguishes that case from a later edit within the same millisecond.

**Interruptions.** Stop on the first uncertain write. Recheck current files before continuing. One of three edits was confirmed, the second lost its receipt and the third was not attempted. The subsequent read showed the first two changes. A requested update then touched only the remaining file. A separate visibility interruption stopped the remaining writes. A changed file on another page initially stayed selected. A new label initially matched a different file's existing label. A late revision initially left a misleading confirmation. Reproduced and corrected all three. The same-account dialog preserves unsaved input across visibility checks only if its records still match. A session change, history navigation or withdrawn file closes that view.

**Data and checks.** Windows with fictional accounts and two isolated PostgreSQL 17 database exercises. Used the installed SDK against a simulated file transport. Tested concurrent writes and a database restart on 1,001 personal files. Cleanup passed. Passed 32 focused and 1,457 full Mocha tests. Both TypeScript checks and ESLint on 38 files passed. The offline Next.js build generated 116 pages. The separate test type check covered 11 TypeScript files. Four server-only markers were absent from 233 browser chunks. The existing Supabase Realtime Edge warning remains. No provider calls. An initial test fixture had a duplicate closing block. The separate test compiler also caught a missing count annotation. Both were corrected before this run. A local negative test found that a damaged or missing image could leave a valid-looking PDF with no image. Start private artwork verification by rejecting incomplete proofs.

**Open.** Personal metadata and file delivery are separate. The migration for the assets bucket declares public access and profile pictures rely on that bucket. The application no longer creates or signs from it through the media handlers. The old bulk, share, image, usage, file transfer and deletion paths hold without retrieving objects. The editor cannot fetch a saved upload or send new bytes through these paths. No storage or permission change. Old links or already cached copies have not been revoked by local code. Check a dedicated private artwork flow next. Validate each supported file type, proof rendering and individual reads before enabling any transfer. Check sharing, revocation and bulk reads separately.

**Limitations.** The directory is a sequence of reads. Tag labels are stored as names. Separate file edits and tag creation do not share one database transaction. A concurrent association can still require review. The React exercise uses a simulated document at 375 and 1,280 pixels. No built-in browser connection, native history, actual Auth, deployed policies, storage contents or external service checks. No real files, live actions, deployment, spend, trial or pilot.

## Mailing list filters and personal tags

**December 29, 2026 Eastern · Revision 2026-12-29.11 · P0.0c / G1 / G2 / G4 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-mailing-list-filters).

**Reproduction.** The original nested list read returned a foreign label in the fictional transport. It did not request ownership checks. Reversing the rows changed both the three largest lists and the three sampled lists. Selecting a descending count did not apply that order. The January date test included January in the previous month. Quick and advanced tag filters retained different selections.

**Directory.** Query active lists under the viewer's session. Separately query links through active, accessible parents and personal tags. Match the signed-in owner and creator, no team, private visibility and no system label. Return the name and ID only. Page each relation with exact totals, strictly increasing keys and complete page lengths. Check both join IDs, reliable names and record counts. Preserve authorized shared lists. An invalid list response closes the directory. An incomplete tag response removes the labels and offers a fresh check without pretending that the lists have no tags. Pause a filter that references unavailable IDs, even under OR. Revalidate the session on return from the service and after parsing the directory or records. Realtime notifications cause a reread, never a direct update from the event.

**Selection.** Quick and advanced controls share one set of personal tag IDs. Match any or all selected tags. Search text and local creation date always restrict the result. Combine list-name rules, selected lists, tag matches and inclusive record ranges. Only then select the largest lists or a repeatable sample, order the result and paginate. Resolve ties by ID. Local calendar windows include today in the rolling ranges. Last month excludes this month. Identify missing dates. Pause incomplete, unsupported or invalid conditions. Do not equate a count of records with a mailing quantity. Recipient fields and mailing history are unavailable here. No writes, sends or permissions were added by the filter controls.

**Follow-up.** Independent review prompted six additional reproductions. A new list in a focused tab was absent from today's results. An older rename reappeared after a filter cleared. Campaign and history dialogs retained a withdrawn name or reopened. Two late replies reached a changed login when the account event never arrived. Refresh the date boundary on new data. Clear invalid dialogs and check each current login before showing the result. All six cases passed after the fixes. The combined scenario originally asserted that it only read lists and tag links. It now separately verifies exactly one history read and one record read for the original list and account after those dialogs are exercised. It permits zero writes. Existing saved names, edit, opt-out, version and account checks passed separately.

**Database and components.** Two fictional viewers, inactive and shared lists, 1,001 active lists and 1,001 links. An interrupted visibility change invalidated the tag count. Fresh reads and a PostgreSQL 17 restart preserved the original rows and association IDs. The cluster was removed. The exercise used real SQL and the installed SDK with a simulated transport and visibility rules. The React document exercised 23 lists at simulated widths of 375 and 1,280 pixels. The existing focus simulation emits a Node timer warning. No unexpected request was observed.

**Checks.** Windows with fictional accounts and an isolated database. Passed 47 focused and 1,450 full Mocha tests. Both TypeScript checks and ESLint on 34 files passed. The offline Next.js build generated 116 pages. The separate test type check covered six TypeScript files. Four server-only markers were absent from 233 browser chunks. The existing Supabase Realtime Edge warning remains. No provider calls. An earlier full run overlapped test expansion. It passed 1,449 checks and failed the outdated request list assertion. The final repeat ran after all fixes.

**Limits.** A traversal is not one transactional snapshot. Same-count changes between pages are possible. Docker Desktop was stopped. The updated isolated Auth and PostgREST exercise, actual access policies, real event delivery, native history and visual browser checks remain open. The built-in browser remained unavailable. No regular or hosted database, policy, supplier, trial, customer access, deployment, payment or production action. Next, verify the media library's active tag and artwork paths.

## Personal tag history and media counts

**December 29, 2026 Eastern · Revision 2026-12-29.10 · P0.0c / G1 / G2 / G4 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-personal-tags).

**Original behavior.** The route accepted a different account hint, exposed a parent field and omitted private cache controls. One asset with a repeated label counted twice. A failed media read looked unused. A delete with no matching row reported success. The React screen kept a label across sign-out and included an invisible tag in its count.

**Account scope and use.** Require the signed-in owner and creator, private visibility, no team and no system tag. Return only the needed fields and check the viewer on each reply. Read exact counts with ordered IDs. The simulated SDK transport verified 1,001 labels and assets, gaps, replays, mismatches and failed reads. Media counts refer only to the owner's files. Count each normalized label once per asset. Distinguish a real zero from unavailable or ambiguous counts. Media links use names. List links use IDs. Withhold rename, deletion, merge, bulk changes, recipient search, simulated activity and unverified transfers. Search by name, description and category, combine category and file use, and navigate 12 tags per page in either layout.

**Save and recover.** Validate the original fields and current identity on the write. Compare nullable fields in the update. Insert new names once per owner with a stable identifier. Verify the affected record and a separate directory read. A lost receipt requires fresh evidence. Two PostgreSQL 17 sessions waited on each contested operation. One equivalent new name and one reviewed edit won. Another account kept its own label. After lost replies, restart and replay there were no extra writes. The list association and media metadata stayed intact. The first exercise exposed a malformed generated UUID. The corrected exercise passed and removed the disposable cluster.

**Follow-up checks.** Simulated focus refreshes file counts. On a tab change, conceal the screen and keep unsaved fields only in memory. Resume after verifying the same session and the unchanged original. Close on a changed original or sign-out. A description-only change preserves an unset color. Interruptions at five authentication stages timed out without resuming the save. After a committed write with a lost reply, a reload showed one record. These checks cover the helper used for media labels. Separately verify each media screen's response to helper failure.

**Checks.** Windows with fictional accounts, an isolated database and simulated services. Passed 21 focused and 1,438 full Mocha tests. Both TypeScript checks and ESLint on 25 files passed. The offline Next.js build generated 116 pages. The separate test type check covered nine TypeScript files. Four server-only markers were absent from 234 browser chunks. The existing Supabase Realtime Edge warning remains. No provider calls.

**Limits.** The installed SDK used simulated transport. A concurrent change that preserves the count is possible across pages. Field comparisons cannot detect a change followed by an exact restoration. Independent writers and database permissions still need review. In particular, the earlier policy in `20260613010000_fix_rls_pii.sql` includes teamless tags in authenticated reads. Application filtering cannot establish database isolation. The React document used widths of 375 and 1,280 pixels. The built-in browser was unavailable. Real navigation, rendered layout and deployed authorization remain open. No permission, existing data, provider, trial, charge, print, customer access or deployment changed. Next, check list filters and the scope of associated tags.

## Staff account history and credit checks

**December 29, 2026 Eastern · Revision 2026-12-29.9 · P0.0c / G1 / G4 / G5 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-staff-accounts).

**Observed failures.** A simulated staff directory returned a private settings field and a count of zero alongside one account. A rendered page kept the name after sign-out and displayed an unknown status as active. A user with more than 20 orders had no path to older ones from this page. A generated recovery link was reported as an email sent. Two simulated entries of $2 and $3 from a $1 balance both succeeded with conflicting totals. A read failure started a new entry from zero. A 51-entry ledger hid an inconsistent oldest entry.

**Account scope.** Require a staff session and validate exact page counts, requested filters, fields and unique account IDs. Search the name fields only. Use a stable ID to break sort ties. Recheck the viewer before displaying the result. Clear account details and dialogs on hide, sign-out or viewer loss. Preserve unavailable statuses. Keep the owner filter in the older-order view. An explicit clear returns staff to the full order list. Limit notes to the relevant account. Verify account identity, previous status and the affected row around an existing status action. Do not infer a delivery from a generated recovery link. Check the returned identity, email, purpose and presence of a link without returning the link. No change to role assignments or access policies.

**Personal account credits.** Read one exact snapshot of up to 1,000 rows. Check the owner, cents, unique entries, timestamp order including microseconds, opening amount and every subsequent balance. Show at most 50 rows with a verified total. A longer, partial, ambiguous or contradictory history has no supported balance. At 1,000, keep the verified balance read-only. Require the reviewed revision before changing any amount. Use one deterministic successor ID per account and predecessor under the existing primary key. Insert only. Two different changes to the same reviewed balance must compete for that ID. Never merge these entries with supplier credits, card charges or refunds.

**Recovery.** Verify a matching staff activity entry for each new ID. Require the original actor, amount, type, account and resulting balance. Hold a missing or conflicting receipt, an unexplained later legacy row or a failed activity read. The credit and activity writes remain separate. A lost response after the first write may require manual reconciliation. A second entry cannot repair it. Historical rows without the new ID format receive arithmetic checks only. There is no independent recovery guarantee if both records are restored together. Any independent writer or direct database access needs separate verification.

**Regression evidence.** Two independent PostgreSQL 17 sessions reached the contested insert. One won. Both original requests failed after restart. A fresh review reached $6. A $0.15 debit survived a second restart with one entry and a $5.85 balance. The missing event blocked any further adjustment. The separate notice scenarios passed with two writers, four races, a restart and no repeated notices. Both temporary clusters were removed. A second review reproduced an unchanged ledger clearing an apparently valid credit response and a five-minute browser clock difference hiding the account. Check future timestamps on the server. For credits, status changes and notes, keep actions paused until a fresh read confirms the expected result in the same session. Incorrect account receipts and contradictory entries stayed unconfirmed. Failed checks included test-only TypeScript inference for the counter assertions. Explicit numeric types passed. On the first full run, 1,427 tests passed and two Windows temporary directory renames failed with EPERM. The two proof and reservation restore cases then passed unchanged in the same sandbox. The full repeat used the same assertions outside the sandbox. The transient file error may recur.

**Checks.** Windows with fictional records, a local database adapter and simulated service responses. Passed 63 focused and 1,429 full Mocha tests. Both TypeScript checks and ESLint on 34 files passed. The offline Next.js build generated 116 pages. The separate test type check covered 11 TypeScript files. Four server-only markers were absent from 233 browser chunks. The existing Supabase Realtime Edge warning remains. No real messages or provider calls.

**Open.** The React screens ran with simulated sessions and DOM widths. The built-in browser was unavailable. Verify actual navigation, visual layout, cross-tab role changes, database API results and policies, real staff recovery and delivery separately. No migration, existing database, real profile, payment, supplier, hosted service, trial, dispatch, pilot or deployment changed. Next, verify private tag and list operations.

## Proof publication and customer notices

**December 29, 2026 Eastern · Revision 2026-12-29.8 · P0.3 / P0.5 / P0.8 / G1 / G5 · Local verification.** [Repeat the checks](../tests/orders/README.md#verify-customer-notices). [Review a notice](order-incident-response.md#customer-notice-review).

**Observed failures.** An upload acknowledgment alone could produce a ready notice for a damaged file. A lost database reply or account lookup failure could report proof failure after publication. A rejected message left no record. A quantity edit immediately before publication and a changed deadline during the claim could each be overwritten or ignored. A later decision timestamp could pass the notice check. A file replacement during a notice suppressed email but still returned ready. Both transports lacked an explicit time limit. An older payment test omitted the mailing quantity. A separate test then confirmed that the route read the payment before detecting an absent or inconsistent count. Simulated failures reproduced these cases.

**Private proof.** Write under the original owner, order and digest without replacing a file. Read the stored file, check the PDF header, MIME type and bytes against the rendered digest, then recheck the mailing. Compare the existing order, hold, quantity, amount and prior revision on publication. Read the resulting reference and file again even after a lost reply. Two simultaneous publishers yielded one saved reference and a single simulated notice. After notification, check readability and the current order again. A changed file returned 409 for the retry and 503 on download. The protected download and final proof check share the same file test. The lightweight PDF header check alone cannot validate a PDF layout.

**Separate outcomes.** Each new submission, published proof and confirmed payment records a pending notice with the event. Require the saved count to match the priced quantity before any approval lookup. Keep the release of a verified unused hold independent. Check the notice state before reserving payment. Record the payment notice only after the actual capture time is known. Require a current account, matching verified email on two reads, matching order, amount, revision, decision and original deadline. Check the proof file again before a proof notice and check refund operations before a payment notice. A conditional claim changes the revision. An interrupted claim stays uncertain. A rejected or skipped attempt goes to review if the original state still matches. Both transports time out after five seconds. A timeout is uncertain. Acceptance represents a successful transport response only. No provider response body, recipient or signed PDF link goes into a receipt. The common transport timeout also applies to existing invitation, shipment and vendor messages. It introduced no new sender, periodic worker or automatic resend.

**Database.** Two disposable PostgreSQL 17.11 checkout exercises covered a lost capture reply and recovery of a previously recorded capture. Two competing proof notice calls per run produced one accepted claim. Each checkout produced one simulated payment notice attempt and retained the original approval and capture. Both rolled back, restarted with seven empty tables and removed their clusters. The private report passed 136 cases with the charge column and 136 without it, including 52 new notice cases in each. An earlier fixture used two clocks to set a review timestamp. Using the disposable database clock for that test removed the mismatch without changing the approval window.

**Concurrent claims.** A separate local PostgreSQL 17 cluster exercised the application’s confirmation logic through a small SQL adapter. A third session held the order until two distinct contenders were blocked on the row in each of four tests. Acceptance and a reply lost after simulated acceptance each recorded one attempt. A lost claim reply and a concurrent quantity change recorded none. Both callers replayed the original request after a database restart. All four original states and counts persisted. The cluster was removed.

**Checks.** Windows with fictional orders, files and simulated providers. Passed 156 focused, 28 repeated after final adjustments, and 1,410 full Mocha tests. Both TypeScript checks and ESLint on 14 files passed. The offline Next.js build generated 116 pages. The separate test type check covered five TypeScript files. Four server-only markers were absent from 233 browser chunks. The existing Supabase Realtime Edge warning remains. No live mail or payment actions were performed.

**Open.** The conditional updates coordinate application writers that advance the notice revision. They cannot protect unrelated unversioned changes to arbitrary metadata, make identity and transport atomic or detect a complete rollback to an earlier consistent snapshot. The checkout SQL adapter serializes statements on one transaction. The row race verifies contention at the database. Integrated application workers, PostgREST and independent recovery evidence remain open. Historical data without notice markers provides no delivery evidence. Real delivery, bounces, shipment messages, provider receipts, hosted storage, integrated database concurrency and staff rehearsal remain open. Preserve the original record and investigate uncertain receipts before any authorized retry. The pilot remains closed. Next, check staff directory privacy and the accuracy of older account histories.

## Recover the original checkout

**December 29, 2026 Eastern · Revision 2026-12-29.7 · P0.1–P0.3 / P0.5 / P0.8 / G1 / G4 · Local verification.** [Repeat the checks](../tests/orders/README.md#check-interrupted-checkout). [Check an incident](order-incident-response.md).

**What failed.** After an order insert succeeded but the checkout link failed, a passive draft read found the order. Its screen offered proof generation and release even though both depended on the missing link. A capture reservation could survive without proof approval. A second approval request could use that reservation. Recovering a link also accepted changed draft content under the same timestamp. The page enabled approval while the PDF engine was still drawing.

**What changed.** The owner can explicitly restore the existing association. GET requests remain passive. Recheck the signed-in account, submitted order, original server review, active draft and canonical digest, preview and approval times, amount, currency, quote, attempt, charge and deadline. The original submission must have preceded preview expiry. Do not renew the 30-minute sample or the card hold. An already linked submission returns its original ID. A conditional write and reread recover a lost acknowledgment and two concurrent attempts without a second order. A later draft stays open. Closing it is a separate guarded operation.

**Review.** The owner page requires both sides of the verified current PDF to display before first approval. A failed render, extra page, replaced bytes and delayed work after sign-out kept approval closed. A lost reply requires a fresh status read. Page display is a client check. It cannot prove a person read the proof. Server checks independently bind the PDF, owner, order, approval, payment and deadline.

**Interruption and recovery.** Interrupting capture reservation before the approval timestamp, including at the exact four-hour cutoff, stopped both payment and release. Preserve the evidence for staff. Reconciliation checks an existing successful capture only. Recheck the original timely approval, charge, amount and refunds. Never create an approval by replay. With an unused matching authorization the owner can still request release after the proof cutoff. A lost cancellation response recovered without a second cancellation.

**Database.** A first assertion incorrectly expected an expired draft to have a retry record. The retry correctly returned no record and the attempt remained unassigned. A separate test expected a pending refund against an unconfirmed capture. The database correctly refused the insertion. The revised test verifies that refusal and tests pending reservations before and during reconciliation of a recorded capture. Two disposable PostgreSQL 17.11 runs, one per capture path, preserved the original approval, recorded one simulated capture and handoff, rolled back and reopened with seven empty tables. Both temporary clusters were removed. The separate incident exercise passed 84 examples with the charge column and 84 without it.

**Checks.** Windows with fictional data and simulated providers. Passed 125 focused and 1,407 full Mocha tests. Both TypeScript checks and ESLint on 32 files passed. The offline Next.js build generated 116 pages. The separate test type check covered 12 TypeScript files. Four server-only markers were absent from 233 browser chunks. The existing Supabase Realtime Edge warning remains. The built-in browser remained unavailable. The earlier fallback could not load the local app. The owner page ran in a simulated DOM with a simulated PDF.js engine.

**Limits.** The SQL adapter used the actual payment and review migrations with a limited local schema. It did not exercise hosted Auth, PostgREST, provider settlement or printer operations. Conditional updates and repeated reads do not make separate tables or external calls atomic. Verify genuine concurrent edits and lost responses in an integrated disposable stack before any pilot. Keep uncertain links, payment, approval and dispatch in review. The pilot remains closed. Next, separate proof publication and payment confirmation from notification outcomes.

## Staff dashboard and service checks

**December 29, 2026 Eastern · Revision 2026-12-29.6 · P0.0c / P0.1–P0.2 / G1 / G4–G5 · Local simulation.** [Repeat the checks](../tests/lib/admin/README.md#check-dashboard-readings). [Investigate an original order](order-incident-response.md#staff-order-checks).

**Evidence before repair.** An in-memory interceptor blocked a Stripe balance request on page load. A configured fictional key made AccuZIP look healthy. A database failure exposed its raw message and made the profile count appear to be zero. One simulated payment appeared as $197 of revenue from a response that supplied one of 1,001 rows. The dashboard fetched unused pricing history and left five loading messages after failed requests. Settings showed a payment mode and hosting provider regardless of available evidence.

**Service checks and counts.** The authenticated staff profile read verifies that one request. The home page and Settings make no additional provider probes. Stripe and AccuZIP remain unchecked. The home page requests exact counts only, including test records. Distinguish zero from an unavailable or inconsistent count. Compare this month and the prior calendar month in UTC. Deny requests outside the staff roles or with a mismatched viewer. Staff reads bypass storage in the browser cache. The actual components concealed accounts, took down delayed results, retried failed reads and rechecked the role while visible in a simulated DOM.

**Existing payment view.** Keep the order, owner, authorization, USD amount, original charge, intent, quote, capture decision, timestamps and refund receipts together. Exclude test payments. Unknown mode, an interrupted capture, pending or inconsistent refunds, duplicate references and incomplete result sets withhold the amounts. A missing profile cannot attach a different name. A direct timeline request also withholds uncertain payment records. Use integer cents and attribute refunds to the original UTC capture day. The average uses recorded captures, including fully refunded ones. The chart period applies only to the daily view. No new financial report or provider verification was added.

The staff health and analytics responses changed with their application consumers. Separate clients outside this repository remain unverified. A privacy test mistook a timestamp ending in .197Z for a payment. Strict response checks now allow that timestamp and fail on an unexpected total.

The fictional example recorded $217.50 less $20.50, another $12.34 and a fully refunded $100. The total was $209.34 across three captures. The average was $69.78. A separate $999.99 test charge contributed nothing. The checks included 41 payments, a duplicate receipt across two requests, 1,001 records, midnight at the year boundary and a fully refunded day. A first combined run caught a shared test object. Each scenario now starts with independent counts.

**Verification.** Windows, fictional data and the installed client with a simulated transport. Passed 82 focused and 1,403 full Mocha tests. Both TypeScript checks and ESLint on 20 files passed. The offline Next.js build generated 116 pages. The separate test check covered five TypeScript files. Four server-only markers were absent from 233 browser chunks. The existing Supabase Realtime Edge warning remains. The native browser was unavailable. The earlier fallback could not open the local app. The page checks used a simulated DOM.

**Limits and recovery.** These separate reads are an operational summary. The app holds incomplete results, including a server row cap, for review. The summary cannot certify provider settlement or a transactionally consistent financial close. Check original payment records and incident references. Keep financial reporting deferred. Retest the integrated service, actual signed-in browser and small-screen layout separately. No trial, contact, role change, live account, database change, payment, pilot or deployment. Next, verify the interrupted checkout link and proof cutoff in isolation.

## Staff order history and recovery

**December 29, 2026 Eastern · Revision 2026-12-29.5 · P0.0c / P0.1–P0.3 / P0.7–P0.8 / G1 / G4 · Local simulation.** [Repeat the checks](../tests/orders/README.md#check-staff-order-history). [Investigate a hold](order-incident-response.md#staff-order-checks).

**Reproduced.** A recorded shipment appeared as Submitted, a missing profile crashed the table and a $217.50 capture appeared close to $2 with an invalid date. A staff detail read returned completion without independent evidence. It also exposed proof references and raw audit values. An interrupted refund could still leave fulfillment controls visible. The payment check in isolation accepted a lost reply before the existing final check of pending refunds. A replay could report a terminal result without its provider receipt.

**Staff history.** The list, detail and account use the same shipment evidence as customer history. The recorded status filter stays separate from the checked result. The account shows the exact number of orders, the most recent 20 and their linked or unlinked payments. Missing amounts and dates stay unavailable. The detail limits audit events to the latest 20. No raw proof paths, audit notes, payment metadata or dispatch receipts travel in that history. Only the individual staff order includes its payment reference. Both staff roles passed the fictional reads. Ordinary users, missing sessions, stale replies, wrong owners, invalid filters and incomplete results did not receive a successful private view.

The components conceal history on page exit, sign-out and account changes. They recheck authority before displaying a response and every ten seconds while visible. A missing response during the short access check hides the view. Delayed session reads stopped simulated actions when the original screen closed. Interrupted dispatch, credit, note, password reset and refund requests require review. Page restoration alone cannot resolve an interrupted operation. Screen state is temporary. It cannot replace durable reconciliation across browsers or restarts.

**Refunds.** A $217.50 capture less $20.50 leaves $197.00. The screen rejected $197.01 and sent a fictional $12.34 request as 1,234 cents against 2,050 refunded cents. The server matched the previous balance, checked the complete ledger and confirmed the sole reservation before attempting a refund. A new request with a different operation reference could not bypass an outstanding reservation. A lost, stale, mismatched or incomplete receipt held further action. Pending and reserved responses remain open. Confirmed failures and cancellations have their own messages. Only the same operation and viewer with a successful receipt trigger a refresh. Verify the ledger before and after checking the charge. A refund reservation arriving during that check prevented handoff. A refund does not cancel printing.

**Dispatch and incidents.** Check all previous attempts before retry, after reservation and before handoff. A changed claim, older unresolved attempt, tied time or conflicting receipt stops the attempt. Nineteen confirmed failures while staging files still permit a twentieth attempt. A 21st row signals an incomplete bounded view and requires review. The SQL report checks earlier attempts independently and retains holds for paid orders lacking supplier evidence, ambiguous dispatches and historical campaigns without evidence of mailing. The local production reader still supplies no authority.

**Verification.** Windows, local working files and fictional data. Passed 184 focused tests and all 1,390 Mocha tests. Three isolated checkout simulations passed with the injected save and payment interruptions. Checked 57 source and test files with ESLint. Application and 19 test file TypeScript checks passed. The offline Next.js build generated 116 pages. Four server-only markers were absent from 234 browser chunks. The existing Supabase Realtime Edge warning remains. A disposable PostgreSQL 17 cluster passed 51 cases with a charge column and 51 without. Both rollbacks stayed empty after reopening. Removed the cluster. The PowerShell parser passed. The Docker harness remains unrun. The first combined run exposed a fixture missing the null correction field. It passed after the fixture matched the database response. Verification used a simulated DOM. The native browser remained unavailable and the earlier fallback could not open loopback.

**Limits and recovery.** Check the original order, payment, operation and supplier receipt. Do not resubmit, refund again or change shipment state to resolve missing evidence. Verify the integrated database, concurrent transitions, durable holds, signed-in browser and real supplier behavior separately. No role, permission, regular database, external service, customer charge, trial or release changed. The pilot remains closed. Next, check the staff dashboard for automatic provider calls and misleading counts before opening it with normal settings.

## Release and shipment history

**December 29, 2026 Eastern · Revision 2026-12-29.4 · P0.0c / P0.7–P0.8 / B5–B6 / G1 / G4 · Local simulation.** [Repeat the checks](../tests/orders/README.md#check-shipment-evidence). [Reconcile an incident](order-incident-response.md#shipment-records).

**Evidence before repair.** A legacy attempt could advance to shipped with HTTP 200. A stored assignment and matching tracking could display Mailed without an independent receipt. The staff panel offered actions on an unverified attempt and the submission replay repeated the stored shipping claim. A changed order total, a conflicting date or an unknown status could still appear successful. The failed-update action could contradict a verified production record. Tests reproduced these disagreements before the corresponding changes.

**Local behavior.** Check customer approval and capture first. Verify the four-hour proof deadline and capture before expiry. Match the owner, approved PDF, order, exact USD charge, quantity, vendor, dispatch, job, package, supplier PDF and revision. Require independent current written approval, portal approval, staff release, production and applicable mailing and delivery receipts. A proof handoff alone cannot advance production. The independent reader returns no evidence outside the fictional test process. A setting, package, callback or staff input cannot supply the missing authority.

The owner detail and list and the staff dispatch panel hold uncertain records. They withhold tracking and dates on a mismatch. Only the verified missing step can resume after a partial update. Recheck current evidence before order writes, before closing a correction and on both sides of a notice claim. Keep the corrected tracking after an older callback. Do not resend an uncertain notice. Preserve original history. Checkout retries return the existing order ID and direct the owner to verified status. The old success page redirects to order history. A temporary hold, a capture, a request for proof and permission to print use separate language.

**Account history.** An earlier list stopped at 50 orders. Returned all 53 fictional orders once with tied dates, blank dates and a later insert. The installed client constructed an owner-scoped page cursor with sub-millisecond precision against a simulated transport. Customer history now searches the loaded range and accepts the displayed order number. Order detail, recent orders and counts check the current owner. A failed count is unavailable. Account changes, navigation and delayed responses clear protected results. Removed sample activity and its export.

Unsupported campaign actions now return 503. A generic event without a verified handler receives no success acknowledgment. The isolated pre-fix cases attempted 21 writes. The corrected cases recorded zero writes and no payload logs. Existing dedicated provider handlers remain separate.

**Verification.** 158 focused tests and 1,373 full-suite tests passed. The three isolated checkout exercises verified approval, upload and proof rejection with injected failures. Full application TypeScript, separate test TypeScript and ESLint on 49 files passed after correcting the test typings. The offline Next.js build generated 116 of 116 pages with cached fonts and fictional settings. Supabase Realtime still emitted the Edge process.versions warnings. None of the four server markers appeared in the 235 checked browser chunks. The DOM tests used JSDOM. The Supabase transport, identity and evidence were simulated.

**Limits.** No production reader, supplier acceptance, real message, database migration, payment or production release. The chronological receipts are local requirements. Confirm actual Redstone revision, written and portal decisions, payment effects, release, lookup after timeout, tracking corrections and notice recovery separately. Separate writes still require reconciliation on uncertainty. Rehearse concurrent requests on a disposable transactional stack. The built-in browser remained unavailable. Repeat responsive checks there with actual test sessions. Review historical campaign entries, staff summaries and incident reports separately. The pilot, deployment, live approvals, submissions, payments and trials remain closed.

## Current senders through checkout

**December 29, 2026 Eastern · P0.0c / G1 / G2 / G4 · Revision 2026-12-29.3.** Local YLS working files on Windows. Fictional customers, sender cards, orders, PDFs and service responses. [Repeat the checks](../tests/orders/README.md#check-current-senders).

**Observed failures.** A sender change could pass an open wizard, design preview or approval check. A deleted card could become selected again when it reappeared. Rechecking the sender could unmount Review, forget a previously issued preview ID or lose the original payment warning. A failed sender check exposed another authorization button while the first request was unresolved. An unchanged recheck could discard a valid challenge return. Older drafts with nested fields only could fail on every preview retry. The original default-card flow could clear a default before successfully storing another card.

**Sender and draft.** Verify the authenticated owner, active card and printable fields at each server decision. The order wizard rechecks on resume, focus and return to the visible tab. A changed sender requires a deliberate choice and a new price and review. Keep the artwork. A transient lookup failure can be rechecked. A label or default change alone does not change the return address. Recover an interrupted creation only with the original ID and exact active owner record. Choose defaults separately from checkout. Compare legacy wizard fields without letting inconsistent duplicates override one another. Keep the hash of the actual saved draft.

**Proof.** Bind an order-linked designer preview to the owner, current draft, sender and PDF. Verify the four fictional return-address lines by position on the back of the landscape 4 x 6. A first text-only assertion failed because draw order differed from layout. Reject replaced files, changed senders, expired and repeated previews. Preserve the 30-minute limit and require all pages before approval. Recheck the stored sample and order after recording approval. Interruptions can leave a server receipt, so payment independently rechecks the current draft, approval, PDF, quantity and price. Account switching aborts pending work. Keep official proofs and existing order references intact.

**Payment and mailing.** Keep the initial card hold separate from final proof approval, capture and release. Disable open card and confirmation controls during a sender check. A completed check of the unchanged sender can continue the original action. Hold on pending, changed or failed verification during authorization. Keep the original attempt on the order through a remount. Check submission reads the original draft. It cannot repeat a POST. On an inconclusive reply, preserve the hold and verify the actual order and payment before any new attempt. Changed sender data stops approval, capture and printer handoff. Show a review state to the owner and staff and retain a voluntary cancellation only when eligible.

**Verification.** Passed 123 focused cases and all 1,360 Mocha cases, including 17 simulated payment screen paths. The three separate checkout fixtures passed for approval, upload and proof rejection with deliberate failures. The first focused type pass after the payment guard caught uninitialized React refs. Both application and test type checks passed after correction, as did ESLint across 53 scoped files and the scoped whitespace check. The offline Next.js build produced 115 static pages with cached Inter subsets. Existing Supabase Realtime Edge Runtime warnings about `process.versions` remain. None of four server-only markers appeared in the 234 browser files checked. The isolated gallery, estimate, recovery and sender bundle compiled. Playwright returned `ERR_BLOCKED_BY_CLIENT` on the loopback URL. The first restricted shell read could not connect either. A local check on the same PC verified 200 responses for HTML, script and styles with `Cache-Control: private, no-store` and `connect-src 'none'` headers. The disposable server stopped.

**Still open.** The Codex browser was unavailable after the desktop restarted. Run the sender, list and catalog checks at phone and desktop widths, then repeat authentication, signed-in navigation and storage integration on a verified disposable stack. The isolated DOM and compiled fixture do not establish browser rendering, provider behavior, deployed access or physical output. Verify team access, concurrent default edits in the separate card manager, long and optional sender fields on personalized layouts, the actual card challenge and receipt recovery independently. A new card attempt ID is kept only in the open form. After a full reload check existing cards first. The pilot, live payments, production approval, release and trials remain closed.

## Current design and price checks

**December 29, 2026 Eastern · P0.0b / G3 / G4 · Revision 2026-12-29.2.** Local YLS working files on Windows. Fictional designs and accounts only. [Repeat the checks](../tests/orders/README.md#check-product-and-price-recovery).

**What failed.** A 600-pixel landscape 4 x 6 could become a 900-pixel 6 x 9 on a template change. A damaged or inherited format could fall back to a letter. An incomplete resume could skip product choices. After a 409 response the wizard could still reach Review. A lost save confirmation could direct the user to save a second copy. The public gallery described examples as available designs and displayed unsupported counts.

**What changed.** The gallery identifies 14 writing ideas with matching descriptions, filters and temporary marks. The gallery and campaign start point people to saved work while the approved catalog is empty. The editor preserves both sides, dimensions and orientation. Only an absent legacy format can use a compatible default. Invalid or conflicting selections stop before save or render. The editor distinguishes an explicit copy from a retry. Saves and draft links compare the owner, artwork revision and draft revision. If confirmation is lost, check the same record before retrying. Retain local changes on conflict and ask the owner which version to keep.

**Artwork and price checks.** Six fictional two-page PDFs covered letter and postcard output. A landscape 4 x 6 has 4.25 x 6.25 artwork and crop marks on a 5 x 7 sheet. Both larger landscape guide sizes, 6 x 9 and 6 x 11, also use a ¼-inch copy margin, ⅛-inch bleed and a lower-right 4-inch-wide by 2-inch-high reserved area on the back. Tested edge contact and one pixel of overlap. Keep measured 4 x 6 postage geometry and font checks specific to that pilot. The guides do not establish other size, stock, address or envelope qualifications.

A current estimate is required for either navigation path to Review. Delayed replies, interrupted requests, changed inputs, invalid totals and A to B to A retries cannot restore a stale price. Recovered drafts must contain the saved artwork, selected sender, mailing choices and validation. A fresh server quote and proof are still required. The checkout simulations exercised the captured-payment path and interrupted proof upload and rejection. Nothing left the local test.

**Evidence.** All 166 focused cases passed. Application and focused test types passed. Lint found no errors across 68 source and test files. Three sender-selector warnings remain for G2. The route fixture used the actual save and preview handlers with a simulated database transport. Standalone PostgreSQL 17 checked saved artwork, owner matching, conflict handling and restart recovery on a disposable cluster. All 1,351 Mocha cases passed. The offline build generated 115 pages with cached Inter fonts and the existing Supabase Edge warnings. Scanning 234 JavaScript files from that build found none of four specific server-only markers. The separate gallery, header, recovery and estimate example compiled as a local bundle. React component checks include keyboard input and failure recovery.

**Limits and recovery.** The built-in browser was unavailable for the final viewport checks. Keep the phone and desktop exercise open. The local database check did not establish current REST, Auth or row-level policy behavior. Verify those on a disposable stack. Keep shared editing, independent backup recovery, physical output, supplier acceptance, publication, live prices, payments and dispatch closed. On a mismatch reload the exact saved record, resolve the affected field, obtain a new quote and review the replacement proof. The next local check covers changes to a saved sender.

## Saved recipients and list recovery

**December 29, 2026 Eastern · P0.0c / P0.0a / B7 / G1 / G2 · Revision 2026-12-29.1.** Verified on local Windows, Node 24 and disposable database services with fictional accounts. [Repeat the checks](../tests/orders/README.md#check-saved-recipients-and-history). Keep the pilot and provider connections closed.

- A two-row example reported a duplicate removal while keeping both rows. A version contained metadata without the affected recipients. Another call reported success after updating zero rows. Deletion could remove the history needed to preserve exclusions. Paused destructive, duplicate, bulk and restore paths in the manager, older helpers, dialogs and requests. Existing versions show only their number, date and recorded count when the owner can read a complete sequence. A missing or inconsistent reply never promises a backup.
- Limited confirmed list changes to the current selection and revision. Corrected duplicate requests on blur, an edit after parent withdrawal and the misleading impression that order creation used only the visible page. Check the list before an edit and again in the receipt. Block a new order on an unclear save until the owner rechecks the list. Keep Do Not Contact and Returned Mail protected.
- Held unsupported queued work, including old jobs. Previously, a partially processed job could still appear cancellable. Require an untouched pending job for cancellation, including no result, error or progress. In disposable Auth and PostgreSQL, two cancellations and a retry released the reservation once. A new login confirmed the saved name, recipient IDs and exclusions. Two partial jobs remained intact on a fresh read. Repeated separate order upload and server checkout checks and verified disposal.
- An alternate list search invented 10,000 or 350 results and could report a failed lookup as zero. The local criteria check can now say whether the request is well formed. The interface, older callers and direct routes offer no count, cost, save or purchase. Six focused tests verified refusal before supplier access. The 119 related checks included the independent order upload and validation paths.
- The built-in browser showed two pages for the 21-row fictional list and an extra record in the all-records view. Checked the full unit and affected list before an exclusion. Cancel made no request. Confirmation and rename each sent one simulated request. Signing out from another tab closed pending history in both tabs. Late rows, account changes, Back and Forward showed no former account details. These browser checks used simulated authentication. The isolated database exercise used separate logins.
- The first browser check exposed clipped column labels. The shorter labels fit the list table at widths of 320, 360, 768, 1,024 and 1,280 pixels. The full accessible status remains available. The built-in browser verified the first two paused dialogs, Escape and the return control before the session restarted. The reconnected desktop client had no built-in browser and Chrome blocked the loopback URL. All seven dialog flows, both ways to dismiss them, the existing tag callback and the exact order link passed with simulated events and zero unexpected actions or requests. Repeat the final record table and remaining browser checks on reconnection.
- The first application type check caught nullable inputs in old dialogs. Corrected them and removed a new unused name. The 140 initial focused checks, the 38 queue checks after the partial-result correction, the separate TypeScript checks, changed-file lint with no errors, all 1,333 initial tests and the offline build of 115 pages passed. The final build also passed. A later run passed 1,334 tests and hit the original 12-second limit for the order-history controls. All six shipment checks passed alone. Added keyboard and selection checks and repeated the nine list tests, focused types and lint. All 1,335 tests passed on a separate repeat with the original limits.

**Limits and next task.** Keep both permission changes rolled back. The parent read and update use separate requests. They cannot prevent every concurrent withdrawal. The isolated baseline hid even the seeded owner's historical version. Real restoration still needs verified recipient snapshots, access rules and recovery after a partial write. Continue the local product selection, saved artwork and estimate checks under P0.0b and G3. No hosted, supplier, financial or production action was taken.

## Isolated batch workers and checkpoint recovery

**December 27, 2026 UTC · Revision 2026-12-27.5 · P0.0b / B2 / G1.** Rob chose a one-computer simulation and kept the physical test open. [Repeat the drill](yls-batching.md#isolated-batch-workers-and-checkpoint-recovery) with Windows, PowerShell 7, Docker Desktop, cached Node 22 and PostgreSQL 17.6 images and fictional orders only. Two staff clients had separate temporary files and separate database sessions. Both used the host application service. A third container held the acceptance copy and checkpoint on two separate volumes. The database ran in a fourth container. All four had networking disabled.

- **Contention.** The [coordinator](../scripts/verify-batch-pair.ts) held overlapping two-order and three-order selections until both had read the same starting state. Only one complete selection succeeded. A lost confirmation returned the original receipt to the owner. A conflicting confirmation and a competing retry failed.
- **Loss and restart.** Replacing both workers removed their requests, receipts and database sessions. Stopping the checkpoint service blocked even a valid unrelated selection. Replacing that service retained the original checkpoint. A read-only lookup with the original server request recovered the same receipt.
- **Joint rollback.** Restored the four reservation tables to before the claim and removed the acceptance event from active use. The independent checkpoint held both staff sessions across another restart. Restoring the database alone failed review. Restoring the exact event still required fresh simulated staff review. Reusing the review or reserving again failed. Final counts were one reservation, one event, exactly its assigned orders and zero dispatches.
- **Review and checks.** Review found a late Docker destination check. Both PowerShell entry points now reject a connection override before setup. Both negative checks passed. The full drill passed twice, including after tightening the review assertion and using the server record for recovery. The disposable installer ran 16 SQL assertion files. All 10 checkpoint tests, lint on eight TypeScript files and full type checking passed. All 1,256 tests in the full regression suite passed. Only test code uses the changed services. No browser or application bundle changed.

**Recovery and limits.** A separate count found zero exercise containers and zero exercise volumes after cleanup. On an uncertain restore, preserve all records and require reconciliation. Never initialize over a missing checkpoint. Both volumes share one physical host and administrator. This cannot prove survival of host loss, rollback of every copy, or a network partition. Repeat on separate computers with independent storage when available. No ordinary database changes, pilot access, supplier submissions, payment, spending, trial, deployment or Git changes.

## Private list manager sessions

**December 28, 2026 Eastern · G1 / G2 / P0.0c · Revision 2026-12-28.17.** Windows, Node 24, local YLS code. [Repeat the checks](../tests/orders/README.md#check-private-list-sessions) with fictional data only.

The old manager sent one request without a selected list filter. The fictional response placed an extra recipient in the selected list. After a new login the manager reused the first account’s names and tags even after loading finished. These were isolated tests. They do not establish a disclosure in a live account.

- Share the existing checkout identity check with the manager. Verify the login before rendering, keep data and pending requests inside that visit and discard the view on a login change. Bind each table request to the current credential. Suppress caching, redirects and results from older requests. Load tags through visible lists. Leave hidden imports and unrelated private fields out of the directory.
- Distinguish the directory, a selected list and an intentional view of all records. Show 20 rows per page with a stable sort. An unavailable selection, malformed request, duplicate row, mixed result or missing count cannot silently show a different list. Edit the current saved revision only. Never offer to reactivate Do Not Contact or Returned Mail. Check the saved entry after an unconfirmed write.
- Tested actual components with simulated replies, a delayed sign-in, missed account change, an interrupted credential lookup, abandoned edits and late read and write replies. Signing out hid the page and open dialog. In the built-in browser the two-account Back and Forward check showed only the new identity. Signed-out navigation returned no contacts. Fixed a missing recipient label on phones. At 320 and 360 pixels the name and address now precede the controls. At 1280 pixels the second page started at row 21. Cancel logged no recipient and made no change. No unexpected requests or browser console errors.
- Independently used disposable Auth, PostgreSQL and PostgREST with relevant original policies. Two unrelated logins saw only their own lists and linked labels. The owner saw 21 unique rows on two pages and one on another list. A hidden upload stayed hidden. Verified anonymous denial, stale and mismatched revisions, a name edit, a rename, both exclusions and fresh login. Rechecked order-upload replay and anonymous denial on checkout reviews. Verified disposal.

The first type check found full-row assumptions in narrowed queries. Explicit projected types and runtime validation fixed them. Lint caught a reserved variable name in the test. Renamed it and reran the check. The simulated focus event emits a Node timer warning in SWR. The browser did not reproduce it. Passed 136 focused tests and all 1,316 Mocha tests. Application types and five test files passed. Lint found 13 warnings for unused names and older untyped values across 39 scripts, with no errors. The offline application build used cached fonts and generated all 115 pages.

**Limits and next task.** The browser and database checks are separate. The access changes for teams and exclusions remain unapplied. Do not infer protection for every direct database caller. The directory holds on an incomplete response. Test deletion, duplicate removal, version restore and bulk operations separately. In separate follow-up probes an untouched two-row sample produced a reported removal, and the backup contained no recipient rows. Another simulated service reported two removals and two changes with zero rows affected. The baseline hid a seeded private version from both the owner and an anonymous client. The pilot remains closed.

## Standalone CSV and list controls

**December 28, 2026 Eastern · P0.0c / P0.0a / G1 / G2 · Revision 2026-12-28.16.** Windows, Node 24, local YLS working files, an in-memory database substitute and the built-in browser. [Repeat the checks](../tests/orders/README.md#check-standalone-list-controls) with fictional lists.

The two spreadsheet routes were paused. A separate CSV handler still returned success after a simulated failure on row 101. It marked all 101 attempted rows valid without a check. It attempted to set the parent count to zero after a failed count. In isolation the old list builder created an empty parent and offered an invented estimate. A dormant Edit List dialog created five sample contacts and announced a save without any write.

- Applied the existing authenticated restriction to CSV and the older bulk utilities. Replayed the same 101 rows. The signed-in request returned 503 before reading the payload. The signed-out case returned 401. There were zero inserts, list count updates or verification claims. The older sourcing helpers returned failure before reaching any supplier or creating a list. Kept the order upload path separate.
- Replaced four dormant save or import dialogs with an accessible notice. Removed unsupported table operations that announced edits without saving. Kept saved list tags visible and removed fabricated tags. The record tag selector passes a known identifier to the caller. Its database write is unverified. The list action labels identify the target. The list name also opens the correct order source by keyboard.
- Fixed a looping list fixture, a missing browser global in the DOM test and the isolated link compiler settings. The initial phone check showed actions while the name was offscreen. The first fix still clipped the name on tablets. Verified the rebuilt layout at 320, 360, 768, 1,024 and 1,280 pixels. All four dialogs at phone and desktop widths focused **Go back** and provided no fields or save controls. No unexpected action, console error or missing asset. The table can scroll sideways.
- Passed 126 focused tests including the separate order routes. The first command named a missing validation test. The corrected run included the actual route tests. Application and separate changed TypeScript checks passed. Lint covered 28 changed scripts with 21 warnings in existing code and no errors. The local offline build and 1,314 regression tests passed.

**Limits and recovery.** The UI exercise used the actual table, header and dialogs with synthetic data. It did not prove authenticated account isolation. A separate test found shared list and tag cache entries on account change, and a selected list returned unrelated rows. Another test found unconfirmed duplicate removal and backups without recipients. Resolve these under G1 and G2. Keep standalone import and bulk changes closed. Preserve historical rows and verify counts before any retry. Neither proposed list permission change was applied. No supplier, trial, payment, customer or production action.

## Held mailing recovery for owners and staff

**December 28, 2026 Eastern · Revision 2026-12-28.15 · P0.8 / G2.** Used the local YLS working files, fictional owners and staff, simulated payment and printer responses, a disposable PostgreSQL database and the built-in browser. [Repeat the checks](../tests/orders/README.md#review-a-held-mailing-locally).

An opt-out could leave a payment action or a processing message on the order. Support could see raw printer errors and a misleading retry. Two attempts sharing a timestamp produced an arbitrary selection. A partial approval allowed the rejection route to release a simulated card hold.

- The owner detail and staff dispatch checks now compare the original selection with the owned validation result and current exclusions before handoff. An unreliable lookup, an ambiguous attempt or a recorded hold prompts review. Both views suppress unsafe retries and tracking. Retain the original private proof. Show staff the response steps without returning a raw printer package, provider reply or internal error.
- A matching unused authorization can still be released after confirmation. A partial decision stops both approval and release before payment access. The disposable rehearsal initially rejected a new import in its isolated setup. Loading the actual decision check let it exercise the partial approval, unchanged order and lost capture reply. The control recovered one simulated capture and one handoff. All test rows rolled back and the database was removed.
- Verified owner isolation, staff revocation, signed-out access and failed lookups in the actual routes with in-memory substitutes. The separate browser check used real components and fictional replies at 1,280 and 360 pixels. Checked nine states, focus, backing out of release, refresh, the healthy control, error handling and the closed pilot. No overflow, console errors or unexpected asset requests. The Windows temporary path needed a directory without an exclamation mark.
- Passed 110 focused checks, the application type check, separate type checks including tests, lint for 23 changed scripts, 1,310 regression tests and the offline build with cached fonts. No hosted database, external validation, printer or payment action.

The detail page rechecks when loaded. The summary lists use recorded holds. This does not provide instant alerts or reopen accepted jobs. A full signed-in rehearsal, actual delivery of alerts, Kim's handoff and supplier recovery evidence remain separate. Preserve the original order. Confirm payment and supplier status before any new decision. Next, check the separate CSV path and dormant list dialogs under P0.0c.

## Late recipient changes before payment and handoff

**December 28, 2026 Eastern · P0.1 / P0.3 / P0.5 / P0.7 / G2 · Revision 2026-12-28.14 · Local application and disposable PostgreSQL.** Windows, Node 24, Docker Desktop and fictional 4 x 6 orders. [Repeat the checks](../tests/orders/README.md#verify-a-late-recipient-change). No supplier or financial traffic.

- **Failure reproduced.** An opt-out during a sample read still allowed a hold. An excluded recipient still allowed official proof generation. Changes during a proof rebuild or final payment read could pass capture. The paid package check saw a change one attempt late. A separate retry accepted a sample decision at its exact expiry.
- **Customer review.** Recheck the same draft, price, PDF, original authorization and approved mailing after long operations. Check before publishing the official proof. Keep private staged files separate from a published proof. Require a sample decision before its 30-minute expiry. An earlier valid decision can support recovery after expiry, but the original four-hour payment cutoff still stops approval and proof retries.
- **Payment and release.** Compare the exact owner, original charge, quote, recipients, sender, options, count, approved revision, decision and original proof bytes. Repeat the eligibility check after rebuilding the proof and after checking the payment. Preserve customer approval, capture, confirmed capture and then printer handoff in that order. No new hold, capture, refund, regeneration for a changed list or automatic resend on an ambiguous result.
- **Checks.** Current and legacy upload cases held same-count substitutions, unit changes, opt-outs, returned mail, inaccessible lists, stale verification, altered payment references, inconsistent deadlines and changes after approval. A new exclusion after a lost capture reply stopped the paid order before handoff on repeated checks. The unchanged control recovered once. Manual, saved and reuse controls remain covered.
- **Separate SQL check.** Updated the payment exercise for the sample receipt and charge binding. The isolated database used selected order and payment migrations. The route exercise simulated pricing, proof eligibility, Stripe and printer responses. It rejected incorrect charges, owners and amounts and recovered lost authorization, insert, link and capture replies. The control had one decision, one simulated capture and one handoff. Verified rollback to zero test rows and removed the disposable database. Use the separate route exercises for actual recipient and proof comparison logic.
- **Verification.** 108 focused and 1,307 regression tests passed. Full application types, the twelve changed TypeScript files including fixtures, changed-file lint and the offline production build passed. The fixture initially left a captured amount property behind. Corrected its restoration and checked exact state after every case. The standalone test type check also caught a missing Mocha suite type, now corrected.
- **Limits and recovery.** There is no shared transaction with Stripe or the printer. A change after the last check still needs reconciliation. Hold the original, confirm payment and printer state, then require a new quote, proof and explicit decision if the mailing changed. Staff notification delivery, supplier proof holds, full deployment checks and real release remain open. Keep the pilot closed.

## Mailing field and upload recovery

**December 28, 2026 Eastern · P0.0c / P0.5 · Revision 2026-12-28.13 · Local application and isolated database.** Windows, Node 24.22.1, Docker Desktop and the built-in browser. [Repeat the exercise](../tests/orders/README.md#verify-order-list-recovery) with fictional rows only.

- **Input.** A non-Latin heading could suggest several fields. Identical headings could mask data. Missing values could bring an unselected company or unit back into the mailing. Reject duplicate or unusable headings, malformed text, inconsistent rows and Excel values without headings. Offer exact, unambiguous suggestions across all three pickers. Keep optional fields explicit. Preserve unselected source columns separately. Hold historical uploads that cannot distinguish the selection.
- **Rebuild and export.** Recover source order after exclusion gaps. Check every selected and excluded address again. A new process read a reversed result and reproduced all three approved fictional rows. Duplicate positions stopped it. Read back each complete printer file independently and compare its headers, permitted fields, counts and sequence. Validate its bytes against the recorded checksum. Keep leading zeros, units, company choices, names, commas, accents, non-Latin text and quotes. Reject damaged text, unsafe spreadsheet values and unsupported printer conversions. Do not replace unprintable characters or switch channels.
- **Retry.** Two concurrent requests originally created two lists. The open editor now keeps a random attempt for its selected file. The server reserves a single list through its existing primary key. On a collision it verifies the owner, team, original request, active status, metadata, counts and each row before returning the existing result. No update, replacement, validation, penalty or charge follows from a replay. Inconsistent or incomplete records require review. Old callers without an attempt lack this protection. Selecting another file, even with the same name, begins a separate attempt.
- **Browser evidence.** A failed write had reset the optional company mapping. The failed state now retains the customer's choice. Removed a template button that only logged selections. Corrected the mobile toolbar overflow and the local exercise's Excel reader filenames. Checked desktop and 390-pixel layouts, the three pickers, automatic choices, undo, redo, rejected input and Excel formatting. The final interrupted workflow simulated failures both before writing and after publication. An unchanged retry recovered one list. The second account saw zero lists. Signed-out and cross-account checks returned 401 and 404. A fresh owner login after reload verified all three records. There were no unexpected request or console failures.
- **Isolation.** The browser ran the real mapping step and order upload route with a test workflow adapter and two disposable Auth logins. A separate private-editor test bound list reads and writes to the original login and rejected late responses. Concurrent submissions, replay after login, the approval database and anonymous denial passed in disposable services. Cleanup was verified.
- **Checks.** 136 focused tests and all 1,306 tests in the existing suite passed. Lint passed for the changed files. The full application type check and the 13 separate test file checks passed after fixing the typed recovery query and test types. The Next.js build used seven cached Inter fonts offline. Its final browser rerun passed all eight checkpoints. The only failed responses were the two simulated 503 interruptions and the expected 401 and 404 denials. No browser warnings or errors appeared.
- **Limits.** The isolated browser exercise does not qualify hosted storage or list permissions, the full order wizard or supplier behavior. Both proposed permission changes remain rolled back. Standalone import, production release and the pilot remain closed. Do not use this result to enable paid validation or AccuZIP's free month.
- **Next.** Independent timing tests found a late exclusion could escape the last check while reading or rendering proofs or confirming payment. Hold release and address this separately under G2, P0.1, P0.3, P0.5 and P0.7.

## Staff reconciliation of restored proofs

**December 28, 2026 Eastern · P0.5 · Revision 2026-12-28.12 · Local only.** Rob approved [continuous local development and testing](../AGENTS.md#standing-authorization-for-local-yls-development). The authorization also appears in [the active checklist](../TASKS.md). It covers routine local follow-through. It leaves external, financial, production, access, deployment and Git approvals separate.

- **Original decisions.** The [recovery exercise](../tests/orders/README.md#resolve-a-restored-proof-hold) used a fictional Yellow Letter and 4 x 6 postcard batch on Windows with Node 24.22.1. The test saved full fictional receipts when the original approvals succeeded. Only an exact, single missing final decision qualified. A matching count, filename or local checkpoint alone never qualified.
- **Staff checks.** Two distinct authorized reviewers needed fresh observations of the same original receipt. The [local review](../lib/fulfillment/combined-review.ts) checked customer, tenant, order, job, product, list and approval revisions, proof bytes, key, latest decision and production hold. Missing or ambiguous receipts, altered scope, revoked staff, repeat logins and reused evidence failed. The five-minute review window is a simulation setting only.
- **Interruption and recovery.** Confirmation stopped after a durable claim. A restart blocked reuse of that request. Fresh evidence and a new two-person review resolved the hold. Two interleaved confirmations yielded one recognition per product. A fresh process restored the same earlier backup again. Each original approval remained terminal. Neither a new approval nor a release was possible.
- **Integrity and privacy.** The [read-only history](../lib/fulfillment/combined-review-log.ts) omits account identifiers, receipt details, reusable tokens, recipients and documents from the staff view. Detaching the last entry or its corresponding claim, or damaging an entry, held recovery. Staff review never rewrote the original application history or its separate decision record.
- **Checks.** All 74 focused cases and 1,290 full-suite tests passed. A separate repeat-restore run passed across five processes. Lint passed for all ten affected code and test files. Full application and focused test type checks passed. The receipt fixture initially allowed an undefined product format. An explicit product check fixed that type failure. The first full run passed 1,289 tests and timed out on the designer preview. It passed alone in 10.75 seconds. An instrumented run spent about 1.35 of 1.9 seconds importing the test renderer and modal. The test now initializes its DOM and imports in a setup hook with the existing time limit. All original interaction assertions remain intact and passed separately in 566 ms. Application routes and browser behavior were unchanged.

**Limits and recovery.** The drill used simulated staff sessions and lookups. The records share one physical computer. Restoring all stores together, an actual host failure, staff authentication and Redstone's current-revision receipt remain unverified. Preserve all stores on disagreement. Do not infer a supplier decision or repeat an uncertain approval. No portal authorization, payment action, printer release or deployment. The pilot and AccuZIP trial remain closed.

**Next.** Protect uploaded mailing fields through save, reload and printer-file checks under P0.0c and P0.5. A fictional probe reproduced ambiguous column names, malformed encoding, an unlabeled Excel cell and unselected fields returning on reload.

## Proof approval rollback detection

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.11 · Local only.** Rob requested a pre-approval backup restore. The [fictional test](../tests/orders/README.md#restore-a-pre-approval-backup) ran under Node 24.22.1 on Windows. It used no live backup, database, customer, printer or financial system.

- **Risk.** An intact copy of the earlier application events and their local seals is internally consistent. On its own, that copy cannot prove that a decision was already used. The [history check](../lib/fulfillment/combined-history.ts) now maintains a separate directory for each persisted rehearsal. It binds one checkpoint per event to the job, original approved set, sequence and current history. It claims the independent slot before writing the corresponding local event and checks both again before returning success.
- **Restore evidence.** The [restore fixture](../tests/fulfillment/combined-rollback.ts) compared the same nine-page Yellow Letter and six-page postcard PDFs in two review sessions. Each job got one simulated approval. The fixture restored the earlier open session and then the intact backup from immediately before approval. It checked every restored event and seal against the saved bytes. The local copies showed zero consumed approvals while each independent record still showed one.
- **Duplicate prevention.** Both older sessions tried their original comparison tickets. Two additional processes each attempted to reopen both jobs. All six attempts reported a rollback and required staff review. A new comparison could not start, and the [approval check](../lib/fulfillment/combined-proof.ts) issued no duplicate. The independent records and restored application files stayed unchanged during the holds.
- **Controls.** The ordinary restart rehearsal still accepted one freshly reviewed decision per job. Missing, damaged, stale, wrong-sequence and wrong-job checkpoints held. Review identified that missing local history could return a generic hold. Local history failures now explicitly require staff review. The harness verified that all disposable directories were removed.
- **Checks.** All 73 focused tests and all 1,289 tests in the full suite passed. Lint passed for all five changed code and test files. Full application type checking and separate TypeScript checks for the three test files passed. The changes affect the local simulation only. No application route or browser interface changed.

**Recovery and limits.** Preserve both stores on a discrepancy. Do not restart an uncertain job as new or infer permission to submit a decision. The checkpoint was outside the restored directory on the same computer. This does not prove safety if both copies are restored together, a host fails or Redstone's actual approval status is uncertain. The pilot stayed closed. No spending, trial activation, deployment or supplier actions.

**Follow-up.** See [staff reconciliation of restored proofs](#staff-reconciliation-of-restored-proofs) for local recovery under a second reviewer.

## Combined proof restart recovery

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.10 · Local only.** Rob requested a restart between comparison and approval. The [rehearsal](../tests/orders/README.md#restart-a-combined-proof-review) uses the actual offline proof code in separate Node processes on Windows with Node 24.22.1. No web server, database or Redstone connection was needed.

- **Decision history.** The earlier in-memory simulation could forget registrations and used keys after exit. The [local history](../lib/fulfillment/combined-history.ts) now records each new session, revision, rejection and consumption for the restart exercise. A checksum ties the sequence to the original approved scope. Persist only digests and decision state. Never restore a trusted comparison ticket. An exclusive write records consumption before [simulated success](../lib/fulfillment/combined-proof.ts).
- **Five restarts.** The [test harness](../tests/fulfillment/combined-restart.test.ts) ran six distinct processes. It preserved the exact fictional source, ordered manifest and combined PDF between processes for three Yellow Letters and three 4 x 6 postcards. Each [application run](../tests/fulfillment/combined-restart.worker.ts) enforced the closed pilot, inactive paid validation and trial, empty production catalog and unavailable live proof preparation.
- **Replay attempts.** A previous ticket failed before and after a new comparison. Registering revision 2 before receiving its PDF blocked revision 1 after restart even though both used the same PDF. An incomplete manifest rejected revision 2. A later process could not reopen it. The review also blocked changed keys or PDF checksums under revision 3, the displaced review session and a different tenant.
- **Positive control.** Both jobs rechecked revision 3 from the beginning after restart, covering all nine letter pages and six postcard pages. Each allowed one simulated decision. The last process blocked replay, re-registration, another comparison for a consumed revision and reuse of its key on a higher revision. Each history contained exactly one consumption and no raw ticket, key, mailing file, customer name or PDF.
- **Recovery.** Missing, altered and incomplete evidence held. Both disposable roots were removed and confirmed absent. A resumed job needs the original history, an independent current registration and a new full comparison. Require staff review if evidence is uncertain.
- **Checks.** All 72 focused tests and all 1,288 tests in the full suite passed. Lint passed for all four changed code and test files. The full application type check and separate TypeScript checks for both new test files passed. The exercise runs only in local proof modules and test workers. It did not change browser or application routes.

**Follow-up.** [Proof approval rollback detection](#proof-approval-rollback-detection) covers an intact earlier application history and its seals with a separate checkpoint. Keep supplier actions, production approvals and payment separate. No pilot access, spending, deployment, trial activation or external submissions.

## Combined printer proof comparison

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.9 · Local only.** Rob requested a fictional Redstone batch proof with full verification after correction. [Repeat the exercise](../tests/orders/README.md#compare-a-combined-proof) on Node 22.13 or later. The Windows test used Node 24.22.1.

- **Files.** Three Yellow Letters produced a nine-page PDF with each front, back and simulated envelope face grouped by recipient. Three 4 x 6 postcards produced a separate six-page PDF. [Ordered page checks](../lib/fulfillment/combined-pages.ts) compare the identity on each page and its content with the independently verified individual proofs. A separate fictional manifest must match the ordered mailing file, mailing revision, page references, sides and registered PDF checksum. The local exercise also checks the complete deterministic PDF bytes. The file name stays the same across revisions.
- **Blocking behavior.** The [fictional exercise](../tests/fulfillment/combined-proof.test.ts) held 16 incorrect letter deliveries and 15 incorrect postcard deliveries. It caught missing and additional pages, same-count duplicates including visually identical pages, reversed sides, shifted pieces, crossed envelope faces, missing page references, a reordered manifest, and changes to the mailing file or PDF. Replacing an attachment under a rejected revision did not restore eligibility.
- **Correction.** Restoring a missing last page while masking an earlier address failed again. The [review](../lib/fulfillment/combined-proof.ts) invalidated prior comparisons on registration, required a fresh key and held late results, changed recipient data and stale decisions. Each corrected revision passed only after comparing all nine or six pages. Each allowed one simulated decision. Attempts to reuse it failed. All results kept release disabled.
- **Rendered evidence.** The [independent PDF.js check](../tests/fulfillment/combined-pages.mjs) compared dimensions, text positions, image counts and all rendered pixels of the 15 pages against their individual originals. Masking the last address in each batch triggered a visual failure even though text extraction still matched. The static proof decoder retains its two-page limit.
- **Verification.** Initial type checks found two callbacks with uncertain review state and a PDF buffer type mismatch. The correction preserves the verified state in each callback and copies the PDF into an owned buffer. Full application types, the additional test type check, lint for all four code and test files and 71 focused tests passed. The first full suite had 1,286 passes and one 15-second designer preview timeout. That unchanged test passed alone in 2.1 seconds. A separate full rerun passed all 1,287 tests with the same timeout. The timeout cause is unconfirmed. No application entry point imports the new offline modules. No new browser or application build check was needed for this simulation.

**Limits and recovery.** Nonprinting references and page sequence are fictional conventions. Redstone's real merged files, mapping, physical envelope matching and approval effects remain unverified. Keep the whole batch held on any discrepancy. A revision change requires a new full comparison. No app route, customer approval, database, supplier call, payment, pilot access, deployment or trial was involved.

**Follow-up.** [Combined proof restart recovery](#combined-proof-restart-recovery) tested superseded and consumed decisions in separate processes.

## Personalized recipient verification

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.8 · Local only.** Rob requested a one-to-one check for each personalized piece using fictional lists. The customer preview still shows one recipient. It cannot establish correctness for a mailing.

- **Recipient selection.** [Shared checks](../lib/orders/recipient-check.ts) compare the original and completed validation rows, including identities on excluded rows, with the deliverable selection. They enforce complete names or a company, unique IDs and normalized destinations, unit and ZIP consistency and the exact frozen rows. Checkout and production rechecks retain owner, list, exclusion and age checks. One [dispatch package](../lib/fulfillment/dispatch-package.ts) with a flat sample cannot represent variable multi-piece artwork. Both printer paths stay blocked for that case.
- **Fictional comparison.** The [offline verifier](../lib/fulfillment/personalized-mailing.ts) binds the tenant, customer, order, validation job, approved price revision, mailing file, product, artwork and recipients. It derives an opaque reference per row. It pins full files from independently substituted [literal content](../lib/fulfillment/personalized-artwork.ts) and approved address fields before inspecting the designer output and simulated mailing file merge. Both paths share the local PDF renderer. Delivery order may change. Row identity, order within the mailing file and every page must agree. A retry returns the same result. No result grants release.
- **Failure and correction.** A test initially accepted an unrelated replacement street when the validation result, frozen recipients and mailing file agreed. The check now holds a material destination change even when repeated downstream. Normalized abbreviations and adding a ZIP extension remain allowed. Changes to an existing extension, ambiguous units and duplicate destinations require review, including legitimate corrections the comparison cannot distinguish safely.
- **Observed output.** [Two fictional lists](../tests/fulfillment/personalized-fixture.ts) had four source rows each. Each omitted one undeliverable row. All three Yellow Letters and all three 4 x 6 postcards matched exactly once. Different units sharing a ZIP+4 and identical names at different destinations stayed distinct. [116 negative cases](../tests/fulfillment/personalized-mailing.test.ts) held, including missing, duplicate, substituted, mismatched and stale evidence. [Separate page checks](../tests/fulfillment/personalized-pages.mjs) decoded 15 pages including three simulated envelope faces. They verified personalized text and visible ink and compared address pixels. Wrong addresses and white covers over still-extractable address text failed.
- **Regression.** On Windows with Node 24.22.1, 63 focused checks and all 1,286 tests passed. Lint passed on all 11 changed code and test files. Full type checking and the final local application build passed. No browser flow changed. The rendered output check used PDF.js.

**Scope and recovery.** [Repeat locally](../tests/orders/README.md#verify-all-personalized-pieces). The text-only exercise uses simulated addresses, exact local PDF bytes and a separate envelope surface. It cannot certify a printer's combined file, stable merge references, matching barcodes or physical insertion. Hold the entire set on any discrepancy. Correct the source, renew approval for changes and recheck every piece. Keep production closed. No real recipients, supplier calls, charges, trial, deployment or pilot access.

**Follow-up.** The [combined printer proof comparison](#combined-printer-proof-comparison) covers the separate manifest, page sequence and correction checks.

## Server checkout approval

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.7 · Local only.** Rob approved preparing [one server-only table](../supabase/migrations/20261228180819_checkout_reviews.sql) and testing the migration in disposable databases only. The regular local and hosted schemas remain unchanged. The pilot remains closed. No real customer data, external validation, AccuZIP trial, financial operation, printer work or deployment.

- **What changed.** A customer can save a draft. Those writes cannot issue a checkout receipt. The [server](../lib/orders/checkout-review.ts) binds one current sample per draft to the signed-in owner, active saved revision, content digest, actual PDF digest and page count, quote revision and cents. The quote uses saved artwork, validation results, sender and active prices. A new sample replaces the old decision. Both the issue time and private storage creation time limit use to 30 minutes. Neither reading nor confirming renews the deadline.
- **Confirmation.** The wizard waits for pending saves and checks every displayed page. It computes the digest from the downloaded bytes before PDF.js transfers them. [Confirmation](../app/api/orders/proof/approve/route.ts) requires that digest, the complete ordered page set, both explicit choices and the matching price. The server reads the private copy, recalculates the quote, checks the current draft and records one receipt conditionally. An identical retry recovers the same approval. Customers cannot write the review table. Expired, incomplete, superseded, cross-account or missing evidence blocks progress.
- **Use.** The [checkout check](../lib/orders/trusted-checkout.ts) revalidates the receipt for payment setup, authorization and a new submission. It runs again after delays before creating a payment, confirming a card or inserting an order. An existing authorization remains recoverable. Completed orders can recover by their original owner, draft, order and payment evidence after sample expiry. The order records server-derived review details without the reusable receipt ID. A sample cannot approve the official proof, capture funds or release a job.
- **Failure and correction.** A test clicked Next while the PDF was still being checked. It now waits for a visible first page. Saving advances the bound revision even with identical text. The wizard clears a prior review on save. Advancing to payment or updating transient payment state no longer resaves that revision. Reopening the viewer during confirmation ignores a delayed receipt. Malformed or interrupted responses keep Continue disabled.
- **Database checks.** On Windows, Docker Desktop and PostgreSQL 17.6, the [full installation check](../tests/orders/phase0-install.ps1) passed 46 migrations and 17 assertions, including [review permissions and transitions](../supabase/tests/checkout_reviews.sql). The changes rolled back. In separate concurrent sessions, only one approval write won. An approval expiring during a draft lock failed.
- **Checkout checks.** 39 focused tests passed, including six [fictional postcard checkout scenarios](../tests/orders/checkout-review.fixture.ts). They cover identical prices on different samples, changed content with an unchanged timestamp, a one-cent mismatch, stale or missing receipts, missing or replaced bytes, incomplete pages, exact expiration, a lost response and draft changes during payment or submission. The payment and printer responses were simulated.
- **Connected local check.** Run `node tests/orders/temporary-preview-access.mjs --local --review-db` with the verified local YLS stack. The [test](../tests/orders/temporary-preview-access.mjs) exercises the real authentication, generation, owner-only PDF reads, approval and prepayment check. Fictional design, printer eligibility, pricing and list records stay in the test. Anonymous database access was denied. Only [disposable PostgreSQL and PostgREST](../tests/orders/disposable-review-db.mjs) handle the draft and review writes. Two ordinary accounts could approve their respective PDFs and recover identical receipts. Guests and the other customer were denied. A one-cent price change and a later save at the original price both failed the server check. The old receipt could not be recovered after that save. All eight copied-link checks passed. The temporary accounts, four PDFs and disposable database were removed.
- **Built interface.** The [local fixture](../tests/orders/preview-browser-session.mjs) ran with `--local --retry` on port 3010. It used normal local login, real PDF.js and private PDF reads, with simulated draft, generation, quote and confirmation responses. At 1280 pixels, Continue stayed disabled on page one, with only one choice selected and while confirmation was pending. A successful save cleared the old approval. A fresh review succeeded. Sign-out closed the draft and it stayed closed after switching customers. At 390 pixels the second customer received a truncated response. Retry showed revision 2 on both sides. Simulated expiry at the final confirmation cleared the boxes and blocked progress. Only a newly opened sample and both confirmations enabled Continue. No warning or error appeared in the checkout console. The test stopped before payment, reset the viewport, signed out, removed both accounts and seven PDFs and verified the listener stopped.
- **Final checks.** The full TypeScript check, local Next.js build and changed-file lint passed. Lint reported the existing `designJson: any` warning in `types/orders.ts`. The first full run passed 1,273 tests with one 15-second designer preview timeout. That check passed in 4.3 seconds in a focused repeat with the checkout session tests. An added review navigation check also hit a separate local runner time limit before passing directly. It verified that a return from mailing options saves the revision before requesting a new sample. A separate `npm test` run with the original project limits passed all 1,275 tests.
- **Limits and recovery.** The browser can report rendering and explicit confirmations, but cannot prove a person read the pages. This is a first-recipient sample. Verification of every personalized piece remains open. Provider delays and external effects were simulated. No transaction spans the database, file store and payment processor. Keep checkout closed on any mismatch or unavailable evidence. Review any existing payment attempt before retrying. Reopen the saved draft for a fresh preview. Discard the disposable databases. Applying this migration elsewhere requires separate approval.

## Checkout preview retry and review

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.6 · Local only.** Rob requested expiry and interruption tests and authorized a local checkout correction if the tests failed. The [browser fixture](../tests/orders/preview-browser-session.mjs) runs with `--local --retry` on port 3010. Two disposable customers use normal login, the built wizard, PDF.js and the private local bucket. Successful reads use the actual PDF handler. The fixture simulates draft persistence, same-price quotes, generation and failures. The test stops before payment. No production proof or supplier approval is involved.

- **Before correction.** Both boxes and Continue to Payment could be enabled without opening the PDF. Simulated expiry left both confirmations and Continue enabled. Close and View requested the same expired link twice. A full reload fetched revision 2 and cleared the confirmations. After a dropped read, Bravo's suggested retry rendered revision 1 even though revision 2 was saved. A wrong customer could not load the draft even on retry. A connection drop after generation resulted in two preview POSTs. Six fictional files and both accounts were removed.
- **Local change.** [Checkout preview](../components/orders/checkout-preview.ts) clears stale checks and pricing on failure and reloads the current owner's saved draft before regenerating. The viewer records each distinct page after rendering. It checks the saved revision before displaying the PDF, after the last page and again on final confirmation. A failed save, missing or submitted draft, stale revision, reused preview ID or expired sample blocks the wizard. The 30-minute storage rule and cleanup policy stay in effect. Approval and price are transient and do not trigger saves. Existing payment, submission, printer and final order approval rules are unchanged.
- **First retest.** Expiry cleared both boxes, the download, the canvas and Continue. New IDs and the rendered Alpha revision 2 and 3 labels matched the changed drafts. A saved revision 4 between review and confirmation invalidated the approval. Signing out closed the draft. Bravo could neither open nor retry Alpha's draft. A truncated result left Bravo blocked until a fresh review of Bravo revision 2. Both pages and confirmations were required at a 390-pixel width. The test removed both accounts and eight fictional PDFs.
- **Additional failures and corrections.** The browser retried an interrupted GET without reporting a failure. The first correction rejected the changed draft on the last page but could show the old first page. The viewer now verifies the saved revision after the download and before rendering. A pending manual save could leave Continue enabled. A rejected save also triggered an extra read. The new regression checks failed on those behaviors and passed after correction. Saving from review clears confirmation immediately. A failed save clears the file and blocks reloading over unsaved changes. A conflicting version requires reopening the latest saved draft.
- **Repeat.** Use the fixture's paired browser and fictional accounts. In the terminal, use `expire ALPHA` or `read-error ALPHA` before View, then `revise ALPHA` to change the saved artwork and sender without changing the test quote. Use `partial BRAVO` before a generation to truncate the JSON response. Use `short BRAVO` for a simulated near-expiry UI clock. Check both sides, the sender revision, both boxes and Continue. Never continue to payment. Sign out and enter `stop` to verify disposal.

**Final browser run.** At 1280 pixels, a dropped generation response caused a second temporary file. A dropped read then returned the old bytes on a browser retry. The draft check blocked the file before display. An unavailable draft produced no generation request. Restoring revision 2 produced a new ID and matching printed label. With 30 seconds left on the simulated timer, both confirmations succeeded. Expiry removed the open viewer, link and confirmations and blocked Continue. The replacement required both pages and both confirmations again. A Save draft conflict cleared access. Reloading showed revision 3 with both boxes disabled. Repeating the account switch blocked the other customer's draft. At 390 pixels, retry after a truncated response displayed Bravo's revised artwork with no horizontal overflow. No checkout console warnings or errors were recorded. Signed out and verified disposal of both accounts and all nine PDFs, including the extra copy.

**Final checks.** All 29 focused tests passed, including the [three-page review and interrupted checkout cases](../tests/orders/preview-session.test.ts) and [expiry boundary](../tests/orders/wizard-state.test.ts). Full TypeScript checking and the local build passed. Lint passed on all 12 changed source and test files with one pre-existing explicit `any` warning in `types/orders.ts`. An intermediate regression run caught the extra PDF read during a rejected save. After the fix, the full `npm test` rerun passed all 1,274 tests. The local test listener stopped.

**Limits and recovery.** Reopen the latest saved draft after a conflict. Compare any unsaved work first. Do not reuse an old link or confirmation. The test uses a first-recipient sample. Displaying pages does not prove human comprehension or validate every personalized piece. Browser-level retries can leave extra temporary files subject to the same cleanup rules. No order, payment, supplier action, trial, deployment or pilot change. The server checks the owner and quote but does not independently require evidence of this exact review. Keep the pilot closed and test a server check tied to the customer, saved revision, PDF, quote and expiration before payment.

## Open preview session privacy

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.4.** Tested the built local application on port 3010 with the built-in browser and the private local YLS service on 42440. The [browser fixture](../tests/orders/preview-browser-session.mjs) served two in-memory drafts, simulated recipient, preview generation and pricing responses, and four labeled fictional two-page PDFs. The regular login, logout, designer, checkout review, PDF viewer and owner-checked GET handlers ran locally. No real data, checkout submission, payment, trial, supplier traffic, hosted change or deployment.

- **Open views failed.** After regular logout in another tab, the first customer's artwork and Download PDF control remained in the designer. The checkout summary still displayed the sender and proof controls. The PDF opened through View remained readable in the browser's PDF viewer. The same information remained after switching to the other account. Confirmed both directions. The new login appeared in the checkout header with the previous customer's sender below it. The second user could flip the old designer proof to its back without a new request.
- **Browser history passed in the observed runs.** Kept the original tabs open and separately moved copies of the preview pages into history. Tested Back and Forward from neutral pages when signed out and after switching accounts. Signed-out designer visits returned to login. Unauthorized draft visits showed an unavailable design or draft. The PDF requests were denied. No previous artwork returned through those navigation paths. These observations do not cover every browser or cache mode.
- **New reads passed.** The two owners saw the correct fictional labels. The four new PDF requests after logout returned 401. All four reads as the opposite customer returned 404. The new link checks cannot erase bytes already rendered. No warnings or errors were reported in the sampled designer and review consoles. The test script passed lint. Verified logout, removal of two disposable accounts, profiles and four PDFs, private bucket status and shutdown of the test server.
- **Repeat.** Run `node tests/orders/preview-browser-session.mjs --local` with a current build and port 3010 free. Use the displayed start page in a signed-out browser. Supply two distinct temporary passwords, then enter `seed` with the displayed pairing code in the terminal. Use Continue and regular YLS login. Open the designer Preview and checkout View for the same account. Keep them open through logout and the other login. Use the fixture's neutral page before and after separate visits for browser Back and Forward. Reverse the accounts. Sign out and enter `stop` to verify cleanup.

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.5 · Local correction.** The [draft session](../components/orders/private-draft-session.tsx) binds the editor and checkout to the first verified customer. Sign-out, an account change, failed verification and leaving for history remove the draft, dialog and proof. A returning tab conceals the page, including the designer dialog, during verification. A same-owner refresh preserves the mounted work. Pending requests are canceled. A delayed save cannot use another customer's session. Checkout View renders the pages within YLS. Download still requires a fresh owner check.

- **Recovery.** Reload to reopen authorized saved work. Designer recovery keys now include the owner and draft. Earlier browser-only copies have no trustworthy owner, so they remain untouched and do not automatically load. Edits still waiting for autosave can be lost on sign-out. Already downloaded files and PDFs opened in separate external viewers are outside the app's control.
- **Review.** The initial tests covered logout, direct account changes, simulated history restoration, queued saves, a delayed PDF and a stale login check. Review identified a gap during a missed sign-out event. Added a delayed identity check on return and a 401 response. The [session test](../tests/orders/preview-session.test.ts) passed with these cases. Changed-file lint and full type checking passed.

- **Built-in browser.** Repeated the original fixture on the local build. Each customer saw their own labeled, two-sided PDFs and download links. No separate tab opened. Both draft screens were closed with no private canvas, sender or download link when logout was confirmed. One observation just after clicking Log out still showed the designer before the sign-out event arrived. Both screens stayed closed after the other customer signed in. Back and Forward returned to login when signed out. Each opposite account saw unavailable drafts. No prior preview appeared in the observed history checks. Fresh PDF requests returned four 401 responses when signed out and four 404 responses under the other account. No errors or warnings in the sampled preview consoles. Confirmed removal of both customers, profiles and four PDFs and checked the bucket remained private.
- **Display check.** The checkout heading inherited a light foreground over a fixed light panel in dark mode. Switched the proof panel and text to the application's theme colors. Verified the corrected heading and both viewers at 1280 × 720 and an emulated 390 × 844 in the built-in browser. No physical phone test.
- **Final checks.** All 1,273 regression tests passed. After the contrast-only edit, the 20 focused tests, affected-file lint, full type check and local build passed again. Repeated both switches with four preview tabs on the new build. An initial test login failed and the session stayed signed out. Entering the fresh fixture credentials succeeded. All four tabs cleared on confirmed logout. Neither Back nor Forward exposed the other customer's work at either width. The eight owner reads returned 200. Four signed-out reads returned 401 and four wrong-owner reads returned 404. No preview console warnings or errors were observed. Restored the viewport, signed out, verified account and PDF disposal and stopped the server.

**Next.** Check expired and interrupted checkout previews against the current draft before customer access. Keep the pilot closed. The local tests did not exercise production, external services, payment, validation, a trial or deployment.

## Temporary preview privacy

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.2.** Rob requested a local two-customer test for designer and checkout previews. The [isolated test](../tests/orders/temporary-preview-access.mjs) runs with `node tests/orders/temporary-preview-access.mjs --local` against the verified YLS Docker service on port 42440. It uses the actual preview handlers, real local user authentication, PDF rendering and the private local bucket. It compares file bytes without printing links, account details or tokens.

- Both fictional customers could retrieve their own designer previews. Guest preview generation failed in both flows. The ordinary closed product catalog correctly withheld both checkout previews. Only the separate in-memory checkout example supplied a fictional product, printer qualification, pricing, saved designs, senders and validation records. No validation request, order or payment was made. The other account could not generate a checkout preview from someone else's saved order inputs.
- Each run used two fresh customers and four distinct two-page PDFs. Both owners received their correct files. All four private paths denied access to the other customer and the guest. The second run also verified that the exact storage links failed without their temporary tokens.
- **Local failure.** Both designer links and both simulated checkout links returned the exact original PDF to the other customer. All four returned the same bytes again after both sign-outs. All eight denials failed on each run. The two handlers requested 30 minutes of access. Expiry was not timed. In the designer this tests the storage URL returned to the viewer, separate from the local browser download copy. Checkout uses the returned URL for viewing and downloading.
- The first setup attempt could not load Next's server marker in standalone Node. The runner now uses the same module mapping as the checkout tests. No accounts existed on that attempt. Both completed runs verified deletion of only their own temporary files and accounts, including profiles. Bucket privacy was unchanged.
- The standalone test passed lint. Of 15 existing checks for preview retention, designer rendering, saved proof access and account changes, one designer rendering test exceeded 15 seconds on the first run. It passed alone, then all 15 passed together with the same timeout. These checks do not cover copied temporary links. The standalone test reported all eight failures and returned a failing exit code as intended.

**Recovery.** Keep the pilot closed. Check current ownership on each read before returning preview bytes. Preserve the 30-minute access limit, private bucket, original proof references, approved cleanup schedule and separate printer handoff. No production or hosted behavior was tested or changed.

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.3.** Rob authorized the local fix for both temporary preview types. The designer and review handlers now return YLS links containing only a random preview ID. The [shared read handler](../lib/orders/temporary-preview.ts) authenticates each request and builds the exact path under that account and preview type. It checks the private file's identity, temporary marker, creation time and PDF format. It returns the bytes directly with caching disabled. The designer's Download link now checks current access instead of reusing a browser copy. The checkout download refuses redirects and non-PDF responses.

- The first local attempt denied the owner because the installed storage client exposes the temporary marker under `metadata.ylsPreview`. Corrected the field mapping and reran with fresh accounts. No change to the upload marker, private storage policy, 30-day age plus seven-day review and final safety check, existing PDFs, saved order references or printer links.
- Two fresh two-customer runs returned all four correct two-page PDFs to the owners. For each run, all four other-account reads returned 404 and all four signed-out reads returned 401. Swapping designer and checkout routes failed for every owner. Direct file and unsigned reads stayed blocked. Verified cleanup after each attempt, including the first failed setup.
- The [clock tests](../tests/orders/temporary-preview.test.ts) use simulated time. Both kinds passed at creation and 29:59.999 and stopped at 30:00, after expiry and when a delayed storage read crossed the cutoff. Invalid identifiers, extra parameters, future timestamps, missing or mismatched metadata, invalid PDFs and failed storage reads returned no PDF. All 16 focused checks passed, including rendering, retry, saved proof isolation and retention. Full type checking and the local build passed. Fixed a test import warning. Lint passed across all ten changed source and test files.
- **Built app.** After a local build with port 3010 free, run `node tests/orders/temporary-preview-access.mjs --local --built`. The initial test runner confused the cookie helper with the local listener. After correcting that guard, hosting the build in the same process as the test doubles returned HTTP 500. Moved the [read-only build](../tests/orders/temporary-preview-server.mjs) into a separate process with no test doubles. All 16 cookie responses matched the direct requests by status and bytes. Four owner PDFs returned 200 with caching disabled. Four wrong preview types and four other accounts' reads returned 404. Four guest reads returned 401. Verified disposal of the temporary files and accounts after each run. The designer component test used simulated browser rendering. The built test exercised HTTP cookies, without a manual browser walkthrough or opening the checkout catalog.

The complete local regression suite passed all 1,271 tests. The separate two-customer test covers both local preview handlers and the authenticated read routes. The isolated checkout fixture never changes the approved product list in the app.

**Limits.** This change protects new requests. It does not recall previously displayed or downloaded copies. Older storage links can still work until they expire. The app change requires a separate release. Keep the pilot closed, use fictional checkout inputs only and keep the existing [cleanup rules](proof-storage-retention.md). Next, test open preview tabs across sign-out, account switching and history navigation.

## Customer proof isolation

**December 27, 2026 UTC · P0.5 · Revision 2026-12-27.9.** Tested the local YLS build on port 3010 against the private local bucket on port 42440. Two disposable users each owned a current review proof and an older approved-format proof. The orders had pending payment and used fictional data only. No proof decision, charges, external submission, hosted change, pilot access, trial or deployment.

- **Owner and order checks passed.** Used regular sign-in, My Orders and Details in the built-in browser. Each history contained only its two orders. All four cross-account order pages showed “Order not found” with no proof controls. All four owner PDFs matched their original bytes. Both review proofs showed the correct front and back. The first one-page fixture was unsuitable for this viewer. Repeated with two pages. The database returned only the owner's rows. Other customers and guests could not read private storage by path.
- **Copied links failed.** The order details endpoint checked ownership before issuing a 30-minute signed storage link. The archived View and Download controls used it directly. The current reviewer fetched it before producing a browser-local copy. Testing the actual detail response links returned all four exact PDFs to the opposite account and all four to a guest. All eight denial checks failed. No evidence of access to real customer files was sought or established by this local test.
- **Open tab failed.** After regular sign-out in a second tab, the first tab showed Sign In but retained the previous proof and Download PDF control. Reloading removed them. Fresh signed-out order detail requests returned 401. A separate run confirmed the old proof remained visible after the other customer signed in. An order history tab also retained earlier links until a reload. All test data was removed.
- **Repeat locally.** With the verified local YLS stack and a local build, run `node tests/orders/customer-proof-access.mjs --local`. Pair the isolated browser at the displayed address with two distinct temporary test passwords. Enter `seed` and the matching browser code in the terminal. Use Continue, then the regular login for each account. Run `check` to compare files. Sign out and use `stop` to verify removal. The [test](../tests/orders/customer-proof-access.mjs) passed lint, returned a failing exit code for the access failures and verified removal of both users, their profiles, orders and files.

**December 28, 2026 UTC · P0.5 · Revision 2026-12-28.1.** Rob approved a local correction and repeat tests. The list, detail and proof generation responses use [customer order links](../lib/orders/customer-proof.ts). The [authenticated read](../app/api/orders/%5BorderId%5D/proof/route.ts) checks the owner and current order file, checks the digest on versioned files, rejects stale revisions and returns the PDF with no storage redirect. The POST retry and payment rules are unchanged. [Session handling](../hooks/use-customer-orders.ts) clears the history and detail views on sign-out, account change and page exit. The archived viewer also stays inside the page. Delayed reads cannot restore the previous account's view.

**Verified locally after the fix.** Repeated the exercise on the final local build with a fresh pair of fictional accounts and four distinct two-page PDFs.

| Request or action | Result |
| --- | --- |
| Current and archived PDF as owner | 4 of 4 returned 200 with matching bytes, PDF content type, caching disabled and no redirect |
| Same link as opposite customer | 4 of 4 returned 404 |
| Same link signed out | 4 of 4 returned 401 |
| Direct order details and private storage | Each history showed two own orders. All four foreign order pages withheld data and controls. No direct foreign or guest file access. |
| Regular sign-out in a separate tab | Both viewers and download links disappeared without reloading. An open order history also cleared. |
| Switch accounts in both directions | Old order views returned “Order not found”. Back returned the new owner's history. Forward showed no old proof. Copied current and archived links also failed in the browser as guest and as the other customer. |
| Desktop and 390 × 844 phone layout | Current front and back and archived pages 1 and 2 displayed. Archive paging and close worked. Controls fit at 390 pixels. A narrow dashboard hid the sidebar control. Completed regular sign-out using the visible desktop control. No browser console warnings or errors recorded in the checked tabs. |

The pending-payment examples kept approval paused. No order decision was submitted. The final run exited successfully and verified removal of both temporary profiles, accounts, all four orders and all four files.

**Checks.** All 32 focused checks, changed-file lint, full type checking and the final local build passed. The concurrent full run passed 1,268 checks and timed out on the designer preview. The isolated preview still timed out while compiling. It passed in 7.4 seconds after compilation with the same 15-second limit. The separate full rerun passed all 1,270 tests, including the [new session test](../tests/orders/customer-proof-session.test.ts) and [owner and revision checks](../tests/orders/customer-proof.test.ts).

**Recovery.** Keep storage private and the pilot closed. If access fails, hold the affected order and check its original file reference and revision. Never relabel a file to pass validation or reopen public storage. Previously issued links can remain valid until expiry. YLS cannot recall downloaded copies. The designer, checkout previews, printer links, hosted originals and retention task are separate and unchanged. No app deployment.

## Hosted proof privacy

**December 27, 2026 UTC · P0.5 · Revision 2026-12-27.8.** Rob approved changing only the hosted proof bucket to private, preserving all original PDFs and order links, and checking access with fictional PDFs. He selected automatic cleanup after 30 days plus a seven-day review and a fresh safety check. He authorized the [daily Windows task and its YLS connections](proof-storage-retention.md).

- **Hosted verification.** Confirmed the YLS Free project. Before and after the change, after fictional tests and after the scheduled run, compared aggregate fingerprints of original object identities, paths, versions, metadata, approved order links and other bucket settings. All 12 PDFs, both linked approved orders and the other bucket matched. No related dispatch was found. No original PDF was opened, rewritten or removed. Only the privacy setting changed. No migration ran against the hosted database.
- **Access and cleanup evidence.** Two fictional PDFs denied public, unsigned and anonymous downloads. Anonymous listing returned zero. The server listed both. Signed downloads matched the source bytes. Expired 15-second links failed. Fresh standard 30-minute links worked. A third fixture verified the temporary marker and refusal to overwrite. A read-only future-date simulation qualified that fixture. A fourth verified the worker's exact storage removal receipt. All four fictional objects were removed. No signed links, object names or customer data are recorded here.
- **Local verification.** The [disposable PostgreSQL test](../tests/orders/preview-retention.ps1) passed with 32 synthetic objects, 12 pre-cutoff originals, both permitted file layouts, all 19 reference tables, changed versions, unsafe policies, delayed access and a public bucket. Verified all 19 final locks. Switched the multi-file result to single-line JSON after the first rehearsal exposed line breaks. [Timing and recovery tests](../tests/orders/preview-retention.test.ts) checked clock boundaries, missing or changed versions, staff holds, concurrent runs, incomplete evidence, tampered review state, lost receipts and interrupted writes. All 11 focused tests and 1,266 total tests passed. Lint passed on six changed TypeScript files. Full type checking passed after correcting the subprocess environment type. The restricted build could not resolve Google Fonts. The network-enabled local build completed all 114 pages with a Supabase dependency warning.
- **Windows verification.** The initial database connection could not verify the server certificate using default trust. Verified the production roots from the installed Supabase CLI and used the dedicated saved password instead of the URL placeholder. Full TLS verification stayed on. Confirmed a single regular-user task at 05:30 local time with catch-up enabled. Invoked the task through Windows and verified result zero, a fresh signed record, zero reviews, no pending operations and zero removals. The 37-day passage was simulated. No real preview reached removal.
- **Limits and recovery.** Prior public downloads and copies cannot be ruled out. The available log interval cannot establish older access. Private settings do not recall downloaded files. The updated preview writers remain local. Unmarked uploads stay protected. Verify both writers and owner access before enabling customer use. Keep the bucket private on any failure. Pause cleanup before privileged file changes. The storage request and database locks are separate operations. Reconcile any uncertainty using the [operator controls](proof-storage-retention.md#operator-controls).
- **P0.7 / B5.** The existing fictional job 307913 still showed Pending, zero proofs and a production block at 23:36 UTC. Read-only check. No approval, release or repeat submission. No pilot access, deployment, paid activity or AccuZIP trial.

## First connected Redstone test

**December 27, 2026 UTC · Revision 2026-12-27.7 · P0.5–P0.9 / B5 / B6.** Rob approved a fictional order under the [explicit Boolean test rule](../dev-docs/redstone-requirements.md#first-connected-fictional-order). The account switch remains unobserved. The signed-in guide states that both credential types accept a request with the Boolean set to true as a test. The supplier confirmed free testing. Rob separately authorized one temporary private bucket, two temporary objects, expiring links and cleanup on the verified YLS Free plan.

- **Files and storage.** The local app cannot provide the required remote downloads. The first storage check stopped because the configured hosted proof bucket is public. A second settings check confirmed both existing buckets are public. Neither was used. No customer objects were opened or listed. A separate new private bucket allowed only CSV and PDF up to 4,096 bytes each. Verified unsigned and anonymous denial and exact bytes through 10-minute signed links for a two-row fictional CSV and the reviewed two-sided sample PDF. Both temporary objects were removed. Confirmed the bucket was empty, removed it and verified absence. Redstone retains the test copies.
- **Local checks.** On Windows and Node 24, a one-time test used the [YLS CSV and request builder and receipt classifier](../lib/fulfillment/redstone-core.ts). It checked the same verified local key, a fixed destination, an exclusive local attempt marker and zero redirects. The offline exercise blocked 10 invalid requests and 11 ambiguous or unsafe receipts. An offline simulation exercised staging through cleanup. The final serialized POST contained the Boolean `api_test: true`. No change to [normal dispatch](../lib/fulfillment/proof-preparation.ts), application configuration or database schema. No customer checkout, deployed code or payment path was used.
- **Connected result.** One request for `YLS-TEST-20261227-C1E74FDF74CB` at 22:15 UTC. HTTP 201, success, matching external ID, supplier job ID, sandbox environment and explicit test flag. No duplicate request. Company history did not show the record. The development Orders board showed one matching API Test entry, quantity two, Pending. The detail page explicitly barred production. Verified one `test-list.csv` (181 bytes), one `test-card.pdf` (2 KB displayed) and zero proofs. No matching YLS inbox notification at the check. The supplier job number remains in the private local test receipt.
- **Hold.** Do not use the portal release control or repeat the submission. Ask how to obtain a test-only proof for this exact job while it stays held. Proof retrieval, callbacks, corrections, revised proofs and approvals remain unverified. No invoice reconciliation, live payment, printing, mailing, spending, pilot activation, AccuZIP trial, permission changes to existing resources or deployment.

**Privacy finding at test time.** See the [later correction and remaining limits](#hosted-proof-privacy). The hosted `design-previews` setting conflicts with the [private proof bucket migration](../supabase/migrations/20260613060000_proof_bucket_private.sql) and [proof storage helper](../lib/orders/proof-storage.ts). The check established the setting only. It did not establish that customer files exist there or were accessed. Before customer use, authorize a scoped assessment of access, existing links, dependencies and recovery. Review remediation before any hosted permission change. Never apply the entire checkout migration to address this single setting.

## Redstone test preflight

**December 27, 2026 UTC · Revision 2026-12-27.5 · P0.7 / B5.** Reviewed the [supplier's testing conditions](../dev-docs/redstone-requirements.md#december-22-testing-switch). Travis confirmed free test operations and reported Testing enabled on December 22. The same credential can later enter production. The local client has a key configured, requests testing and uses its default API address. [Live handoff remains blocked](../lib/fulfillment/proof-preparation.ts). The default address and local flag do not verify the supplier's current routing.

The development company profile required sign-in. The private comparison, current server mode and exact test destination remain unverified. All 115 focused offline order, status, proof, revision and dispatch checks passed using simulated data. No connected submission, status request, proof download, correction or decision. Resume with the authenticated development profile. Keep credentials out of logs and screenshots. Never use a job to discover mode or change live dispatch for this rehearsal.

**December 27, 2026 UTC · Revision 2026-12-27.6 · P0.7 / B5.** Rob signed in. A private one-time comparison confirmed that the existing local key matches the YLS development company profile. The masked field and initial background copy provided no comparable value. A foreground copy through Redstone’s own control succeeded. The browser copy was cleared. No credential was displayed, written to the project or sent to an API.

- **Destination.** The [signed-in guide and account check](../dev-docs/redstone-requirements.md#december-27-account-check) confirmed the same shared order address as the YLS client. The first standalone client check could not resolve `server-only`. Using the same Next.js server mapping as the [existing recovery fixture](../tests/fulfillment/dispatch-recovery.fixture.ts), all four local checks passed. The client used the configured key, matched the documented order address, requested testing and kept handoff blocked. No application or configuration change.
- **Stop condition.** Neither the signed-in company profile nor the settings page exposed the current supplier-side Testing flag. The latest relevant supplier message was from December 22. No current read-only check was documented. The shared address alone cannot establish test-only routing. No order, status, file, proof or decision request was made. The 115 offline checks above remain simulation evidence.
- **Resume.** Verify current Testing for this account and destination with Redstone without sending credentials or probing with an order. Recheck each operation, including the separately documented proof decision host. Preserve the live handoff block. No outreach, spending, trial, payment, pilot or production action.

## Shared batch reservations

**December 27, 2026 UTC · Revision 2026-12-27.4 · P0.0b / B2 / G1.** Rob authorized six phases in a disposable local database only. Windows, PowerShell 7, Node 24.22.1, the cached Supabase PostgreSQL 17.6 image and nine fictional orders. [Repeat the checks](yls-batching.md#shared-batch-reservations). No customer pilot, AccuZIP activation, spending, provider testing or production action.

- **1. Migration.** The [supervisor](../scripts/verify-shared-batches.ps1) applied the 45-file migration chain and ran 16 SQL assertion files with savepoints. It verified rollback of the protected tail and applied only the payment prerequisite and [new migration](../supabase/migrations/20261227203914_shared_batch_reservations.sql) again in the temporary instance. Both list changes stayed rolled back. No writes to the regular local or hosted database. Anonymous, authenticated and service API roles failed direct reads and actions. Disabled staff and customers failed service access.
- **2. Transactions.** The [race test](../scripts/shared-batch-races.ts) confirmed both workers were blocked on database locks before starting each contest. All 50 identical and 50 overlapping selections had one winner, one rejection and zero partial assignments. The final winner recovered the same receipt after reconnection. A changed reason, reviewer or stale version failed. An injected failure between inserts rolled the entire group back.
- **3. Planner.** Four server-reviewed choices covered shared candidates, two separate runs and First Class. Changed waiting orders and 21 invalid input cases stopped acceptance. Verified the four-hour proof cutoff, payment and quote links, proof identity, exclusion and mailing evidence, deadlines, refunds and dispatch exclusion in both directions. An uncertain or committed run could not be dissolved. An overdue reservation stayed assigned for review. No actual postal or payment verification.
- **4. Restart and restore.** A worker exited after saving but before replying. A fresh process connection recovered both runs and all four orders once. The [integration exercise](../scripts/verify-shared-batches.ts) restored pre-save table snapshots, withheld the independent acceptance event and tested a separate partial assignment loss. The checkpoint held the register. Correct data alone did not clear the hold. Incomplete evidence, unauthorized reviewers and reused approvals failed. A verified interruption required fresh evidence from a second reviewer. Five redacted recovery entries survived duplicate projection.
- **5. Staff.** The native browser exercised all five views through the disposable reviewer interface at 127.0.0.1 port 3010. Two First Class orders moved from Reviewer 1 to Reviewer 2 under the same reservation. Dissolution advanced the version to three. Revoking the test role hid the history on refresh. The phone-width control now has dark text on yellow. After a browser timeout, the same test tab recovered. Verified 375 and 1280 pixel layouts. Four orders totaling 1,765 pieces appeared under a single reservation after saving two runs. Sign-out, Back and Forward showed only the access screen. No browser warning or error was recorded in that flow. This exercise used simulated staff identity and a visible-page polling interval of two seconds.
- **6. Regression.** All 57 focused checks, TypeScript and lint on 16 changed TypeScript files passed. The first offline build hit its 10-minute limit during generation. After checking that the worker had exited, the second build completed with offline fonts and placeholder settings. It generated 114 pages. No private exercise or secret placeholder markers matched in 236 browser scripts. Existing Edge Runtime warnings about `process.versions` remain. The first full suite passed 1,253 tests before the last two UI checks were added. A repeat alongside the build had 1,253 passes and two timeouts in the designer preview and customer shipment controls. The final standalone run passed all 1,255 tests with the original time limits. The database also passed the exact four-hour proof cutoff and one second before it. The supervisor verified removal of the temporary database after testing.

**Failures corrected.** The first container setup tried to copy an active database. The supervisor now uses the empty database in the new instance and verifies its unique marker. The initial SQL transport lost nested error codes. An intermediate fix repeated a trailing statement. The final driver captures terse SQL statuses and runs each encoded group once. The existing refund guard correctly rejected an unrelated test intent, so the test now uses the fictional order’s matching intent. A stale selection switched plans in an early interface test. The form now requires fresh review. The mobile check also exposed a low-contrast selection, corrected with the existing brand button.

**Recovery and limits.** Test instances were removed. A pending or inconsistent write blocks changes. Preserve all three records for investigation. The application and its independent records still share a physical computer. The recommended next step is a separately approved two-computer test with fictional orders and an independently stored checkpoint. The tests do not prove multi-host recovery, real authentication for this isolated writer, independent provider acceptance or production readiness. The private schema has no browser grants. The timestamped migration remains local. Keep it out of the production migration workflow until separately reviewed and authorized. No commit, deployment, public checkout change or printer release.

## Batch history through regular login

**December 27, 2026 UTC · Revision 2026-12-27.3 · P0.0b / B2 / G1.** Windows, Node 24.22.1, Next.js on 127.0.0.1 port 3010 and verified local YLS authentication on 42440. Added a batch option to the [regular-login test](../tests/reconciliation/regular-login.mjs). Only this test helper and development documents changed. [Repeat the exercise](yls-batching.md#batch-history-through-regular-login).

Both browsers used ordinary YLS **Sign In** and **Log out** with disposable local accounts. Each switch stayed in the same browser. Staff saw seven fictional events for one reservation, three orders and 1,420 pieces. The session check verified each current identity against a separate fixture and its role. All seven protected reads returned private, noncacheable responses. Signed-out reads returned 401. The signed-in non-staff user got 403 without history.

| Path | Result after switching to the ordinary user |
| --- | --- |
| Built-in browser, actual dashboard | Back after the admin session and Forward after the super admin session reached the unauthorized destination. No batch details appeared. Reload of the denied destination stayed outside the staff area. |
| Built-in browser, separate timeline | Both directions and Reload denied access on fresh reads for both prior roles. |
| Chrome, admin | Logout cleared the open timeline. The page was in history during non-staff sign-in. Back then Forward restored the original document twice. |
| Chrome, super admin | The same page stayed open through logout and non-staff sign-in. Forward then Back restored the original twice. |
| Chrome, left while still super admin | Chrome reported `BroadcastChannelOnMessage` and discarded the parked staff page. Forward made a fresh denied read. Back restored only the denial page. |

All four confirmed Chrome restores retained the original display time and document marker. Chrome reported `BackForwardCacheRestore`. Persisted and first-frame counts advanced from zero to two on each document. The observer found zero stale details on return or on the first frame and no later reinsertions. The cleared component stayed denied until Reload, which returned 403. An earlier admin attempt reported `CacheFlushed`. Fresh denials and cached denial pages were excluded from the four restores.

**Limits and retries.** Only the separate page demonstrated actual cache restoration. It uses the same protected component without the Next.js development connection. The check covers page content, excluding operating-system previews and hosted behavior. Initial local loads timed out and the built-in browser reported a script error on the first load. Reload restored the normal controls. One super admin timeline withheld details until reload. Chrome logged closed message-channel errors of unknown origin. All required identity, authorization and navigation checks completed.

**Checks and recovery.** Syntax, changed-file lint, full TypeScript, 37 focused tests and all 1,235 suite tests passed. No application build change. Both users signed out at the end of their respective browser runs. Both runners stopped. All six disposable accounts and profiles were verified removed and port 3010 was free. On uncertain access, keep details concealed. The pilot stayed closed. No supplier activity, trial, spending or deployment. Next, plan the shared reservation store and local concurrency tests before any database change.

## Batch history after an account switch

**December 27, 2026 UTC · Revision 2026-12-27.2 · P0.0b / B2 / G1.** Windows, Node 24.22.1, isolated local Next.js on 3010 and verified local YLS authentication on 42440. Extended the [account-switch runner](../tests/reconciliation/verify-staff-revocation.mjs) and [cacheable test page](../tests/reconciliation/history-page.mjs) for the actual batch component and protected batch GET. Only test helpers and documentation changed. See [repeat instructions](yls-batching.md#batch-history-after-an-account-switch).

Each staff session first showed the seven fictional events for three orders and 1,420 pieces. Each switch used the same browser tab and its paired local session. The runner signed out the original staff identity, checked the empty prior session and authenticated a distinct ordinary user. Both profile roles remained unchanged. The queue, both credit histories, batch history and their permission checks returned private, noncacheable errors without history. All seven reads returned 401 after sign-out and 403 after the switch and again after navigation.

The built-in browser returned to the protected dashboard with Back from an admin session and Forward from a super admin session. Both requests redirected to the access-denied page. Back, Forward and Reload on the standalone page made fresh denied reads. None counted as a cached staff return.

| Chrome switch on the standalone page | Back restores | Forward restores | Stale details |
| --- | ---: | ---: | ---: |
| Admin, switched after leaving | 1 | 1 | 0 |
| Admin, switched with the page open | 1 | 1 | 0 |
| Super admin, switched after leaving, across separate pairs | 1 | 1 | 0 |

All six restores retained the original document and seven-event display markers. Chrome reported `BackForwardCacheRestore`. The observer recorded clearance, a persisted return, a first frame and zero stale details or later reinsertions. Each restored view requested history again and received 403. Reload also denied access. Chrome discarded some other entries with `CacheFlushed`. Those fresh denials and a restored denial page were excluded. Two asynchronous message-channel errors appeared on the intermediate navigation page. Their origin is unresolved. All expected checks completed.

Both test helpers passed syntax and lint checks. Full type checking, 37 focused tests and all 1,235 suite tests passed. No production build was needed for the test-only changes. The two local runners stopped cleanly. All 20 disposable accounts and profiles across ten pairs were verified removed. The pilot stayed closed. No external supplier activity, trial, spending, deployment or release occurred.

**Scope and recovery.** Only the standalone page demonstrated actual cache restoration. The browser checks measured document content through the first frame and subsequent updates. They do not cover operating-system previews. Keep the dashboard unavailable on any uncertain access result. Repeat with the normal YLS login and logout controls because this run used the runner's local account controls.

## Batch reservation recovery timeline

**December 27, 2026 UTC · Revision 2026-12-27.1 · P0.0b / B2 / G1.** Windows, Node 24.22.1. The [dashboard exercise](yls-batching.md#batch-reservation-recovery-timeline) used fictional orders, the built-in browser, the real dashboard component on isolated local Next.js port 3010 and disposable YLS identities on 42440. The pilot remained closed. No supplier access, spending, trial activation, production actions or deployment.

The [seven-event comparison](../tests/reconciliation/batch-timeline.test.ts) reproduced the interruption and both approval consumptions. Only confirmation completed the history. The test verified a single original reservation, unchanged histories and matching milestones. The dashboard uses an illustrative clock and public simulation labels. It never reads private staff files or runs the recovery process.

| Change while history was visible | Time from account change to removal | Time from first denied check | Reload |
| --- | ---: | ---: | --- |
| Admin role removed, same user signed in | 91–162 ms | 8 ms | Statement access denied |
| Super admin signed out on the server | 86–168 ms | 5 ms | 404 |
| Super admin role removed, same user signed in | 241–254 ms | 5 ms | Statement access denied |
| Admin signed out in a second tab | 49–136 ms | 5 ms | 404 |
| Admin role removed again after the build fix | 323–341 ms | 5 ms | Statement access denied |

Each interval uses the start and end of the local account change. The [browser exercise](../tests/reconciliation/verify-staff-revocation.mjs) measured server detection separately from the direct logout signal. Each page first displayed seven events. The observer recorded zero focus or visibility changes before removal and no reinsertions. Both history and permission requests returned private 403 or 401 denials without details. The desktop and mobile views measured 1,280 and 390 pixels wide with zero horizontal overflow. No unexpected console errors appeared. All five disposable accounts and profiles were removed. Both test runs stopped.

The first focused run caught the previous navigation list in the dashboard test. Adding the new view to the expected buttons retained the exact comparison. All 37 focused tests passed, including immediate same-tab concealment, cross-tab notification, delayed checks, unverified responses, expiry and page restoration. Both runs of the full suite passed all 1,235 tests. Changed-file lint and both type checks passed.

The first offline build generated all pages, but a separate scan found three fictional display labels in one production browser script. The display schema was being created at import. It now initializes only on a development or test read. A regression test requires rejection in production. After the change, a fresh signed-in administrator saw the seven events and lost access on revocation. The offline rebuild with inert provider settings and a simulated font response generated all 114 pages. None of the 236 browser scripts contained the selected batch labels or private test placeholders. Two existing Edge Runtime warnings about `process.versions` remain.

**Limits and recovery.** Server-side changes depend on a fresh permission check. If verification fails, keep the history hidden. These measurements use local services and the test sign-out controls. They do not establish hosted behavior or browser cache safety across account changes. Next, test Back and Forward with a different non-staff account.

## Interrupted batch confirmation

**December 26, 2026 UTC · Revision 2026-12-26.2 · P0.0b / B2 / G1 with P0.4–P0.9 safeguards.** Windows, Node 24.22.1. Used temporary local files, isolated loopback Next.js processes, fictional reviewers and the three existing fictional orders. The pilot stayed closed. No trial, provider request, charge, customer access, release or deployment.

The [interruption exercise](yls-batching.md#interrupted-batch-confirmation) stopped a worker immediately after it saved the first signed approval consumption. The supervisor matched the worker exit, process ID, exact approval and pending checkpoint. A separate reviewer obtained new evidence and a new single-use approval. Recovery verified both original histories, the interruption record and the original assignment.

- All seven [interruption tests](../tests/orders/smart-reservation-recovery.test.ts) and ten existing resolution tests passed. They covered a pending writer, no verified exit, unauthorized reviewers, reused decisions, incorrect or stale evidence, another incident, conflicting requests, a second interruption and another rollback at the same position. A second interruption kept both approvals spent and the hold active.
- The [restart run](../scripts/verify-batch-interruption.ts) used seven app processes. Worker 35912 exited before confirmation. Two fresh apps blocked lookup and replay. Review found damaged audit records could produce a generic failure. The simulation now returns a specific staff hold for invalid stored confirmations. Process 36244 verified HTTP 409 with the interruption record offline. After restoration, processes 23152 and 45848 returned the original reference and owner and rejected all three duplicate attempts. Both original histories stayed byte-identical for the 80, 140 and 1,200-piece orders.
- The [ordinary confirmation run](../scripts/verify-batch-resolution.ts) still produced one winner across two competing processes. All 130 focused checks and 1,226 full-suite tests passed. Changed-file lint, the targeted TypeScript check and the full project type check passed. Only tests and local verification scripts import these changes.

**Limits and recovery.** A local supervisor and separate simulated reviewer identities stand in for trusted services. The five-minute evidence and approval windows are test assumptions. No production application code or dashboard changed. Missing proof of worker exit, incomplete records or a second interruption require staff investigation. Preserve all records and keep the original assignment held. Consider a read-only staff timeline with access revocation checks next.

## Batch reservation hold resolution

**December 26, 2026 UTC · Revision 2026-12-26.1 · P0.0b / B2 / G1 with P0.4–P0.9 checks.** Windows, Node 24.22.1. Used isolated loopback Next.js processes, temporary test directories and fictional orders, reviewers and payment evidence. No vendor access, pilot activation, charges, trial, releases or deployment.

The [staff resolution simulation](yls-batching.md#batch-reservation-hold-resolution) rechecks both recovered histories against the held checkpoint and original planner decisions. The [review service](../tests/orders/smart-reservation-resolution.ts) uses an independent fictional reviewer and the five-minute credit review window as local assumptions. It binds the evidence and approval to the specific incident. Only the winning process can consume the hold. Reopening the register verifies the signed confirmation at the time it was used.

- All ten [focused resolution checks](../tests/orders/smart-reservation-resolution.test.ts) passed. Covered missing and altered histories, partial membership, role claims, false approvals, substitutions across incidents, expiry, duplicate confirmations, concurrent access, a second rollback at the same position and altered audit evidence. Unrelated work remained possible after confirmation.
- The [restart driver](../scripts/verify-batch-resolution.ts) initially rejected the extra handle argument in a Node readiness event. It now checks the actual message from each worker before sharing the decision. Two workers received the same approval. One confirmed the existing reservation and one was refused. An exact retry after restart returned the same reference, same owner and original 80, 140 and 1,200-piece orders. A new delivery or overlapping selection could not reserve them again. The two original histories stayed byte-identical.
- During review, reordered evidence fields exposed inconsistent serialization. The first correction still failed verification for valid decisions. The hold remained closed. The same schema now orders the evidence and confirmation before signing and verifying. A focused test covers reordered fields. Another test interleaves two reviewers during the marker read and verifies that the losing request receives a conflict.
- All 123 focused tests and 1,219 full-suite tests passed. Changed-file lint and both full and targeted TypeScript checks passed. A clean rerun started processes 32216, 32484 and 21924 for the save, rollback and still-held lookup. After one of two competing requests consumed the approval, processes 38824 and 48084 verified the original 1,420-piece reservation and rejected duplicates.

**Limits and recovery.** Staff identity and observations are simulated. There is no production authorization or staff dashboard change. Preserve both histories, the checkpoint and the decision record. A pending confirmation must remain held for review. Next, simulate an interruption after the original approval is consumed.

## Batch reservation rollback hold

**December 23, 2026 · Revision 2026-12-23.4 · P0.0b / B2 / G1 with P0.4–P0.9 checks.** Windows, Node 24.22.1. Offline, isolated Next.js processes, fictional reviewers, 4 x 6 orders, approval and Stripe state. No pilot, trial activation, external requests, payments or release.

The [checkpoint](../tests/orders/smart-reservation.ts) binds each completed entry to the test case, sequence and acceptance history. It sits outside both [backup directories](../tests/orders/smart-reservation-backup.ts). The [restart driver](../scripts/verify-batch-rollback.ts) checked the 1,420-piece reservation against its independent receipt, then verified the original checkpoint survived while both directories matched their pre-save copies. Neither restored history contained the receipt.

- In the final rehearsal, process 44632 saved the three orders. Process 24668 detected rollback before another reservation. The committed marker moved to the review state. The [local HTTP runner](../scripts/rollover-app.ts) required HTTP 409 and `BATCH_RESERVATION_REVIEW_REQUIRED` with a specific reason. A duplicate conflict, unrelated exception or failed launch could not pass.
- Processes 26472 and 39116 confirmed the hold on lookup and replay. Returning the newer acceptance record before process 34896 and then the newer app copy before 30952 left the hold in place. No confirmation, new assignment or change to either history occurred during the requests.
- All 14 [rollback checks](../tests/orders/smart-reservation-rollback.test.ts) passed. Covered stale views and writers, retries, unauthorized callers, loss of the second of two reservations, changed acceptance with equal counts, and missing, foreign, incomplete, altered or pending checkpoints. Review identified a race when one reader moved the marker before another opened it. A targeted test verified the second reader receives the hold instead of a missing-file error.
- The earlier two-person race, lost confirmation and app-only restore rehearsals passed. A surviving acceptance still recovered the original reference. A healthy queue still accepted unrelated work. Changed-file lint and both full and targeted TypeScript passed.
- All 113 focused tests and 1,209 full-suite tests passed. The [Redstone credit rollback](../scripts/verify-redstone-rollback.ts) also required staff review through four restarts with no new postings or changes to the restored histories.

**Limits and recovery.** The [simulation](yls-batching.md#batch-reservation-rollback-hold) assumes the writer stopped before restore and the checkpoint survived on the same disk. Loss of all three histories can hide a reservation. Preserve the evidence for manual review. No staff resolution, permanent dashboard storage, database migration or production workflow was added.

## Batch reservation backup restore

**December 23, 2026 · Revision 2026-12-23.3 · P0.0b / B2 / G1 with P0.4–P0.9 checks.** Windows, Node 24.22.1. Isolated loopback Next.js processes, fictional staff, orders, proof and Stripe state. No provider calls, pilot access, spending, trial activation or release.

The [backup fixture](../tests/orders/smart-reservation-backup.ts) saved the entire disposable app folder before the initial reservation. It retained the original request and the empty register marker. A separate acceptance directory stayed outside that backup. The [restart driver](../scripts/verify-batch-restore.ts) verified the initial reference against the independent file. After the first process closed, it set the saved app aside and restored the earlier folder to the same path. The restored files matched the backup exactly. No application receipt or corresponding integrity file remained.

- On the final run, process 22624 saved the 1,420-piece Standard batch. Process 47204 blocked both staff members and an overlapping plan before any confirmation lookup. Process 35708 returned the original reference over HTTP. Process 38848 rejected repeat submissions again. SIM-A retained the 80, 140 and 1,200-piece orders. The restored app, independent record, backup and offline original were byte-identical before and after the attempts.
- All ten [restore checks](../tests/orders/smart-reservation-backup.test.ts) passed. Covered both retry orders, sessions opened before and after the save, altered or incomplete evidence, a foreign register, a conflicting local receipt, a newly eligible order and a separate First Class reservation after refresh. A surviving claim alone could not establish acceptance.
- The [earlier race](../scripts/verify-batch-reservation.ts) still produced one owner and one conflict with the new independent record. This time SIM-B won. A restart blocked duplicates while unrelated orders remained available. Changed-file lint, full TypeScript and the targeted test and runner type check passed.
- All 99 focused and 1,195 full-suite tests passed. The [lost confirmation simulation](../scripts/verify-batch-confirmation.ts) recovered the same reference across two fresh processes. The [Redstone credit restore](../scripts/verify-redstone-restore.ts) also preserved a single credit and unchanged customer charges with the shared test runner.

**Limits and recovery.** The [local simulation](yls-batching.md#batch-reservation-backup-restore) restores only the app while no writer is active. Stop for review on inconsistent evidence. The two directories share one disk. A coordinated rollback of both can still hide a reservation. Next, test a separate checkpoint that requires review before another assignment. No dashboard, production storage, schema, pricing or release change.

## Lost batch confirmation

**December 23, 2026 · Revision 2026-12-23.2 · P0.0b / B2 / G1 with P0.4–P0.9 checks.** Windows, Node 24.22.1. Used isolated Next.js processes, loopback HTTP, fictional staff and the same 1,420-piece Standard example. No real accounts, customer data, orders, payments or supplier calls. The pilot stayed closed and the AccuZIP trial stayed inactive.

The [test reviewer](../scripts/verify-batch-confirmation.ts) saved an operation ID and the selected plan before submission. The [test app](../scripts/rollover-app.ts) exited with the dedicated interruption code after saving both files and before sending HTTP headers. Process 29540 returned no confirmation. The driver independently verified a single complete reservation for SIM-A before either retry. The request contained no reservation reference.

Processes 51596 and 47008 each reopened the register, verified the original request and returned the same saved reference and three order IDs over HTTP. All 80, 140 and 1,200-piece orders stayed excluded. The original request and register files were byte-identical after each retry. SIM-B could not reserve those orders.

- All 12 [reservation checks](../tests/orders/smart-reservation.test.ts) and 89 focused planner, batching and staff checks passed. A lookup with missing or mismatched information revealed no reference and created no reservation. Covered changed staff, access loss, changed plans, reused operation IDs, incomplete or altered evidence and recovery after another valid save.
- Repeated the [two-process race](../scripts/verify-batch-reservation.ts) with the updated register. One winner and one conflict. Original and overlapping reservations stayed blocked after restart. A separate First Class batch succeeded. Changed-file lint, full TypeScript and the targeted TypeScript check passed.
- All 1,185 Mocha tests passed. The [Redstone credit regression](../scripts/verify-redstone-credit.ts) also passed through two restarts with the revised local response handling. One credit survived, with unchanged customer charges and postage.

**Limits and recovery.** This [read-only retry](yls-batching.md#lost-batch-confirmation) requires a retained request and intact local register. Staff must investigate an uncertain record. Never recreate it from a failed lookup. The dashboard remains session-only. No bundled application code, schema or public interface changed. Next, test restoring the register to a point before the save while retaining an independent checkpoint.

## Competing staff reservations

**December 23, 2026 · Revision 2026-12-23.1 · P0.0b / B2 / G1 with P0.4–P0.9 checks.** Windows, Node 24.22.1. Used the [existing planner](../lib/orders/smart-batch.ts), [isolated local Next.js runner](../scripts/rollover-app.ts) and fictional YLS staff, orders, approvals and captures. No running dashboard restart, supplier access, trial, charges, pilot access or release.

The [reservation test](../scripts/verify-batch-reservation.ts) synchronized two separate requests after each had read the same available 1,420-piece Standard plan. SIM-A (process 39624) reserved all three orders. SIM-B (32460) reported a conflict. Both processes closed. A fresh process (24892) opened the same temporary register with no session history. The 80, 140 and 1,200-piece orders were all excluded. Both original attempts and a different overlapping plan were blocked. The register remained byte-identical with one owner. A separate 2,114-piece First Class plan succeeded after refresh.

- All eight [reservation checks](../tests/orders/smart-reservation.test.ts) passed. Covered either staff member winning, stale or fabricated selections, lost access, damaged and incomplete evidence, and a revised two-run plan. Overlap prevented both runs from being saved. The newly eligible 95-piece order remained available.
- One staff dashboard test reached its 15-second timeout during concurrent checks. All 85 focused tests passed on the isolated rerun with the timeout unchanged. Lint and full TypeScript passed. A separate TypeScript check covered all five changed scripts and tests.
- All 1,181 Mocha tests passed. The [existing Redstone credit rehearsal](../scripts/verify-redstone-credit.ts) using the shared runner also passed through two restarts. One credit survived and customer charges and postage stayed unchanged. No application bundle, schema or UI code changed.

**Limits and recovery.** The [test register](yls-batching.md#competing-staff-reservations) protects a normal restart on one local disk. It cannot detect loss of both files for the latest entry. Reopen after conflicts. Stop and reconcile incomplete evidence manually. The staff dashboard still uses temporary practice selections. These test-only changes do not create a deployed route, an authenticated reservation store or a release decision. The next proposed check is a successful save whose confirmation never reaches the reviewer.

## Smart Batch Planner

**December 22, 2026 · Revision 2026-12-22.10 · P0.0b / B2 / G1 with P0.4–P0.9 checks.** Windows, Node 24.22.1, loopback 3010 and local YLS Supabase 42440. Followed the [saved plan](../.codex/plans/feature-smart-batch-planner.md) after the regular Redstone account switch. Fictional 4 x 6 production groups, Stripe state and costs only. No provider, financial or deployment actions. Customer batching and the pilot remain closed.

The [planner](yls-batching.md#smart-batch-planner) reuses the original eligibility, quote, compatibility, calendar, print and postage rules. Its comparison covers the same ready orders and instant. Forecasts add no revenue. The [four examples](yls-batching.md#example-comparison) show where the original pooling remains preferable and where the assumed template cost favors two runs. No supplier savings are confirmed.

- [Readiness](../tests/orders/smart-ready.test.ts) covers duplicates, changing revisions, capture evidence, expired holds, holidays, current validation and 21 days of silence. The first queue tests correctly excluded old validation. Added a fresh fictional check at review without moving the payment or original waiting date.
- [Group costs](../tests/orders/smart-cost.test.ts) and [queue comparisons](../tests/orders/smart-batch.test.ts) cover exclusions across 199/200, 249/250 and 499/500, unverified postage, rounding, missing prices, incompatible orders, alternate groupings, partial searches and stale decisions. The supplier floor and customer fee stay separate.
- [Staff controls](../tests/reconciliation/smart-planner.test.ts) cover review, recalculation, deferral, replay, customer privacy and role loss. The [local browser runner](../tests/reconciliation/verify-staff-revocation.mjs) initially denied the planner's access check. Added only the GET permission probe with the required access-only header. The cold development route timed out and concealed the panel. Reload after compilation returned 204. No change to application permissions.
- Built-in browser at 1,280 and 390 pixels showed no horizontal overflow. Confirmed the 30-piece shortfall, $17.30 disadvantage, pending range and $3 illustrative improvement. Tested a deferral, selection and blocked reassignment. Customer preview showed no decision notes. Revoking the disposable role removed both decisions. Reload returned 403 with no planner. No browser console errors on the completed check. Both disposable planner administrators and profiles removed. Zero remained and 3010 closed.
- All 77 focused order and staff checks passed. All 1,173 Mocha tests passed with the local browser server stopped. Changed-file ESLint, full TypeScript and a separate TypeScript check covering the four new test files passed.
- The offline build used fictional settings and a simulated font response. It generated 114 pages. Two existing Edge Runtime warnings about `process.versions` remain. The scan of 235 browser scripts found none of the selected planner labels, fictional credit references or test secret placeholders. This limited check does not establish hosted access control.

**Limits and recovery.** Sessions use fixed hypothetical inputs. The staff choice has no production effect. Close the panel to discard the rehearsal. Keep manual review until the supplier confirms costs and capabilities, cross-session reservations and release controls are verified and Rob separately approves any use. No QuickBooks work. Financial reporting remains deferred. Next, test two independent staff sessions competing to reserve the same fictional orders across a restart.

## Redstone history through regular login

**December 22, 2026 · Revision 2026-12-22.9 · P0.0b / P0.4 / G1.** Windows, Node 24.22.1, loopback 3010 and local YLS Supabase 42440. Extended only the [regular login runner](../tests/reconciliation/regular-login.mjs) and records. No change to application code, roles, hosted services or release settings.

[Browser evidence](credit-history-revocation.md#redstone-history-through-regular-login) covers ordinary Sign In and Log out. Each role first saw six fictional events. Five staff checks changed to 401 when signed out and 403 as a different non-staff user. All denials had the expected generic body and private no-store headers. The built-in dashboard redirected. Chrome restored each original cleared history document twice. No stale entries appeared. Earlier cache evictions and restorations of a denial do not count.

Cold development loads produced a script syntax error and an unavailable credit panel. Reloaded and required a visible staff timeline before testing. Chrome also logged closed message channels and reported cache pressure. The first Chrome setup lost temporary values before login. Removed those profiles and started fresh. Signed out, verified removal of all nine disposable accounts and profiles across three starts, counted zero remaining and confirmed port 3010 closed.

Syntax, changed-file lint, full types and 33 focused tests passed. The first full run passed 1,144 tests. The unrelated designer preview exceeded 15 seconds during that run and a filtered rerun. Its isolated file passed at the same timeout in 5.7 seconds after shutdown. The [full rerun](#smart-batch-planner) passed all 1,173 cases without a timeout change. No application bundle changed for this exercise.

**Recovery and next step.** Keep staff access closed on any failed check. The runner cleans up its exact disposable identities on stop. Hosted access and browser behavior outside this exercise remain unverified. Next, compare fictional orders in the Smart Batch Planner. No paid activity, supplier trial or pilot.

## Redstone history after switching accounts

**December 22, 2026 · Revision 2026-12-22.8 · P0.0b / P0.4 / G1.** Local Windows, Node 24.22.1, loopback 3010 and verified YLS Supabase 42440. Test-only changes and development records. No application, access policy, configuration, production, provider, payment or Git changes. The pilot and AccuZIP trial stayed closed.

The [isolated switch runner](../tests/reconciliation/verify-staff-revocation.mjs) now accepts `--local --switch --redstone`. The [cache test page](../tests/reconciliation/history-page.mjs) selects the real Redstone timeline and checks for credit details across page restoration. The original AccuZIP view remains the default. Each browser history read has its own server record. No user identifiers or credit contents enter the log.

The [browser results and repeat steps](credit-history-revocation.md#redstone-history-after-switching-accounts) cover five staff-to-user switches. Both platform roles saw the original six events before leaving the page. Each switch established an empty signed-out session, a different authenticated user, unchanged roles, and denials on the queue, both histories and both permission checks. Each signed-out check returned 401. Each non-staff check returned 403 without data.

The built-in browser fetched fresh denials. Both protected dashboard returns redirected. Chrome restored the original Redstone document five times across Back and Forward. No credit details appeared on return, on the first frame or afterward. One additional Forward discarded the document and fetched a denial. A new pair verified Forward first. All 15 non-staff browser history reads, including five reloads, returned 403. Chrome reported closed message channels on both the script-free navigation page and history page. The source was not established. The observer, server checks and navigation evidence agreed.

All 33 focused cases and the full 1,145-test suite passed. Both changed test helpers passed syntax checks and ESLint. The full application type check passed. All ten disposable accounts and profiles were removed, the fixture count returned to zero and the test server stopped. No application build was needed for these two test helpers.

**Next and recovery.** Repeat the Redstone account switch through the regular YLS login and logout controls. Hosted browser caching remains unverified. If a stale view appears, keep the pilot closed, withhold history and verify both session identity and clearing before resuming. No credit should be posted again.

## Redstone credit recovery timeline

**December 22, 2026 · Revision 2026-12-22.7 · P0.0b / P0.4 / G1.** Local Windows, Node 24.22.1, YLS on 3010 and local Supabase on 42440. Fictional supplier records and disposable local profiles only. No provider calls, customer access, charges, trial activation, pilot, Git actions or deployment.

The staff dashboard now has a separate [Redstone credit view](yls-batching.md#redstone-credit-recovery-timeline). The [restart comparison](../tests/reconciliation/redstone-timeline.test.ts) matched the invoice, receipt, one $6.08 posting, unchanged customer charges and six ordered events against the interrupted review. The sample uses illustrative UTC times and replacement evidence labels. The test also verifies the incomplete stages, both review deadlines, privacy and unchanged records. The view cannot approve, submit, refund or post credits.

The guarded GET route returns one supplier per request. The default remains AccuZIP. The Redstone view rechecks permission before display and during viewing. Tests cover incorrect scope, role loss, signed-out requests, malformed records, old responses and delayed checks. A separate review reproduced a pending sign-out race. Reload could mount a new timeline while the original session still worked. A sign-out signal now closes the whole review screen and removes Reload. Both same-tab and cross-tab tests leave their simulated server authorized to verify this protection independently.

[Browser evidence](credit-history-revocation.md#redstone-timeline-access) covers both admin roles. Role removal cleared the view in 112–299 ms and server-side sign-out in 126–264 ms. All four checks had zero insertions after clearing. The 1280 and 390 pixel layouts showed no content overflow. After the Reload fix, Chrome verified the regular header removed the timeline and Reload before sign-out finished. The isolated runner repeated the checks with the roles reversed. Seven disposable identities and profiles were removed. The final fixture count was zero.

The regular login check recovered from an initial development script error by reloading. The paired link worked after a direct status request was denied. Back encountered a protected redirect and the development router fell back to full navigation. Neither Back nor Forward exposed details. This does not establish a true Redstone browser-cache restore. The original built-in browser login was preserved.

All 33 focused tests passed. A full run overlapping the dashboard edits had 20 dashboard failures. A fresh run on the final code passed all 1,145 tests. ESLint passed on 15 files. Full application, UI and focused test types passed. The initial focused type command used CommonJS and rejected the existing PDF engine’s `import.meta`. The focused check used ES modules without changing the project or test runner configuration.

The first offline build stopped because its isolated environment omitted the Stripe webhook placeholder. With that fictional value, inert provider settings and a simulated font response, the build generated all 114 pages. The two existing Edge Runtime warnings about `process.versions` remain. The scan of 233 production browser files found no selected timeline or simulation markers. No deployment or payment configuration change.

**Recovery and follow-up.** Withhold the history on any uncertain access check. Verify the role before reopening. Keep staff review separate from posting the credit. Next verify a Redstone document restored from browser history after an account switch. A hosted audit source, production access checks and live release remain outside this rehearsal.

## Interrupted Redstone credit confirmation

**December 22, 2026 · Revision 2026-12-22.6 · P0.0b / B2 / G1.** Local Windows, Node 24.22.1. Changed only YLS test code, the restart exercise and development records. No access to providers or real records. No payment, spending, trial, mailing, release, pilot access, deployment or Git actions.

**Interruption.** The [local worker](../tests/reconciliation/redstone-credit-worker.ts) consumed the first approval and exited before confirmation. The [supervisor](../tests/reconciliation/redstone-credit-recovery.ts) checked the exit status, worker identity and retained approval and recorded the stop separately. Missing confirmation alone did not allow recovery. The original reviewer and original approval could not complete the second review.

**Decision.** A separate fictional reviewer obtained fresh evidence tied to that stop and the first evidence reference. The confirmation required a new single-use decision. The [six-process exercise](yls-batching.md#interrupted-redstone-staff-decision) held the credit and invoice while recovery was pending. Two app restarts after recovery recognized the existing posting. Original credit files, acceptance, approved charges and completed review history remained unchanged on replay.

**Accounting.** The $6.08 memo reduced the $512.84 supplier cost to $506.76 once. Accepted postage remained $410.82, contribution remained $88.24 and customer charges remained $125, $200 and $270.

**Checks and corrections.** A first type check found a possibly absent decision body. Validate the record and body separately. A new failure test showed that removing a spend receipt before the stop was recorded could allow another attempt. The independent checkpoint now moves to a pending state before each approval is spent. Both attempts stayed blocked when their receipts were individually removed. All 45 focused Redstone tests passed, including 12 [interruption tests](../tests/reconciliation/redstone-credit-interruption.test.ts). They covered the first approval, substituted and expired evidence, approvals from another case, uncertain stops, another interruption, lost confirmation history and repeat rollback.

**Final regression.** All 1,136 tests passed. Both the six-process interruption exercise and the five-process ordinary staff confirmation passed on the final code. Changed-file lint, full project type checking, the separate rehearsal type check and 50 local documentation links passed. No production application code or browser interface changed.

**Limits and recovery.** The five-minute evidence and approval windows and 15-minute recovery window follow the other local supplier exercise. The dates on the fictional statement are separate from the elapsed review clock. Preserve all records and hold the case after a second interruption, unverified stop or missed deadline. The test does not authorize another attempt. Real identities, independent physical storage, concurrent production workers and simultaneous loss of every record remain unverified. A proposed next exercise would show this history to authorized staff in a read-only view.

## Redstone staff resolution

**December 22, 2026 · Revision 2026-12-22.5 · P0.0b / B2 / G1.** Local Windows, Node 24.22.1. Only the YLS test harness, restart script and development records changed. Used disposable fictional data. No pilot access, customer billing, trial activation, provider calls, messages, payments, deployment or Git actions.

**Evidence and authority.** Restored the pre-credit app and acceptance backups. The checkpoint required staff review. Returning the retained posting and acceptance files alone kept the case on hold. An independent simulated reviewer requested a fresh fictional supplier statement tied to the incident. The [staff decision](yls-batching.md#staff-resolution-of-a-redstone-hold) verifies a single applied memo, the original charge and both retained records. Evidence and approval must each be less than five minutes old at confirmation. That window follows the existing local reconciliation tests. It is a simulation assumption. The decision can only confirm an existing credit.

**Restart exercise.** The [five-process rehearsal](../scripts/verify-redstone-resolution.ts) posted C’s original $6.08 credit once. It detected the rollback on a cold read and blocked a delivery while the approval was pending. Incomplete or conflicting evidence and a self-asserted administrator role failed. The authorized decision then recognized the existing credit. Two new processes replayed the original invoice and three credit deliveries. The spent approval was rejected. The retained app posting and acceptance matched their original bytes. The confirmed staff record remained unchanged.

**Accounting.** One $6.08 adjustment left the $512.84 supplier invoice at $506.76. B’s earlier $1.27 credit remained separate. Accepted postage stayed $410.82. Customer amounts stayed $125, $200 and $270. Contribution remained $88.24.

**Checks and corrections.** All 33 Redstone credit tests passed, including 12 [staff cases](../tests/reconciliation/redstone-credit-resolution.test.ts). The first restart rejected a legitimate incident because fields were saved and checked in different orders. Apply the same schema before both operations. One negative fixture left the original line value unchanged. The test now proves every proposed invalid sample differs. A later type check caught an overly broad memo type. The fixture now declares its validated shape. Tested missing, altered, foreign, stale and future evidence, untrusted reviewers, duplicate delivery, missing history, another rollback and damaged checkpoint or app files.

**Final regression.** The combined run of 33 Redstone cases and 10 existing supplier resolution cases passed. All 1,124 tests in the full suite passed. Repeated the five-process staff exercise and the original five-process rollback test. Both passed. Changed-file lint, project type checking, the separate rehearsal type check and 43 documentation links passed. No production application or interface change required a new build.

**Limits and recovery.** The independent reviewer and supplier are simulated. The checkpoint and decision history are separate folders on one computer. Preserve original files and keep the hold when evidence is unavailable. A spent decision cannot reopen if the final status disappears. Recovery from an interruption between consumption and confirmation, production authorization, concurrent machines and simultaneous loss of independent records remain unverified. The proposed next exercise requires a second reviewer and fresh evidence after interruption.

## Redstone rollback and staff hold

**December 22, 2026 · Revision 2026-12-22.4 · P0.0b / B2 / G1.** Windows, Node 24.22.1. Fictional YLS records and isolated local Next.js processes only. Changes cover the test harness and development records. No public routes, provider calls, transactions, trial, pilot access, deployment or Git actions.

**Failure reproduced.** The [earlier exercise](#redstone-backup-restore-and-economy-reminders) assumed that acceptance survived. Restoring the original app and the authentic unused permission together let a repeat delivery return `recorded` for the second time. The first regression test failed because it expected a staff hold. No real credit or payment was involved.

**Change.** The [checkpoint](yls-batching.md#redstone-rollback-checkpoint) stays outside both backups. It binds the case, original settlement, charge and expected receipt. It consumes its permission before the first acceptance. An earlier acceptance record beside a posted checkpoint forces a persistent staff hold. Staff cannot use an ordinary replay to clear it.

**Evidence.** The [restart rehearsal](../scripts/verify-redstone-rollback.ts) recorded the $6.08 memo once against the $512.84 invoice. Supplier cost before rollback was $506.76. Customer charges stayed $125, $200 and $270. Restored both pre-credit copies byte for byte. The surviving checkpoint still showed the posting. Four separate fresh processes attempted a read, a credit, the original invoice and the credit again. Each returned `REDSTONE_CREDIT_REVIEW_REQUIRED`. Neither the restored data nor the backups changed. No second posting occurred. The app withheld the disputed balance.

**Focused checks.** All 21 Redstone credit tests passed, including eight [rollback cases](../tests/reconciliation/redstone-credit-rollback.test.ts). Covered invoice or credit as the first event, missing or conflicting evidence, interrupted reservation, returning newer files, a lost hold marker, unauthorized access and the earlier app-only restore. Lint passed for the five TypeScript files. The full project type check and separate test and script check passed.

**Regression checks.** All 1,112 tests passed. Repeated the five-process exercise and the four-process app-only restore. The latter recovered the $506.76 balance with one late credit and no new posting. The local link check initially treated a same-page reference as a directory. Corrected the checker and verified all 39 links and section references. The changes affect only rehearsal code and documentation. Production bundling and the public interface were unchanged.

**Limits and recovery.** Keep the disputed records for staff. This simulation provides no override. All stores share one computer. A consistent rollback of all three stores, concurrent machines and production storage remain unverified. Next, rehearse staff resolution against fresh fictional supplier evidence with a single-use decision and no new credit.

## Redstone backup restore and Economy reminders

**December 22, 2026 · Revision 2026-12-22.3 · P0.0b / B2 / G1.** Local Windows, Node 24.22.1. Only fictional customers, lists, statements and approvals. The pilot stayed closed. No provider calls, trial, messages, spending, actual charges or refunds, printer actions, public pricing changes, deployment or Git actions.

**Backup evidence.** The [restore exercise](yls-batching.md#restore-before-the-redstone-credit) copied the original two files before credit acceptance. A first isolated Next.js process recorded one $6.08 adjustment to C. The independent directory consumed the permission and kept the receipt. Restoring the original two app files removed both local adjustment records. A second process read the $506.76 adjusted cost before receiving any new documents. A third process treated a normal credit delivery as a replay. A fourth replayed the invoice plus two further credit copies. All restored files, the backup and the independent record remained byte-identical. The separate ordinary restart exercise also passed.

**Accounting.** The original $512.84 invoice already included B’s $1.27 postage credit. Accepted postage stayed $410.82. Customer charges stayed $125, $200 and $270. The group contribution remained $88.24 after the late adjustment, including C’s $8.16 loss. No additional credit posted. In separate cases, missing or conflicting independent evidence, altered memos, foreign records, incomplete files, stale permissions and unverified access blocked review or posting.

**Updated business rule.** Rob superseded the waiting stop in .2. The configurable seventh-business-day check-in leaves matching active without a response. The [local dashboard](yls-batching.md#customer-terms-for-the-simulation) keeps upgrade and cancellation options available. Recording a free continuation preserves the original reminder calendar. The rehearsal shows only the current reminder after skipped weeks. Simulated event history remains in memory. A recorded match or exit stops reminders and prevents conflicting stale choices. Waiting never extends a payment authorization.

**Browser checks.** The initial reload timed out and a temporary access check hid the controls. After rechecking access the built-in browser showed the private checkout and order status at desktop and 390-pixel widths. Verified one December 30 notice, January 4 staff alert, January 5 check-in and January 12 and 19 reminders. January 13 added no duplicate. A 150-piece order matched a 500-piece companion. Only the customer's 150 pieces appeared in the customer status. No new reminder appeared on February 2. Separate runs verified continued waiting, the single confirmed Priority fee and the full simulated refund. No browser console errors or warnings appeared during the completed checks. Stopped the preview.

**100-postcard exercise.** [Daily clock, limits and totals](yls-batching.md#one-hundred-postcards-without-a-reply). Four scenarios exercised both classes, a 504-hour wait, two weekly reminders, late matches and payment and proof holds. A projected mailing 24 hours and one minute after validation initially failed both list checks. Preserved that failure as an expected hold and supplied fresh fictional validation for the qualifying case. Unverified postal targets still require independent evidence. The first interface check also exposed a previous companion carrying over to a changed order. Resetting the companion on revision fixed that case.

**Verification.** All 126 focused tests and all 1,104 tests in the full suite passed. Changed-file lint, both project type checks and the separate TypeScript check for the tests and rehearsal scripts passed. The offline build generated 114 pages and retained two existing Edge Runtime warnings about `process.versions`. A search of 233 browser files found none of the selected private rehearsal markers. All 34 local links and section references checked in the updated work package resolved.

**Limits and recovery.** The independent receipt uses a separate folder on the same local computer. The test assumes the receipt survives the app restore. Retain conflicting evidence for staff review. Never reconstruct a missing permission from the invoice or automatically post a second credit. A simultaneous rollback of both stores, concurrent machines, persistent notification history, real printer eligibility and any production decisions remain unverified. The next recommended exercise rolls back both the app and the receipt and checks a separately retained record before allowing any credit.

## Late Redstone credit and Economy decisions

**December 22, 2026 · Revision 2026-12-22.2 · P0.0b / B2 / G1.** Local Windows, Node 24.22.1. Fictional data only. The pilot stayed closed. No customer access, public pricing changes, messages, payments, refunds, supplier requests, AccuZIP testing month, Git actions or deployment.

**Late adjustment.** A fictional March 3 memo reversed C’s $6.08 charge on the February 8 combined invoice. [The ledger and repeat instructions](yls-batching.md#late-credit-and-restart) show $512.84 original supplier cost, $506.76 after adjustment, and $88.24 total contribution before other expenses. C still lost $8.16. Postage stayed $410.82. The original $1.27 postage credit stayed on B. Customer amounts stayed $125, $200 and $270.

**Restart evidence.** Three isolated local Next.js processes ran in sequence. Read the saved adjustment before replay, then replayed the original structured invoice and delivered the same memo twice more. A second restart read the result with no new input. The four saved files remained byte-identical after replay. Only one late adjustment appeared. All three customer views were unchanged. Tests held incorrect amounts, changed IDs, wrong segments, stale or foreign invoices and partial or damaged files. Unverified staff access and production mode were denied.

**Economy.** The [seven-day simulation](yls-batching.md#customer-terms-for-the-simulation) supersedes the five-day review. The December 24 example skips weekends and two holidays. On December 30–31 the customer sees a waiting notice. On January 4 staff see Rob’s alert. On January 5 a new companion cannot restart matching. A missing or reversed deadline also blocks matching. No response keeps the order paused. The renewal example counts a fresh window starting the next working day. Waiting again on January 5 gives a January 14 decision.

**Safety checks.** Priority shows a new feasible date before consent. Require the exact fee, a valid separate payment confirmation and the same feasible deadline. A missing receipt, wrong amount or expired hold pauses the payment for review. Replays cannot add a second fee. A changed cutoff holds an unconfirmed upgrade. Once captured, a missed release cutoff does not erase the fee. The simulation requires current proof approval before the four-hour cutoff and capture before expiry. Record individual processing only after a verified administrator waives the fee on a profitable example. Manual supplier gates stay closed.

**Rendered checks.** The private preview initially timed out. After restarting the isolated loopback preview and allowing compilation to finish, the built-in browser verified desktop and 390-pixel views. A temporary failed access check hid the controls until a fresh check passed. Verified the notification, all three choices, a single simulated Priority fee with January 7 mailing, the $187.50 fictional cancellation and private $17.50 waiver estimate. After a narrow-screen adjustment the Priority date stayed together. No console errors or warnings were observed during the successful checks. Stopped the preview.

**Verification.** Passed 107 focused cases, 1,085 full Mocha tests, the separate fictional PDF check and the three-process restart exercise. Independent arithmetic confirmed the adjusted contribution of 14.83%. A temporary type mismatch during integration exposed the missing fee amount in the confirmation contract. The final action and handler both require it. Changed-file lint, isolated test types and both application type checks passed. The offline build used placeholder settings and mocked fonts. It generated 114 pages with two existing Edge Runtime warnings about `process.versions`. None of the selected private rehearsal labels or test identifiers appeared in 233 browser chunks.

**Limits and recovery.** This tests a structured invoice replay and one separate memo in disposable local storage. Missing or conflicting evidence requires review. Preserve the original records and start a fresh test in a separate directory. The dashboard uses fictional staff access and in-memory Economy decisions. Exit or reset the preview to discard those examples. No persistent approval, notification delivery or live pricing behavior is implied. Verify printer rules, lead times, capacity, cutoffs and customer terms separately. The next proposed test restores a backup from before the Redstone credit and compares an independent acceptance record before allowing a repeat.

## Combined Redstone invoice simulation

**December 22, 2026 · Revision 2026-12-22.1 · P0.0b / B2 / G1.** Local Windows, Node 24.22.1. Only tests and documentation changed. The pilot stayed closed. No real records, provider activity, messages, spending, trial, Git changes, deployment or checkout changes.

**Outcome.** The [allocation table and repeat instructions](yls-batching.md#combined-invoice-rehearsal) show 501 fictional Yellow Letters across three separate customer orders. Combined invoice gross was $514.11. The $1.27 credit reversed B’s postage error once. Net cost was $512.84, including $410.82 accepted postage. Revenue of $595 included one $50 guarantee fee. The group contributed $82.16 (13.81%) before costs outside this invoice. C lost $14.24. A separate arithmetic check agreed with all three allocations. Printing and handling split by piece count with a deterministic remainder rule. This assumption applies only to this exercise.

**Checks.** The existing planner, quote rules, customer status, PDF reader and postage matcher ran against new in-memory evidence. The PDF test read an invoice, statement and receipt with the same filename. Resends added nothing. A conflicting copy or missing receipt blocked allocation. Tests also held altered order mappings, missing approvals, misdirected credits, revised totals and duplicate charges. Reversing order preserved rounding. Denied simulated staff returned no details. Each customer saw only their own approved amount, quantity, reference, status and tracking.

**Verification.** All 85 focused cases and all 1,056 Mocha tests passed. The standalone PDF exercise, changed-file lint, isolated test types and full application type check passed. A separate production-mode check denied both simulated views. No failed checks remained.

**Limits and recovery.** Recompute from the complete packet or hold it for review. The independent segment breakdown and charges are fictional. Actual supplier allocation rules, mixed postage rates, later credit memos, persistent replay protection and signed-in access to a combined invoice view remain unverified. No browser or build change was required for these test-only files. Next proposed test covers a later supplier credit and a repeated original invoice after a simulated restart.

## Fictional postage PDFs and YLS batching

**December 21, 2026 · Revision 2026-12-21.17 · P0.0b / B2 / B3 / G1.** Windows, Node 24.22.1. Local fictional exercises only. No real customer or supplier files, provider requests, trial, messages, payments, public price changes, printer submission, production approval or deployment. The pilot stays closed.

**PDF intake.** The [reader and instructions](postage-reconciliation.md#read-fictional-pdfs) cover training invoices, statements and postal acceptance receipts. Verified all 16 PDF records against the independent sample, including a two-page statement, invoice correction, one exact replay and a credit. Two jobs matched for 1,400 pieces and $794.12. The $1.25 difference, stale invoice and missing acceptance stayed open. Eleven bad inputs held the selection. They included a blank page, obscured text, missing page, bad numbering, repeated or missing fields, misread digits, wrong sum, truncation, a non-PDF and mixed JSON. Changed content under the same filename produced a dispute. Only the unaffected job counted. Rendered examples of all three types for visual inspection.

**Batching.** [Staff rehearsal](yls-batching.md) separates YLS grouping from Standard-only Redstone co-mingling. Verified compatible small and large orders, incompatibility, held proofs, payment confirmation, separate written and portal approval, private status and tracking, costs, losses, restricted settings, cutoffs, closures and daylight changes. Rob approved staff review after five business days for unmatched Economy. It remains free and unscheduled. The alert cannot message, submit, collect or release. No maximum wait is approved. The calendar and printer lead time are fictional.

**Presort.** The previous private path allowed the caller to construct a qualification object. [Automatic local review](postage-estimate-review.md#automatic-presort-review) now requires independent in-memory evidence for an approved job and validated list. Checked both ZIP distributions, shared ZIPs, invalid and duplicate rows, exclusions crossing 199/200, 249/250 and 499/500, aliases, service changes, unsupported rules, expiry, copies, conflicting decisions and isolation. A separate adversarial check swapped recipient ZIP assignments without changing group totals. The old record lost eligibility. An injected historical price was held and production mode returned no details. At 500 First Class 4 × 6 pieces, private print plus postage was $392.50 without qualification and $315 with it. No added margin or customer price change.

**Rendered review.** The built-in browser used the isolated preview at 127.0.0.1:3010 with simulated staff authorization. Verified full PDF selection, review with no stale totals on an ambiguous fourth file, then recovery to one match at $518.60. Checked desktop and 390-pixel layout. The preview loaded after an initial navigation timeout. No errors or warnings appeared in the inspected console. Verified a 150-piece Economy wait and fifth-day flag. A compatible 500-piece companion removed the alert. The customer preview showed only 150 pieces. Forever plus isolated tracking cost $50 once at 249 and $0 at 250. A late guarantee raised a warning. Automated checks cover authorization loss and status transitions. Stopped the preview. No live sign-in or real staff notification was tested.

**Checks and corrections.** The first isolated test type check found a partial PDF reader mock and an incompatible CommonJS setting for the browser worker. Typed the mock and checked the affected tests in ES module mode. Mocha still runs with its normal configuration. The first full suite passed 1,047 cases. The first offline build passed but the local admin route's browser bundle still included the private rate calculator. No training records appeared in the browser chunks. Added explicit production guards to the dashboard and calculation, then verified 106 focused cases, changed-file lint and isolated types.

**Final regression.** Both application type checks and all 1,048 Mocha cases passed. The offline build used placeholders and mocked fonts. It generated 114 pages with the two existing Edge Runtime warnings for `process.versions`. A search across 233 browser chunks found no training job references, presort decision markers, private calculator labels or batching preview text. The fictional references remained in one server bundle. The development-only local access checks remain in place.

**Recovery and limits.** Exit the view to clear imports, temporary rules and examples. Rebuild qualification from the approved revision. Keep unclear selections, incomplete mappings and missing decisions on hold. No OCR, real document layout acceptance, independent Redstone verification or lasting settings. Confirm combined job support, per-order allocations, postal terms, letter minimums, lead time, capacity and cutoffs before live decisions. Next local proposal is to reconcile a combined fictional supplier statement and invoice to separate private customer orders, including credits and rounding.

## Private postage reconciliation

**December 21, 2026 · Revision 2026-12-21.16 · P0.0b / B2 / G1.** Windows, Node 24.22.1, local Next.js preview on 127.0.0.1:3010. Fictional records only. No supplier or financial operations, customer access, trial, hosted changes or deployment.

**Result.** Added [Postage](postage-reconciliation.md) to the staff reconciliation dashboard. Five independently defined prebilling cases exercise order identity, document versions, counts, service, dates, rate periods, preparation, gross rate bands, discounts, net postage credits and separate USPS acceptance. Two jobs match for 1,400 pieces and $794.12. A $1.25 variance, absent receipt and stale revision stay out. One receipt replay and one earlier invoice version add nothing. This does not establish a supplier rate, true mailing, real forecast result or payment authority.

**Access and recovery.** The read-only route checks local origin, platform roles, identity and the deferred backup. The server supplies one fixed training batch. The browser parses replacement JSON arrays in memory and discards them on failure or exit. Reused the credit panel's authorization checks for postage. A second check precedes display. Failed or stale responses clear private details. Reopen with fresh access or restore the fictional sample. No retention, database migration or provider connection.

**Review.** Corrected an overly broad status type found by TypeScript. Adversarial review identified cross-job claims and the risk of an average masking an incorrect gross rate. Added checks for both, including a separate guard on unfamiliar discounts. An initial isolated preview timed out. The restarted local preview loaded after compilation. The built-in browser verified desktop and 390-pixel layouts, no horizontal overflow, open-job filtering, expansion, missing receipts, actual two-file and three-file selection, reset and navigation away. No console errors or warnings appeared in the inspected view. Simulated staff handled the browser exercise. Route tests separately simulate both platform roles, denials, backup exclusion and revocation.

**Checks.** Passed 66 focused cases, lint of all changed code, isolated test types and both application type checks. A full run overlapped a change to singular repeat wording and failed at the label assertion. All 1,008 tests passed on the final files with the original time limits. The offline build used placeholder configuration and a mock font. It generated 114 pages with the two existing Edge Runtime warnings for `process.versions`. Sample references appeared in one server bundle and none of 232 browser chunks. Verified document links and stopped the preview. No real login, PDF extraction, live pricing or independent supplier acceptance tested.

**Next.** Test fictional PDF extraction and keep ambiguous documents on hold. Preserve the closed pilot and separate authorization for any real data intake.

## Regular login and postage review

**December 21, 2026 · Revision 2026-12-21.15 · P0.4 / G1, P0.0b / B1–B3 and P0.5–P0.9 / B5–B6.** Windows, local Next.js on 3010, Supabase on 42440, Chrome and offline simulations. No production or supplier testing.

**Regular YLS sign-in.** The native browser already had login state. The exercise refused to reuse that session. [Chrome checks](credit-history-revocation.md#regular-yls-login) used separate disposable admin, super_admin and ordinary accounts. Staff saw six fictional events, logout returned three 401s and the ordinary user received three 403s. Four measured component restores showed zero stale history on return or first frame. The actual dashboard redirected in both directions of interest after clearing cached navigation. Cache eviction on the final rerun produced fresh denials, counted separately.

**Findings and recovery.** The root dialog retained the previous sign-in values. The new regression reproduced this before correction. Clear form state when dismissed, signed out or leaving the page. The original in-app Back path reused staff navigation while denying all statement details. Refresh cached routes at sign-out. A rejected test login was discarded and the affected fixtures removed. The harness checks same-origin pairing and exact fixture identity. No server-side login substitution. Verified removal of each disposable account and profile, a zero matching auth count and a free port. Browser diagnostics included intermittent tab timeouts, a listener warning, smooth-scroll warnings and an initial placeholder font fetch failure. No live login or deployment was tested. Stop the local exercise on any identity mismatch.

**Supplier guidance.** [Corrected postage and print rates](../dev-docs/redstone-requirements.md#postage-reconciliation) supersede the spreadsheet comparison and the earlier $0.74 small-card figure for planning. The 100# quotes apply equally to 4/4, 4/1 and 1/1. Keep the $50 print floor separate below 250. Graphics is preparing A6/A7 templates. Both remain unqualified. Travis reports a free default test environment with a separate production switch, programmatic proof retrieval, approval, denial with notes and order release. Keep manual written and portal approval. Confirm timeouts, order number mapping, callbacks for the exact revision, hold and release effects and supplier payment. No duplicate request. Eric’s latest elective month, fees, exception and renewal rules are in the roadmap. The free period remains inactive.

**Postage.** [Anonymized findings and method](postage-estimate-review.md) cover scoped fictional ZIP+4 grouping, eligibility and private upper budgets. All 20 local distribution, estimate and integration cases passed before invoice review. Two more checks exercised comparison arithmetic and absent evidence. Read-only YLS Gmail review covered the twelve original invoices and additional attachments. Of 48 copies, no complete match established final mailed counts, rate period, approved service qualification and final net postage together. The 11-job conditional card comparison is an illustration only. Actual ZIP+4 distribution remains unverified. Do not tune prices on this sample. Discard stale calculations and hold mismatches for review.

**Checks.** The new isolated login test first exceeded its cold-start time allowance. A dedicated process now has an explicit startup budget. The assertions are unchanged. Corrected two input types in the test. Passed all 27 focused access tests, 22 postage tests, changed-file ESLint, isolated TypeScript checks, both application type checks and all 991 Mocha tests. The offline Next.js 15.5.14 build generated 114 pages using a mock font and placeholder configuration. Two existing Edge Runtime warnings about `process.versions` remain. No deployment. Next, match one documented eligibility decision and approved quantity to a final mailing count and final net postage in the same rate period.

## December 21 supplier simulations

**December 21, 2026 · P0.4 / P1.1 / P0.7–P0.9 · Revision 2026-12-21.14**

Windows, Node 24.22.1, YLS working files and fictional data only.
Rob relayed responses from Eric and Travis. The responses describe
supplier behavior. No invoice, supplier session, approval or order
was independently verified.

- **AccuZIP.** [Six monthly exercises](../tests/orders/accuzip-monthly-evidence.test.ts)
  and existing pricing and evidence checks passed, 20 in all. The
  fictional subtotal matched the supplier example. Keep the header
  definition, equality at half, ambiguous downloads, rounding and
  additional quote fees [under review](accuzip-integration.md#written-requirements-and-simulation-gaps).
  The testing month remains off. Commercial details stay private.
- **PAF.** Three new checks first exposed the 30-day fixture and
  expired-only prompt. The [rehearsal](paf-v1.md#renewal-rehearsal)
  now holds linked scopes through renewed approval, keeps the ID,
  rejects old decisions and exercises a fresh 365-day term. A disconnected
  workspace remains revoked. The simulated renewal and staff check share
  a timestamp. Use verified effective dates before connected use.
  The isolated dashboard on port 3010 showed the hold and a new expiry
  after simulated approval. Reload preserved it. Confirmation and
  cancellation fit desktop and phone widths without horizontal overflow.
  A text wait matched a hidden filter option. Direct inspection of the
  visible row verified the status. No dashboard console errors appeared.
  The local preview and disposable database stopped.
- **Redstone.** Four of five new notification tests failed before the
  change. All 42 focused proof checks passed after the
  [form and revision exercise](../dev-docs/redstone-proof-review.md#fictional-notification-exercise).
  No link was fetched. A form with ambiguous mapping, missing bytes or an
  old key cannot authorize approval. The [supplier response](../dev-docs/redstone-requirements.md#december-21-api-reply)
  leaves timeout lookup, precise encoding, matching samples, cost,
  authorization and release effects unresolved. Keep manual decisions
  separate from confirmed customer capture and supplier payment.

The final PAF and dispatch group passed all 41 checks. The full YLS
suite passed 968 tests. Focused counts overlap the full suite. The
updated simulations have not been rerun in the Tessaras checkout.
All nine changed code and test files passed lint and a focused type
check. The full application and UI type checks passed. The offline build
used inert provider settings and a simulated font response. It generated
114 pages with the same two Edge Runtime warnings for `process.versions`.

**Recovery.** Hold unresolved costs, lapsed permissions and uncertain
orders. Reconcile the original submission and current evidence before
any further decision. No trial, pilot access, deployment, supplier
message, order, payment or live approval.

## Credit history after an account switch

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.13**

Windows, Node 24.22.1, local YLS Supabase on 42440 and isolated runner
on 3010. Only test support and documentation changed. See the
[browser evidence and repeat steps](credit-history-revocation.md#staff-to-non-staff-account-switch).

After each staff sign-out the credit route returned 401. A different
authenticated user then received the exact staff-only 403 on all three
reads before and after navigation. Both roles stayed unchanged. Four
fresh dashboard requests redirected. Four cached restores of the actual
credit component showed no old details, including on the first frame.
Two reloads also denied access. Chrome discarded the first test page,
so we repeated that account pair. The Chrome console included three
message-channel closure errors of uncertain origin. The access responses
and document counters were recorded independently. The built-in browser
reported no dashboard console errors.

All 87 reconciliation tests passed, including the 24 focused cases.
Both changed test files passed lint. The isolated shell could not reach
the runner on its first check. All 13 entry checks passed with local
access. The runner verified removal of ten disposable accounts and their
profiles across five runs. The final independent account count was zero.
Port 3010 was free. The regular sign-in interface and hosting were not tested.

Keep details hidden on uncertain identity or failed access checks.
Stop the runner and verify cleanup before retrying. The pilot stayed
closed. No spending, trial, supplier access or deployment.

## Credit history after sign-out

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.12**

Windows, Node 24.22.1, YLS working files over `957c4a9`, local
Supabase on 42440 and an isolated test server on 3010. See the
[Back and Forward exercise](credit-history-revocation.md#sign-out-and-browser-history).
A new regression test found a pending React update could leave details
in the document when the browser froze it. The [credit view](../components/admin/reconciliation/credit-timeline.tsx)
now removes history synchronously on page hide or loss of visibility.
Restoration requires a new access check. A late success cannot overrule denial.

The administrator and super administrator signed out in the other tab
without a role change. Four fresh dashboard requests returned 404 in
the built-in browser. Chrome initially discarded cached pages. Reusing
one previously authorized credit document per role produced four confirmed
cache restores. Each showed no credit details on its first frame and
received a fresh 401.
The cache exercise used the real component and route inside an isolated
shell. No production session or login interface was exercised.

One cold load exceeded the browser wait. A separate stalled pre-display
check kept history hidden. Chrome reported extension disconnects.
The runner removed all six accounts and profiles. Verified zero remaining
test users and stopped the server. All 24 focused tests, 12 entry checks,
five-file lint, application, UI and test type checks passed. The offline
build generated 114 pages with the existing Edge Runtime warnings.
The initial full run passed 952 tests. The designer preview exceeded
15 seconds. It passed alone in 3.216 seconds with the limit unchanged.
All 953 tests passed on the full rerun, including the preview in 3.487 seconds.
On any failed verification keep credit details hidden. No payments,
supplier actions, pilot activation, AccuZIP testing month or deployment.

## Two-tab credit history revocation

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.11**

Windows, Node 24.22.1, local YLS working files over `957c4a9`, local
Supabase on 42440 and an isolated Next server on 3010. Only the
[test runner](../tests/reconciliation/verify-staff-revocation.mjs) and
documentation changed. [Browser evidence and repeat procedure](credit-history-revocation.md#two-tab-exercise)
cover two active views and actual visibility changes in Chrome.

Both visible views cleared within 512 ms. With one hidden tab, the
foreground cleared within 189 ms for a super administrator and 93 ms
for an administrator. Every hidden view had already discarded the six
events. Eight returns showed no stale content, including the first
animation frame. Each return and Reload denied access. An earlier
permission check stalled before revocation and safely hid the data.
We excluded that timing and repeated with a fresh account.

Direct Chrome pairing initially returned 403. A static start link allowed
same-origin navigation without relaxing the protected routes. Six entry
checks, 22 focused tests, syntax and lint passed. Chrome logged extension
disconnects and message-channel errors during navigation. The measured
denials were verified independently. All four test accounts and profiles
were removed. The server stopped. No application build, hosted changes,
customer data, provider requests, spending, trial or pilot activation.
On uncertainty keep history hidden and recheck the role before reloading.

## Signed-in credit history revocation

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.10**

Windows, Node 24.22.1, local YLS working files over `957c4a9`. The
[browser exercise](credit-history-revocation.md) used real local Supabase
sign-in and role checks, isolated YLS dashboard components and fictional
history. The original page still displayed six events 7.45 seconds after
revocation. The updated view checks permission before showing a response
and while history is visible. Both staff roles remained signed in. The
final browser checks cleared all six events within 138 ms on desktop and
280 ms at phone width without user interaction. Both reloads and independent
reads failed closed. These measurements are local observations.

During setup the local auth service rejected an overlong generated
password. A shorter random test credential worked. A slow first page
compilation exceeded a browser wait. The page then loaded normally.
The runner verified removal of every disposable identity and profile.
A separate local count found zero remaining test accounts. No shared
login, hosted permission, billing, supplier contact or release changed.

All 22 focused tests and 951 YLS tests passed, as did application, UI
and test types, seven-file lint and 28 local link checks. The offline
build generated 114 pages with two existing Edge Runtime warnings about
`process.versions`. See [checks and recovery](credit-history-revocation.md#verification).
Keep unverified history hidden and reload only after checking the staff role.

## Redstone and postage evidence

**December 21, 2026 · B1, B2, B5, B6 / P0.0b, P0.6–P0.9 · Revision 2026-12-21.10**

Requirements review of the [December 21 supplier reply](../dev-docs/redstone-requirements.md#postcard-pricing-evidence),
Rob’s cost clarification and [YLS Data tables](../dev-docs/redstone-requirements.md#postage-reconciliation).
The current local [private estimator](../lib/orders/postcard-costs.ts)
has the four quoted print inputs. This review changed no prices, service
eligibility, checkout, proof automation or release controls.

- **Print.** Marquis quoted 100# gloss or dull at $0.135 for 4 × 6
  (including the 4.25 × 6 invoice label), $0.145 for 5 × 7, $0.155
  for 6 × 9 and $0.170 for 6 × 11. Rob confirmed these exclude postage.
  The $50 print floor below 250 replaces the older postcard minimum.
  Never add $50 to print or stack historical gloss charges. Confirm
  aggregation, color sides, setup, finishing, credits, fees and discounts.
- **Postage.** Profit/Loss Breakdown S35:T42 shows $0.65 First Class
  for 1–199 even on Standard requests. From 200, First Class is $0.50
  through 6 × 9 and $0.71 above it. Standard is $0.47. S2:T9 is for
  letters only. The size formulas and private estimates change at 250
  and use other rates. Leave them separate pending Rob’s decision.
  Require fictional tests at 199/200/249/250, including size, class,
  alias, exclusions, rounding and duplicate costs. These checks remain open.
- **Envelopes.** The [four-inch description and illustration](../dev-docs/redstone-requirements.md#invitation-envelope-guidance)
  do not establish a square, offsets, safe area, bleed, flap limits or
  barcode clearance. Both sizes need marked templates and merged proofs.
- **Release.** The [supplier footer](../dev-docs/redstone-proof-review.md#supplier-approval-and-revision-checks)
  requires written approval by email. Retain separate portal approval,
  customer proof approval and successful capture. Keep production manual.
  Await Travis on nonbillable testing, timeout lookup, matching notification,
  current revision, mandatory hold and decision equivalence. Never retry
  or switch channels on uncertainty. Limited administration on December
  24 and 31 and closures December 25 and January 1 may delay reviews.

## Delayed transfer receipts

**December 21, 2026 · P0.4 / P1.7 · Revision 2026-12-21.9**

Windows, Node 24.22.1, local YLS working files. The [test-only receiver](../lib/orders/transfer-receiver.ts)
now verifies the independent signature, both staff decisions and the
original completed job before reporting a delayed result. The
[rehearsal and limits](validation-recovery-approval.md#delayed-independent-transfer-receipts)
describe the supervisor, trust assumptions and repeat procedure.

The first authority run passed 15 cases and failed four because the
previous release rejected the new receipt commitment. The updated
checks require the same commitment in both signed decisions. The
independent witness uses a separate key. Unknown, partial and cost-only
outcomes never qualify. Missing evidence, changed costs, a modified
selection or a later transaction also deny status on an open worker.

The focused run passed all 127 transfer checks, including 25 new cases.
The [restart test](../tests/orders/transfer-receipt-workflow.test.ts)
started three separate YLS receiver processes. The first returned
the original receipt twice. It denied all seven processing steps,
offers and cancellations. The second could not reuse the release.
The third verified a fresh approval and reported the original receipt.
One reservation, one processing claim, one download claim and one
settlement remained. Journal, checkpoint and witness bytes matched.
The budget, customer fee and customer credit remained unchanged.

The initial default suite passed 947 tests. Lint identified a test
helper name that looked like a React hook. After renaming it and adding
checks for in-session changes and reviewer independence, all eight
changed TypeScript files passed ESLint and a strict test-code check.
The full application type check passed separately. The isolated build
generated all 114 pages using local cached fonts and inert service
settings. The existing Supabase Edge Runtime warnings remain. The
default suite passed all 951 tests on rerun. The four additional
tests covered a separate change to credit history access checks.

**Joint test.** An initial run reached the first replay. Its next
synthetic generation was missing from the test assertions. The
Tessaras supervisor corrected the scenario and required signed
confirmation before publication. The subsequent run used 12 fresh
supervisor processes and refused six attempts before extraction.
Independent evidence resolved generation 3. Two fresh replays preserved
the same four counts of one. The coordinator verified unchanged source
hashes for 39 files across the two applications during that run.

**Recovery.** Preserve the hold on any mismatch. Never reconstruct a
missing result from a payment or retry a job to discover its status.
The physical host and independent supervisor remain trusted for local
tests. No pilot, provider access, trial, spending or deployment.

**Next proposed check.** Interrupt the supervisor after verifying the
receipt but before publication. Require fresh evidence before resuming.

## Staff credit recovery timelines

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.8**

Windows, Node 24.22.1, YLS local working files at `957c4a9` and the
coordinated Tessaras simulation. See [read-only history](accuzip-integration.md#credit-recovery-timeline)
and the [interrupted credit rehearsal](#interrupted-credit-confirmation).

The two views identify SIM-CN-001, SIM-003, SIM-EVIDENCE-001 and its
replacement SIM-EVIDENCE-002. They distinguish the first approval, verified
interruption, fresh review and confirmation. One $1.00 supplier credit
remains posted, the customer adjustment is zero and T2 stays on hold.
No viewing action can post a credit or repeat a submission.

The [YLS endpoint](../app/api/admin/reconciliation/credit-recovery/route.ts)
checks local scope and current administrator access before reading. It
returns only display fields with private, uncached responses. The
[exercise](../tests/reconciliation/credit-timeline.test.ts) projects an
observed test worker interruption, recheck, independent approval and
receipt. The local dashboard uses a fixed fictional example and illustrative
UTC times. It never reads the staff approval store. A malformed empty list
initially raised a validation error unexpectedly. Empty, reordered, private
or inconsistent records now fail safely.

The built-in browser initially timed out on the isolated preview. After
restarting that preview on loopback, desktop (1280 px) and phone (390 px)
showed all six events without horizontal scrolling. Keyboard selection
and reload worked. The preview returned HTTP 200 for the page and reads.
No browser warnings or errors appeared. The preview used a simulated
reviewer. YLS role checks used test identities, without a signed-in
Supabase session. The route rejected unauthorized users, revoked access,
deferred backup access, remote requests and attempted writes.

**Tessaras.** Its local reader checks a signed exercise for the active
workspace. The coordinated run passed 116 focused checks and four
PostgreSQL checks. The first browser run exposed a conflict with the
site-wide referrer policy. The staff endpoint now has the stricter
policy. All 28 Chromium checks passed on rerun, including 12 timeline
checks. Desktop (1440 px) and phone (390 px) showed all six milestones
and the separate T2 hold. Altered records and a revoked session hid the
history. All 18 reservations in the timeline workspace remained on hold,
with zero staff decisions. No transfer entered the queue.
Tessaras also reported a successful local build, type check and lint.
Its full suite passed 3,465 tests with 119 skipped and no failures.
The separate focused, database and browser counts overlap other runs.
Neither application verified real staff identities or live supplier behavior.

**YLS verification.** All 74 focused proof and reconciliation tests
passed. Full and UI TypeScript checks, a separate test-code type check
and changed-file lint passed after correcting test buffer types and an
unused timestamp. The first build launcher had a Windows path error.
With the path corrected, the isolated build generated 114 pages using
an offline font substitute and fictional service settings. Existing
Edge Runtime warnings remain. This does not verify hosted behavior.
The first broad run passed 917 tests. One existing interruption test
exceeded 15 seconds under load. It passed alone in 4.4 seconds after
the builds finished. No timeout was changed. The final full run passed
all 922 tests, including that interruption test in 3.2 seconds.

**Recovery.** Hide unverified details and recheck staff access.
Preserve the independent records for review. Never reconstruct an approval
from the timeline. All results here are local. No trial, supplier action,
deployment, spending or pilot access was enabled.

## Fictional proof revisions

**December 21, 2026 · P0.7–P0.9 / B5 / B6 · Revision 2026-12-21.8**

Windows, Node 24.22.1, local YLS working files at `957c4a9`. The
[four rendered revisions](../tests/fulfillment/fictional-proof-revisions.mjs)
passed through file admission, comparison against the pinned customer PDF
and independent expected merge, and separate simulated decisions.

| Revision | Result |
| --- | --- |
| 1 | Detected shifted line spacing, disclosure color, QR movement, postage and barcode movement, and a missing recipient field. |
| 2 | Color, QR, postage and recipient data were corrected. Spacing and barcode still differed. A changed photo was new. |
| 3 | Spacing and barcode were corrected. The photo still differed, the QR issue returned and a new stray mark appeared. |
| 4 | All issues cleared. The simulated owner still had to confirm two separate decisions. No release occurred. |

Two contaminated expected merges required manual review. The earlier
rendered regression also passed 13 altered cases and the correction and
approval sequence. Both exercises reported zero fetch calls. See the
[replay procedure and open supplier questions](../dev-docs/redstone-proof-review.md#fictional-revision-and-receipt-exercise).

The complete-set tests covered conflicting tenants, jobs and revisions,
repeat deliveries, identical filenames and lengths with changed bytes,
changed suffixes, repeated ZIP labels, missing slots, old keys and lost
responses. New registration withdraws a previous success immediately.
Missing pages cannot resolve prior issues. A receipt reused across jobs
in the same registry holds both. An unsupported product cannot qualify
via the 4 x 6 comparison. Customer capture, written proof approval and
portal order approval remain separate.

**Recovery.** Preserve the original decision and wait for its exact receipt.
Never retry blindly or switch channels. The exercise is in memory. It
does not prove restart safety, authentic supplier delivery, actual hold
behavior, production approval, postal compliance or letter geometry.

## Redstone invoice and approval review

**December 21, 2026 · P0.0b / P0.6–P0.9 / P2.3 · B1, B2, B5–B7 · Revision 2026-12-21.7**

Documentation review in the local worktree at `957c4a9`. Compared [12 invoices and earlier quotes](../dev-docs/redstone-requirements.md#postcard-pricing-evidence) with the private cost estimates. Rob confirmed that 4.25 × 6 is another label for 4 × 6. Preserve one product and the verified trim and bleed. Keep existing estimates pending a current rate schedule.

[Six proof examples](../dev-docs/redstone-proof-review.md#supplier-approval-and-revision-checks) show why names and sizes cannot identify the latest revision. Rob described the manual workflow. Freddie confirmed that portal approval alone did not satisfy written payment authorization. Reviewed email and metadata only. No visual matching, application changes, supplier decisions or live tests. The API guide required sign-in on recheck. Use the December 17 findings provisionally.

Rob sent [six follow-up questions](../dev-docs/redstone-requirements.md#outstanding-supplier-evidence) to Marquis and Travis. Reconcile their response against each open item. Hold uncertain actions and verify the original supplier receipt before any retry. Matt escalated Melissa compliance internally. No new licensing terms or pilot permission resulted.

## Interrupted credit confirmation

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.6**

Windows, Node 24.22.1, YLS working files at `957c4a9`. Local simulations
only. [Repeat instructions](accuzip-integration.md#interrupted-credit-confirmation)
· [YLS tests](../tests/reconciliation/credit-interruption.test.ts)
· [Joint runner](../scripts/verify-supplier-credit.ts).

An isolated reviewer exits after consuming a valid approval but before
confirming the existing supplier credit. The supervisor checks the exit
against that exact decision. A missing receipt or a busy first reviewer
cannot establish a stop. The new [fictional supplier evidence](../tests/reconciliation/credit-recheck.json)
supersedes the original evidence for the same SIM-CN-001. The second
reviewer uses a separate test authority. A successful recovery confirms
only the earlier posting. Neither approval can be used again.

**Fault found and corrected.** Restoring the first reviewer's directory
to its earlier state could make the original YLS approval usable again.
A regression test reproduced the failure. YLS now records the observed
interruption in a separate guard. The same test passed with the spent
record and supervisor observation both removed and again after their return.

YLS passed all 50 credit and rollover tests including 10 new cases.
They cover altered and expired evidence, a different case with the same
memo, a substituted reviewer, missing records, a second interruption,
the recovery deadline and the return of missing confirmation evidence.
The [two-process race](../scripts/verify-credit-review-race.ts) passed
separately for ordinary confirmation and recovery. Each pair produced
one winner, one refusal and zero extra credits. Both project type checks,
the separate test and driver type check and lint for all eight changed
TypeScript files passed.

Tessaras reported 152 focused checks, including 21 interruption cases.
Its disposable PostgreSQL database restarted during the interruption and
again after recovery. The payment reference, allowance, customer credits
and disputed job stayed unchanged. The test recorded no additional
submission, settlement or refund.

**Joint result.** The two projects used identical evidence files and
unchanged sources throughout 26 isolated Next.js launches and 14 staff
checks. The supervisors observed two separate reviewer exits. While
confirmation was pending, both apps required review after an ordinary
retry and a replay. Both refused the first reviewer, stale evidence and
the first approval. Each accepted one new decision, rejected reuse of
both approvals and returned `recorded: false` on both subsequent restarts.
The original acceptance and ledger files stayed unchanged. The same
$1 supplier credit left January at $2 net and the two months at $5
across five unique expenses. T2 remained held. The customer adjustment
and additional supplier expense were both zero.

The initial YLS suite passed 888 tests. A designer preview exceeded
15 seconds while the joint run was active. It passed alone in five
seconds with the same time limit. After the joint run finished, the
full suite passed all 889 tests in three minutes. No timeouts changed.

**Limits and recovery.** Preserve both versions of the supplier evidence,
the original posting, the observed stop and all approvals. Keep the job
on hold when the outcome is uncertain. A further interruption has no
automatic recovery. These local tests assume the independent guards
survive. Real identities, supplier evidence, operational deadlines and
off-machine storage still need separate verification. The pilot remains
closed. No supplier access, trial, spending, customer action or deployment.

**Next proposed check.** Show the interrupted and recovered states
in a read-only staff history in both local dashboards. Keep the
original approval, stop and new decision distinguishable without
exposing approval material or allowing another credit.

## Interrupted recovery reconciliation

**December 21, 2026 · P0.4 / P1.7 · Revision 2026-12-21.5**

Windows, Node 24.22.1, local YLS working files. See the [rehearsal and limits](validation-recovery-approval.md#interrupted-recovery-reconciliation).
The supervisor required independent review and a new release. The YLS
worker checked both signed records before startup and before each action.
Staff recovered a confirmed staged history and a proven unstarted case.
An uncertain launch stayed on hold. Replays retained one reservation,
one processing claim, one download claim and one settlement. The initial
joint test used 27 supervisor processes and denied 18 attempts.

All 102 focused YLS checks passed. The default suite passed 879 tests
twice, including those 102. Project and test type checks, changed-file
lint and documentation links passed. The isolated offline build generated
114 pages with the existing Supabase Edge Runtime warnings.

Preserve conflicting records and require independent review. Never
reset a used release. This exercise used fictional data and staff roles.
It made no supplier requests, trial changes or live financial actions.

## Staff resolution of the credit hold

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.4**

Windows, Node 24.22.1, YLS local working files at `957c4a9`. The
[joint rehearsal](accuzip-integration.md#staff-resolution-of-a-credit-hold)
uses the same [fictional evidence](../tests/reconciliation/credit-evidence.json)
in both apps. Each app checks its own original records and requires
independent approval to confirm the one existing supplier credit.
YLS uses a simulated staff session and an authenticated approval record.
Tessaras verifies a test reviewer signature. The five-minute approval
window is a simulation setting. It does not expire a completed decision.

**Problems found and corrected.** Tessaras now requires the original
memo and checkpoint even if the independent acceptance is intact.
In YLS, losing the confirmation could make the same approval usable
again. A new [regression case](../tests/reconciliation/credit-resolution.test.ts)
reproduced this before the fix. The authority now records consumption
separately. Another rollback goes to a separate hold with no reset.

The first YLS concurrency check stopped on an unused process message
argument. After correcting the test, the losing reviewer encountered a
file conflict. YLS now claims the approval through exclusive file creation
and returns an explicit refusal to the loser. Three fresh runs of the
[two-process check](../scripts/verify-credit-review-race.ts) each produced
one confirmation, one refusal and no new credit. The first joint run
crossed source edits. The file comparison rejected it as final evidence.

**Joint result.** A fresh [joint run](../scripts/verify-supplier-credit.ts)
passed on unchanged sources across 22 isolated Next.js launches and eight
separate staff processes. Both apps refused incomplete evidence and an
unauthorized reviewer without changing the held records. Each confirmed
the same prior credit once. The consumed approval failed on reuse. The
ordinary credit operation and replay both returned `recorded: false`
after further restarts. The original records and independent acceptance
were unchanged. No additional supplier expense or customer adjustment
occurred. January stayed at $2 net, with five unique expenses totaling
$5 across both months. December Y2 remained valid and T2 stayed on hold.

YLS passed 40 focused cases including 10 new staff tests. The test and
runner type check, both project type checks and lint on all seven changed
TypeScript files passed. The full YLS suite passed all 879 tests again
after the final concurrency fix, with the original time limits. Tessaras
reported 130 credit and rollover checks
including 31 staff cases. Its disposable PostgreSQL rehearsal preserved
the original payment reference, deductions and held reservation.

**Recovery and limits.** Preserve both versions of the statements,
the original note, acceptance and staff decision. If they disagree or
the confirmation is interrupted, keep the case on hold. Do not issue a
replacement credit or release the job. The stores are temporary and
local. Loss of every trusted copy, real staff identity, supplier
authenticity and production recovery remain unverified. No live supplier,
customer or financial action, trial, pilot or deployment.

**Next proposed check.** Rehearse a second independent investigation
after an interrupted confirmation. Require fresh evidence and a new
approval without reopening the original approval or applying a credit.

## Combined credit rollback

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.3**

Windows, Node 24.22.1, YLS working files at `957c4a9`. Local fictional
records only. [Repeat instructions](accuzip-integration.md#rollback-of-credit-acceptance)
· [Joint runner](../scripts/verify-supplier-credit.ts)
· [YLS rollback cases](../tests/reconciliation/credit-rollback.test.ts).

The [previous restore](#restore-before-the-supplier-credit) retained the
original acceptance. This check also restores that record to its earlier
unused state. Each project keeps the latest credit state in separate
test storage outside the application and acceptance backups. YLS consumes
its one-use permission before the local write. A completed credit must
match the retained decision. An older acceptance triggers a durable staff
review hold. There is no automatic reset or release operation.

All six new YLS tests and 24 earlier credit and rollover checks passed.
The new cases cover an ordinary retry, replay first, missing or substituted
evidence, interrupted recording, invalid input and attempts to clear a
hold by restoring files or reopening the month. YLS lint passed for the
four changed TypeScript files. The separate test and runner type check
and both YLS project type checks passed. The full YLS suite passed all
845 tests with its existing time limits.

The first joint run crossed a Tessaras checkpoint format change. The
application-only restore stopped for review before the combined rollback.
That mixed-version result did not count as a pass. Tessaras reproduced
the partial write issue and changed the stored state format. The fresh
run used new synthetic histories and checked both implementations for
changes during the exercise.

The fresh joint run passed across 18 isolated Next.js processes. Both
implementations matched their starting files at the end. Each app recorded
one $1 supplier correction. The valid history retained five expenses
totaling $5, a $2 net January statement, the T2 hold and zero customer
adjustment.

| Restored files | Result in both apps |
| --- | --- |
| Application backup only | Original decision recognized. No second posting. |
| Application and acceptance backups | Ordinary credit operation returned `SUPPLIER_CREDIT_REVIEW_REQUIRED`. The separate record moved to a hold. |
| Same older records after restart | Replay returned the same review requirement. |
| Newer application and acceptance files returned | Another ordinary credit attempt still required review. |

The runner compared the restored ledger and acceptance records before and
after each request. No credit was posted during recovery. Only the first
combined rollback changed the separate hold state. Tessaras reported 99
passing credit and rollover checks with the revised format. Six interrupted
writes blocked processing. Its isolated database checks confirmed unchanged
customer balances and payment history.

**Limits and recovery.** Preserve both versions and the latest separate
record. Staff must reconcile the original statement, supplier note and
decision before any further credit. No staff clearance was granted or
tested. The exercise assumes that the separate record survives. If every
trusted copy rolls back together, the older state alone cannot reveal the
loss. The pilot, supplier access, trial and spending stayed disabled.

**Next proposed check.** Use fictional supplier evidence to exercise staff
reconciliation of a held credit. Reject missing, mismatched and replayed
staff decisions. Preserve the original credit and customer balances.

## Supplier requirements review

**December 21, 2026 · P0.4 / B3 / B4 / P1.1 · Revision 2026-12-21.3**

Reviewed the December 19 supplier information against the local
[billing assumptions](accuzip-integration.md#written-requirements-and-simulation-gaps)
and [PAF workflow](accuzip-integration.md#shared-paf-workflow). The first
nine provisional bands still agree. Keep current limits pending resolution
of conflicting maximums. Documented the minimum file layout, shared-key
rate control and separate download and quote thresholds. The existing
simulator reports an exact half as a review case. The written download
rule fails at half. The separate quote exception starts only above half.
Annual renewal requires new owner approval and staff verification. The
current PAF tests still use a fictional validity interval.

This was a documentation review. No offer was accepted. No new billing
boundary checks, configuration import, price change, trial or supplier
operation resulted. Private terms remain outside the shared documentation.

## Restore before the supplier credit

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.2**

Windows, Node 24.22.1, local YLS working files at `957c4a9`.
[Recovery procedure](accuzip-integration.md#restore-before-the-january-credit) ·
[Joint runner](../scripts/verify-supplier-credit.ts) ·
[YLS failure cases](../tests/reconciliation/credit-restore.test.ts).

The [earlier credit rehearsal](#january-supplier-credit) left an open
question about losing both the credit and its checkpoint. For this
exercise each application kept its own acceptance outside the restored
files. A new fictional history gets one permission to record the credit.
It is consumed before the local posting. An interruption after that point
requires review unless a complete matching acceptance can be verified.

- The runner backed up the YLS month records, staff journal and checkpoints,
  and the Tessaras ledger and local witness. Both apps recorded SIM-CN-001
  once and replayed it without writes. The runner moved the generated
  working files offline and restored each backup to its original paths.
  Both apps lacked their credit and local checkpoint before either retried.
- Twelve independent Next.js processes ran in sequence. Both apps rejected
  a second posting on the ordinary credit path and again on replay. They
  returned the original result and left the restored files and independent
  acceptance unchanged. January remained $2 net. Five expenses totaled $5.
  T2 stayed held and the simulated customer adjustment stayed at $0.
- Tessaras reported 85 passing credit and rollover checks. YLS passed
  both project type checks, a separate test and runner type check, and
  lint on the five changed TypeScript files. The [independent recovery
  approval exercise](#independent-recovery-approval) shares the full YLS
  test run with these checks.
- The seven YLS restore cases and 17 credit and rollover regressions passed.
  These covered missing or changed acceptance, a decision from another
  history, an interrupted write, competing writers and a missing January
  close. The competing writers used a controlled interleaving in one process.
- In a separate YLS check, two new Node processes retried the same credit
  together after both local files were removed. Each returned
  `recorded: false`. The local and independent files stayed unchanged.
  The first attempt stopped before retry because its readiness check
  expected a single event argument. Reading the message argument fixed
  the check without changing either application.

**Limits and recovery.** These were isolated synthetic application histories
on one computer. The independent records survived outside the selected
backup. Rolling those records back to their unused state at the same time
as the apps remains outside this test. Preserve all surviving evidence
and hold uncertain cases for review. The pilot, paid validation, AccuZIP
trial, customer access and deployment remained closed.

**Next proposed check.** Restore a stale pre-credit version of the
independent acceptance record as well as both application backups.
Test how to detect that loss and hold for review before posting.

## Independent recovery approval

**December 21, 2026 · P0.4 / P1.7 · Revision 2026-12-21.1**

Windows, Node 24.22.1, local working files. The YLS receiver requires
fresh independent staff approval before a replacement worker resumes.
Two real worker processes raced for one signed decision. One resumed.
Revocation blocked its next restart and advance. The original cancellation,
signer and hold survived recovery. See [checks and limits](validation-recovery-approval.md).

All 78 focused cases passed. The default YLS `npm.cmd test` passed all
839 cases in three minutes with `NODE_ENV` unset at launch. This includes
the 78 focused checks, all seven pre-credit restore checks from revision
2026-12-21.2 and the Designer print preview in 9.115 seconds. No timeouts
changed. The authoritative type check, a separate TypeScript check of
the changed tests and changed-file lint passed.

The first isolated build lacked a synthetic Stripe webhook setting.
With that placeholder present, the offline build generated all 114
pages. The existing Supabase Edge Runtime warnings remain.

The [joint rehearsal](validation-recovery-approval.md#joint-rehearsal)
replaced both workers three times, each time without a different
custodian. Each combination needed fresh staff approval. Each restored
the original 10-contact transfer with one settlement and no extra
charge. An interruption after the pending decision left the next
recovery on hold.

Keep uncertain jobs held for review. Preserve consumed approvals.
Reconcile before requesting a new case. No supplier, trial, payment,
pilot or production actions.

## January supplier credit

**December 20, 2026 · P0.4 / B3 / B4 · Revision 2026-12-20.4**

Windows, Node 24.22.1, YLS working files on `codex/repair-customer-orders`
at `957c4a9`. Rob authorized a fictional credit exercise with the Tessaras
main chat. [Statement, credit and repeat instructions](accuzip-integration.md#supplier-credit-for-the-january-duplicate).

Both apps used identical copies of the December and January statements and
[credit SIM-CN-001](../tests/reconciliation/supplier-credit.json). January’s
$3 statement included a $1 duplicate, SIM-003. The $1 credit reduced the
statement to $2. January expenses already excluded that line and stayed
at $2. December’s Y2 expense remained valid. Five receipts still totaled
$5 across both months, with $3 assigned to YLS and $2 to Tessaras. The
unsupported Tessaras job T2 stayed on hold.

- The [joint comparison](../scripts/verify-supplier-credit.ts) checked
  both independent calculations, changed row order, a misleading expected
  total and 20 invalid inputs. Cases included a second note ID, a changed
  amount or claimant, a credit for a valid line and a missing correction.
- All nine [YLS supplier credit checks](../tests/reconciliation/supplier-credit.test.ts)
  and eight rollover checks passed. The original and replayed billing
  events matched. No additional reservation, customer fee, customer credit
  or settlement appeared. A surviving credit also blocks reconstruction
  of a missing January close.
- The first YLS test run loaded the JSON file instead of the same-named
  review module. Renaming the module fixed the import. The test and runner
  type check and lint on all seven changed TypeScript files passed.
- The joint runner used eight separate Next.js processes with isolated
  routes. Each app closed December, posted January, recorded the credit
  and replayed it after restart. Only the credit and its checkpoint were
  added. Both original months stayed byte-identical. Neither replay wrote
  another record or changed any saved bytes.
- Tessaras reported 34 passing credit and 32 passing rollover checks. Its calculation
  can still balance when the ID on another January claim changes. Its
  stored statement rejected that substitution. YLS rejects the changed
  export during comparison. Both require the original posting to record
  the credit.
- Tessaras also checked an isolated PostgreSQL reservation with fictional
  payment evidence. Its hold, payment record, allowance and credits remained
  unchanged. YLS checked the reconstructed billing events and simulated
  fees and credits. Neither check accessed a real customer balance.
- Both YLS project type checks passed. The first full YLS run passed 802
  tests. The unrelated Designer preview exceeded 15 seconds. On an
  unchanged rerun with the other builds finished, all 803 tests passed.
  Preview took 2.475 seconds. Tessaras reported 3,211 tests passed in
  its default run and 117 opt-in tests skipped. It ran the credit and
  rollover checks separately.

**Scope and recovery.** One full credit was eligible. Unrecognized or
partial credits require review. Preserve the original records on any
mismatch. The test cannot detect a complete rollback that removes both
the credit and its checkpoint. No supplier contact, trial, financial
transaction, customer access or deployment occurred. The three historical
validation attempts remain unresolved.

**Next proposed check.** Restore a fictional backup from before the credit
and verify that a separate record of its acceptance prevents a second
posting. Keep T2 held and all customer balances unchanged.

## January receipt rollover

**December 20, 2026 · P0.4 / B3 / B4 · Revision 2026-12-20.3**

Windows, Node 24.22.1, YLS working files on `codex/repair-customer-orders`
at `957c4a9`. Rob authorized a local restart exercise with the Tessaras
main chat. [January statement and reproduction steps](accuzip-integration.md#receipt-carried-into-january).

| Fictional period | Listed | Already recorded | New YLS | New Tessaras | Cumulative |
| --- | ---: | ---: | ---: | ---: | ---: |
| December 2026 after correction | $3 | $0 | $2 | $1 | $3 |
| January 2027 | $3 | $1 | $1 | $1 | $5 |

- Both projects used byte-identical statements. Only Tessaras T2 claimed
  SIM-003 in January. The corrected December close still assigned it to
  YLS Y2. Both apps excluded the repeat and kept T2 on hold. Only SIM-004
  and SIM-005 were new. Five distinct receipts totaled $3 YLS and $2 Tessaras.
- The [joint runner](../scripts/verify-rollover.ts) used six distinct
  Next.js processes. Each app closed December, exited, processed January
  in a new process, exited again and replayed January. Neither replay added
  an expense. The stored ledgers and checkpoints matched byte for byte
  before and after replay. Both calculations also excluded the duplicate
  after a change in amount or claimant. Both rejected an incomplete claim
  export and a missing December correction.
- All eight [YLS rollover tests](../tests/reconciliation/rollover.test.ts)
  and 32 Tessaras rollover checks passed. Checks included changed or missing
  records and interrupted writes. An initial test server callback lacked an
  explicit error type. After correction, the test and runner type check,
  both YLS project type checks and lint on all seven changed TypeScript
  files passed.
- The shared YLS test run passed 790 checks. The unrelated Designer
  print preview exceeded 15 seconds. The complete rerun passed all 791
  tests with the original limits. Preview took 3.98 seconds. The Tessaras
  team also reported a successful YLS build with existing Edge Runtime
  warnings. The rollover work changed test utilities and documentation only.

**Limits and recovery.** Each application used a temporary test route,
its own installed Next.js version and local files on the same computer.
The exercise did not restart existing user servers or verify production
database recovery after loss of all independent records. Preserve partial
records and recover the original matching ledger and checkpoint before
review. Keep the three historical attempts open. No supplier contact,
trial, payment, pilot access or deployment occurred.

**Recommended next check.** Replay a fictional supplier credit tied to
the repeated January line after restart. Verify that it cannot reduce
December’s valid expense, release T2 or change a customer balance.

## Joint month-end reconciliation

**December 20, 2026 · P0.4 / B3 / B4 · Revision 2026-12-20.2**

Windows, Node 24.22.1, YLS working files on `codex/repair-customer-orders`
at `957c4a9`. Rob authorized a single local exercise with the Tessaras main
chat. [Statement, amounts and repeat instructions](accuzip-integration.md#joint-month-end-reconciliation).

- Both repositories used byte-identical copies of the fictional December
  statement SIM-2026-12. Three supplier lines totaled $3.00. Four claims
  totaled $4.00 before comparison. SIM-001 was already recorded by YLS,
  SIM-002 belonged to Tessaras and both apps claimed SIM-003. Neither
  claimant could record SIM-003. Both calculations showed $1.00 YLS,
  $1.00 Tessaras and one pending dollar.
- The fictional follow-up confirmed Y2 and withdrew T2. A fresh review
  added one dollar to YLS. Final supplier allocations were $2.00 YLS
  and $1.00 Tessaras, with $0.00 unallocated. T2 still needs its own
  evidence. Balancing the statement cannot release that job or change
  a customer's balance.
- The [joint check](../scripts/verify-month-end.ts) loaded both calculation
  modules and compared source revisions, decisions and assigned cents.
  Both held competing claims even when the stated amounts differed.
  Rebuilding the register from its three entries added nothing on replay.
  Stale decisions, missing correction evidence after recording and use
  of a statement-only decision for a bound reservation were rejected.
- The first YLS run loaded the JSON instead of the similarly named
  TypeScript module. Renaming the module fixed resolution. During
  parallel work Tessaras added local reservation binding to its decision
  revision. The joint comparison detected the mismatch. Both apps now
  represent absent private bindings explicitly in the shared calculation.
  All seven [YLS month-end tests](../tests/reconciliation/month-end.test.ts)
  and the joint comparison passed after these changes.
- The Tessaras main chat reported 22 passing month-end checks. Its
  isolated PostgreSQL test seeded two interrupted reservations. Only the
  supported one settled. The other remained held across a restart. The
  customer balance was unchanged and no supplier actions were executed.
  The YLS review covered both the peer code and the independent database
  assertions in Tessaras `tests/unit/validation/month-end.test.ts`.
  Its report is in Tessaras `docs/validation-month-end.md`.
- YLS passed 49 focused checks covering billing, PAF and reconciliation.
  Lint and the full, UI and focused test type checks passed. The first
  full suite run had one PDF preview timeout and 24 failures in the
  separate transfer tests under parallel development. The preview and
  transfer checks passed together in test mode. The transfer owner then
  isolated test mode in that suite and added a production refusal check.
  The Tessaras main chat confirmed all 32 receiver tests and all 769
  tests in the default YLS suite passed with test mode initially unset.
  The final joint comparison confirmed three receipts with no replay additions.
  This exercise changed only scripts, tests and documentation in YLS.
  No browser or deployment build was required for these changes.

**Limits and recovery.** The YLS drill uses a separate local audit history
and keeps the simulated correction in memory. The shared runner reloads
entries in memory. These are local tests with two independent applications.
No staff endpoint or live billing path has a new cross-app dependency.
Retain original evidence and hold any unmatched job. The three real
historical attempts still need supplier confirmation. No trial, supplier
connection, spending, deployment or customer pilot was authorized.

**Recommended next exercise.** Repeat one already recorded receipt in the
next fictional month. Check that both apps still exclude it after restart.

## Staff reconciliation dashboard

**December 20, 2026 · P0.4 / B3 / B4 · Revision 2026-12-20.1**

Rob authorized both local dashboards with fictional statements. YLS working
files on `codex/repair-customer-orders` at `957c4a9`, Windows, Node 24.22.1.
See [usage, checks and recovery](accuzip-integration.md#staff-reconciliation-dashboard).

- YLS has eight simulated cases and eight statement lines. One line has no
  local reservation. An interrupted upload has no receipt. A repeated
  receipt has two lines. The server checks job, scope, receipt, quantity and
  cost against a separate statement. Only a unique eligible match or a
  reviewed adjustment can record an expense. Holds and cost decisions
  never send another request, return a draft slot, certify results or
  collect a fee. The original three historical attempts remain unresolved.
- [Service tests](../tests/reconciliation/service.test.ts) exercise competing
  writers, stale decisions, changed evidence, replay and incomplete writes.
  Review found that rolling back one journal could reopen a case. An
  independent checkpoint for each slot now binds the original statement,
  estimates and decisions. Preserve both local directories on failure.
  Neither is a production ledger. Losing or restoring both copies is
  outside the recovery guarantee.
- A separate two-process rehearsal opened the same job at revision one
  in both workers. Both tried to match its original receipt together.
  One recorded the cost and one received a conflict. After the workers
  exited, the parent recovered exactly one entry and rejected replay.
- [API tests](../tests/reconciliation/route.test.ts) simulated staff, denied
  and expired access, incorrect origins, forged costs, nonlocal settings
  and conflicting actions. [UI tests](../tests/reconciliation/dashboard.test.ts)
  confirmed the fictional $4.00 to $4.75 adjustment, cancellation, refusal
  of stale decisions, holds, reload and failure recovery. The server
  enforces the reason for each hold. Selecting the second duplicate now
  opens the selected line.
- In the built-in browser, the separate local demonstration at port 3010
  passed desktop (1366 × 950) and phone (390 × 844) review. Checked
  receipt search, empty results, filters, cancel, line selection, one
  $1.00 match, duplicate hold and reload. The preview kept five open,
  one held and two resolved cases. Its requests returned 200 with no
  browser errors or warnings. The preview uses a fictional reviewer.
  The authenticated staff session was not exercised end to end.
- The initial UI check exceeded 15 seconds under load. All 42 focused
  checks and all 730 full-suite tests passed with the original timeout.
  Fixed an unsupported test query option. A type check overlapping a
  shared export edit failed. The final full, UI and focused test type
  checks passed. ESLint passed across all 15 changed source and test files.
- The local Next.js build passed with reduced worker concurrency. It
  generated 114 static pages. Both dynamic staff routes appeared in the
  manifest. A scan of 232 browser scripts found no selected fixture or
  journal markers. The existing Supabase Edge runtime warning about
  `process.versions` remains a hosting check. Nothing was deployed.
- Tessaras extended the existing workspace dashboard with a fictional
  statement reference. The original supplier amount must match independently
  corrected evidence. A different confirmed cost remains held. The server
  keeps the supplier rate and raw receipt private. Review found a risk
  when two open cases claimed the same receipt. The Tessaras team added
  a check before either decision can succeed. Its local database tests
  confirmed both jobs stay held, including across workspaces. The review
  transaction locks the fictional evidence through the final check.
  See `docs/validation-reconciliation.md` in Tessaras.
- The Tessaras main chat confirmed 22 PostgreSQL reconciliation checks
  and all eight Chromium dashboard journeys passed on the isolated app.
  Reviewed its duplicate-claim, access, worker and browser assertions.
  Replacing disputed evidence invalidated the old decision. Refresh,
  confirmation, retry and reload left one audit entry. Denied access,
  revocation, workspace isolation, interruption and restart passed.
  Its local build and type checks passed. During broader parallel work
  a run exhausted memory and a rejected response needed a no-cache
  header. These results cover the corrected dashboard and its local tests.

**Limits and next step.** The two applications use separate fictional
ledgers. Neither test establishes supplier finality or detects a receipt
recorded independently by both applications. Rehearse one combined
fictional month-end statement with a deliberate cross-app duplicate,
using opaque references only. Keep live access, spending, trial, customer
pilot, deployment and backup rehearsal closed pending separate approval.

## Single-use billing reservations

**December 19, 2026 · P0.4 / B3 / B4 · Revision 2026-12-19.5**

Rob approved local implementation and fictional tests in YLS and Tessaras.
Windows, Node 24.22.1, PostgreSQL 17, YLS working files on
`codex/repair-customer-orders` at `957c4a9`. See the [check commands and
recovery rules](accuzip-integration.md#single-use-billing-reservations).

- YLS extended the existing rehearsal journal. Each CASS and NCOALink
  client in a run sees the same pending claims, used drafts, accepted
  receipts and budget. A new attempt key cannot reset a job. Cost
  reconciliation retains the slot and at least the original estimate.
  Included YLS validation has zero customer fees and credits.
- The [two-process test](../scripts/verify-billing-races.ts) produced one
  winner at each of seven stages. Both processes exited between stages.
  Replaying completion after restart produced no additional winner.
  A simulated crash between checkpoint and journal writes held recovery.
- Review identified two gaps in the first implementation. The one-step
  NCOALink fixture now accepts an explicit fictional receipt for duplicate
  detection across services. The CASS path persists the earliest possible
  submission time. New retrieval stops at 45 days, including after restart.
  [Order tests](../tests/orders/billing-reservations.test.ts) cover late
  evidence, changed rows, incomplete results, wrong scope, stale receipts
  and conflicting claims. [PAF checks](../tests/orders/paf-simulation.test.ts)
  cover the combined budget and duplicate receipt in both directions.
- All 92 focused YLS tests and five joint PAF groups passed. The
  disposable PostgreSQL rehearsal included restart, revocation and outage
  recovery. The separate pricing regression still matched 1,000,000
  original row counts, 38 edges, all 999 pilot sizes and 234 download cases.
  Both projects have the same [ten fictional cases](../tests/orders/fixtures/billing-reservations.json).
- YLS passed 650 full-suite tests. ESLint passed for all eight TypeScript
  files. Focused test typing and the full and UI TypeScript checks passed.
  The changes are confined to simulations, scripts, documentation and
  tests. YLS has no customer route, browser component or production build
  dependency on this code. No new YLS browser or deployment build was run.
- Both applications independently passed the ten shared cases for
  simultaneous requests, new retry keys, changed selection or price,
  wrong scope, interrupted replies, partial results, duplicate completion,
  late confirmation and invalid input. The same fixtures produced one
  accepted attempt for eligible jobs and zero for invalid input. A held
  job never counted as a successful completion.
- Tessaras documented its checks in `docs/validation-reservations.md`.
  Its 46 disposable PostgreSQL tests passed, including 16 ledger checks,
  18 application and shared cases and 12 approval checks. A timestamp
  mismatch between the test fixture and UTC initially expired valid
  approvals. The corrected run checked competing deductions, lost writes,
  late receipts, interrupted refunds, withdrawn access and encrypted
  approvals across restart. Actual database transactions used simulated
  payment and supplier responses. No external financial action occurred.
- Tessaras reserves plan allowances and credits separately. It can restore
  an untouched, expired hold. YLS has no customer validation deduction
  to restore. A possible YLS supplier attempt retains its reservation.
  Neither policy grants live refund or spending authority.
- The Tessaras main chat confirmed 2,773 default and 48 separate opt-in
  tests passed. The latter include the 46 reservation tests, pricing and
  PAF. Its offline build, TypeScript and five Chromium checks passed.
  ESLint reported 79 warnings and no errors. Five concurrent simulated
  customer requests failed to authorize work or change the allowance.

**Limits and recovery.** No connected billing, shared financial database,
supplier transfer, customer activation, trial, payment, deployment or
historical edit. Preserve the original reservation across failures. Stop
for manual review if the journal, receipt or approved inputs disagree.
Independent app simulations do not establish an account-wide limit.
The three historical jobs and actual supplier billing rules remain open.
The next proposed check would match disputed receipts to a fictional supplier
statement through a local staff review in each app before considering
any connected use.

## AccuZIP billing boundaries

**December 19, 2026 · P0.4 / B3 / B4 · Revision 2026-12-19.4**

Windows, Node 24.22.1, local YLS changes on `codex/repair-customer-orders`
at `957c4a9`. Rob authorized both projects to reconcile prices and simulate
billing boundaries. No supplier requests, historical edits, spending, trial,
pilot enrollment or deployment. See [reproduction and limits](accuzip-integration.md#local-billing-boundaries).

- The [local comparison](../scripts/verify-accuzip-pricing.ts) ran both
  calculators against the private evidence. All nine inclusive ranges and
  per-job cents matched for every original row count from 1 to 1,000,000.
  Checked 38 distinct edge inputs, including zero and overflow, and all
  999 eligible YLS sizes. One header leaves room for 999,999 unpadded
  addresses at the supplier ceiling. The maximum is independent of either
  application's upload or spending limits. No price extrapolation.
- YLS [rate tests](../tests/orders/accuzip-pricing.test.ts) use synthetic
  upper bands. A parser test exposed two joined rate sheets. The parser
  now rejects duplicates with or without a separating newline. Verified
  unchanged YLS fees and credits, one batch per draft, five batches or
  $20 simulated, including one cent either side of the budget. No padding,
  fresh singles or standalone validation. Eligible reuse remains separate.
- Initial simulations differed on JSON eligibility and exactly half
  downloaded. Both apps now budget a possible full result once per original
  job, hold unconfirmed JSON eligibility and review equality. The two
  [download simulations](../tests/orders/accuzip-billing-evidence.test.ts)
  matched all 234 shared cases. These covered seven event types, four
  outcomes, the millisecond before, at and after 45 days, duplicate events,
  mixed histories and every ratio for zero through ten distinct jobs.
  Verified transfers, row completeness and financial evidence stay separate.
- YLS passed 80 focused tests, TypeScript checks for the two new test
  files, full and UI type checks and ESLint for all six changed TypeScript files.
  The local build generated 113 pages with existing Edge Runtime warnings
  for `process.versions`. A scan of 230 static JavaScript files found no
  markers for the private rate source or local comparison. The designer
  preview exceeded 15 seconds during the concurrent build. It passed alone
  in five seconds. All 638 tests passed on rerun at the original timeout.
- Tessaras used disposable PostgreSQL 17 and fictional records. Verified
  that the retail preview reads one price schedule and applies monthly
  allowances before lifetime credits. The historical report preserves
  saved retail and withholds disputed cost and margin when selected and
  processed counts disagree. The test used 199 selected and 198 reported
  addresses, across the first supplier boundary. The supplier schedule
  and customer terms remain independent.
- The Tessaras main chat confirmed 343 final focused tests, the separate
  38-count PostgreSQL check, two browser setup checks and two pricing
  checks at desktop and phone widths. TypeScript and the build passed.
  ESLint reported warnings and no errors. The broader run passed 2,645
  tests before the last reporting and quote fixes. Two opt-in database
  cases were skipped in that run. Do not add overlapping totals. See
  `docs/validation-pricing.md` in Tessaras. The final YLS comparison
  again matched all nine tiers and 234 joint download scenarios.

**Recovery and outstanding decisions.** Stop on a mismatch. Verify the
original row count and supplier statement before resolving uncertain costs.
Do not retry historical jobs. All three possible December jobs remain open.
Confirm applicable rates, minimums, small-list handling, JSON eligibility,
repeat charges, reporting periods, exclusions, exact thresholds and
account limits before a separate decision on connected testing. Real
spending authority remains zero. The next proposed local check is to
reserve once per job and recover after simultaneous requests, lost
responses and restarts without duplicating costs or deductions.

## Shared PAF local rehearsal

**December 19, 2026 · P1.1 / P0.4 / B3 / B4 · Revision 2026-12-19.3**

Windows, Node 24.22.1, PostgreSQL 17, existing local work on
`codex/repair-customer-orders` at `957c4a9`. Rob selected YLS as owner and
host and approved Phases 1–6 locally. The [operating notes](paf-v1.md)
describe the service, staff queue, adapters, recovery and remaining live decisions.

- Phases 1–2. Both main chats agreed to the v1 contract and identical
  fictional outcomes. Five isolated PostgreSQL test groups passed. Verified
  encrypted snapshots, restricted database access, competing updates, version
  conflicts, outages and restart. No Supabase migrations or list policy changes.
- Phase 3. The built-in browser initially timed out on the sandboxed preview.
  After restarting the preview on loopback, the dashboard loaded at port
  3010. Checked desktop and 390-pixel mobile layout, search, empty results,
  confirmation, claim, simulated send and uncertainty. Four updates returned
  HTTP 200. No browser console warnings or errors after loading. This used the
  isolated operator preview. Route tests simulated authentication separately.
- Phases 4–5. Verified the YLS adapter, independent checkout and CASS,
  order-specific rules and interruption handling. The [joint runner](../scripts/paf/joint.ts)
  used the Tessaras driver against the YLS service. Both scopes required
  separate links. One workstation won the claim. Retried decisions never
  returned an ID. Revocation blocked one application. Withdrawal blocked both.
  A separately checkpointed YLS journal detected a pre-disconnect restore,
  an absent initial checkpoint and a replaced final entry.
- Phase 6. The extended joint run passed five groups. A permitted simulated
  Tessaras job completed. Disconnecting while offline recorded a pending
  revocation. A different eligible job remained blocked after restart.
  Repeated the five groups successfully after adding YLS journal checkpoints.

Initial verification found driver typing errors and a recovery failure.
The final link removal now distinguishes completed approval cleanup from a
possible send. Recovery requires evidence for each interrupted request.
An owner alias retains its own intake fingerprint after review. The initial
Next.js build could not retrieve Inter inside the sandbox. Retrying the local
build with font access generated 113 pages. The existing Edge Runtime warning
about `process.versions` remains. In the local production build the staff
endpoint returned 404 for GET and POST. Anonymous dashboard access redirected
to login (307). No authenticated production session was used.

The first full test run under concurrent builds timed out in the designer
preview after 620 passes. The same test and all 29 focused PAF cases passed
together with the original 15-second limit. The final YLS suite passed all
624 tests. Both TypeScript checks, a separate no-emit check for all five new
test files and changed-file ESLint passed. Verified that the temporary YLS
PostgreSQL processes and both preview listeners stopped. No production dependency
or hosted database change was needed.

The Tessaras main chat and its verification report in `docs/paf-local.md`
confirmed 130 focused checks and 2,358 passes across 247 files on rerun.
The registration tests passed alone and in the full repeat. Tessaras verified
its normally skipped PostgreSQL 17 integration separately. The joint driver
used fictional sessions. The separate database test exercised the application
authentication path. TypeScript and the 149-page build passed. Existing
warnings remain for Sentry navigation tracking and 80 lint findings outside
changed files. Both projects matched all 18 scenario definitions.

**Recovery and limits.** Stop the local service on disagreement. Hold uncertain
jobs and reconcile original records before resuming. No real approval, personal
data, supplier connection, trial, deployment, pilot access or money movement.
The three earlier AccuZIP billing attempts remain open.

## YLS review of PAF-1

**December 19, 2026 · P0.4 / P1.1 / B3 / B4 · Revision 2026-12-19.2**

Windows, local documentation review. The shared PAF-1 proposal matched the
named Tessaras requirements after line-ending normalization. The review
left that text unchanged. The [YLS proposal](accuzip-integration.md#yls-response-to-paf-1)
keeps staff verification with YLS. Confirm where staff enter the verified
decision once, so neither dashboard becomes a second approval register.

The local [pilot limits](../lib/orders/pilot-validation.ts) and
[provider gate](../lib/orders/accuzip-mode.ts) still prohibit paid checks.
The [Direct Mail client](../lib/api/accuzip/direct-mail.ts) handles CASS.
The [nine proposed cases](accuzip-integration.md#proposed-joint-test-cases)
describe expected behavior only. No shared PAF service was built or tested.
The [three billing attempts](#accuzip-billing-findings) remain unresolved.

**Next decision.** Both projects must agree on the service owner, host,
versioned scope, permissions, retention, outage handling, rollback and
shared cases. Obtain Rob’s architecture approval before implementation.
If either project diverges, keep the exchange disabled and reconcile the
differences first. No cross-project edits, live requests, trial or spending.

## AccuZIP and PAF coordination

**December 19, 2026 · P0.4 / B3 / B4 / P1.1 · Revision 2026-12-19.1**

Local Windows checkout on `codex/repair-customer-orders` at `957c4a9`.
Compared supplier correspondence, training and the [YLS integration reference](./accuzip-integration.md)
against the local pilot policy, provider gate and Direct Mail client.
Checked the shared text, nine price tiers, 42 local references and 90
mail citation targets against the local sources. Verified Git exclusions
and the Vercel ignore rule. No external links or hosted deployment tested.
The [joint PAF proposal](./accuzip-integration.md#coordination-with-tessaras)
requires owner selection and matching synthetic tests in both projects.
Keep private evidence out of Git and Vercel uploads. No runtime change,
supplier call, data exchange, activation or release. Keep the existing
reconciliation open. If instructions diverge, suspend the proposed exchange
and resolve ownership and approval evidence before use.

## Historical payment and validation reconciliation

**December 18, 2026 · P0.1–P0.4 / P0.8 · B3 / B4 / B6 · Revision 2026-12-18.2**

Windows, local working files on `codex/repair-customer-orders` at `957c4a9`. Verified the YLS API on 42440 and database on 42441.
PostgreSQL comparisons used read-only transactions. One query rejected an unsupported dispatch status label. Comparing the enum as text corrected the report. No rows changed.
The local worksheet `docs/temp/yls-reconciliation-2026-12-18.md` is excluded from Git. Keep identifiers and customer details out of project reports.

### Stripe test findings

- Rob approved one refresh of the nine historical references with the previous server test key and linked test evidence only.
  The prior key matched the saved local backup and differed from the current key. The app configuration remained unchanged.
  Used the installed Stripe SDK for exact reads with retries disabled. No live payment requests or account changes.
- Eight exact test matches verified the currency, manual capture, amount and linked charge.
  Six successful captures totaled $149.86. Five totaling $31.86 matched owner and customer. No capture showed a refund or dispute.
  The $118 capture lacks provider ownership evidence. The [August journal](../ylsbrain/journal/2026-08-02.md) corroborates a seeded test.
  The matching amount and timing do not supply the missing owner or customer.
- The August $1.18 authorization expired. Stripe reported zero captured, zero capturable and one linked release with reason `expired_uncaptured_charge`.
  This [Stripe reason](https://docs.stripe.com/api/refunds/object) explains the refund field. Local status remains stale. No refund is due from this finding.
  The December $1.18 test authorization was still open with zero captured. Its recorded deadline is December 19 at 10:56:38 p.m. EST.
  Verify the final outcome only with new authorization after expiry.
- The seven local capture entries total $164.02. The $14.16 difference has no Stripe match.
  Its fixture timestamp precedes creation by about two seconds. A second, canceled local fixture shares owner, validation and pricing, 15 seconds later.
  The [local simulations](#local-evidence) support a test origin. No exact generating record establishes it conclusively. No additional provider lookup was made.
- All nine remain ineligible for release. They lack linked checkout attempts, stored charge IDs and proof digests.
  Six local captures lack recorded acceptance. A local delivery entry cannot prove actual printing or mailing.

### AccuZIP billing findings

- The [December 13 test notes](#accuzip-verification-on-december-13-2026) document a direct four-address test and two original YLS jobs.
  The YLS jobs returned four and five results with one and two eligible addresses respectively.
  Four later checks reused the five-address batch with the same owner and original completion time. Exclude these from new job counts.
  Neither original has a private receipt or selection fingerprint. The two four-address attempts require distinct evidence.
- [API Job Logs](https://portal.accuzip.com/api-job-logs) showed no December 1–18 entries across all charge states.
  Clearing filters showed the same 18 earlier jobs, ending August 5. No pending [API invoice](https://portal.accuzip.com/api-invoices)
  or December [receipt](https://portal.accuzip.com/receipts) appeared. The billing views did not independently identify the API account.
  Automatic review blocked the tenant user directory as outside billing scope. No directory data was accessed.
- YLS QuickBooks returned no matching December 1–18 bills or bill payments and no bills awaiting review.
  The YLS mailbox and Drive search found no matching December billing record. These checks cannot establish a zero charge or exclude a card transaction.
  Retain the $3 estimate pending actual supplier usage, download, invoice and credit evidence.

**Recovery.** Keep the pilot closed. Follow the [review procedure](order-incident-response.md#historical-test-payments).
No payment actions, uploads, result downloads, vendor messages, testing month, spending, data corrections or fulfillment occurred.

## Standalone spreadsheet imports

**December 18, 2026 · P0.0c / P0.4 / G1 · Revision 2026-12-18.1**

Windows, Node 24.22.1, local working files on `codex/repair-customer-orders` at `957c4a9`. Prior uncommitted edits remain in place.
The earlier pilot checks left the background importer’s owner field unverified.

- Confirmed the running YLS API on 42440 and database on 42441. Read-only transactions checked metadata and aggregate counts only.
  Lists have nullable `created_by`. Records use `mailing_list_id`. Neither table has the `user_id` expected by the older importers.
  The local database held zero `import_spreadsheet` jobs. No hosted check, row change, permission change or migration occurred.
- The worker discarded prepared rows and reported them as imported. Changing the owner field alone would have left that failure in place.
  Both standalone endpoints now authenticate before returning 503 without consuming the spreadsheet.
  Direct import jobs return the same error. Unknown job types return 400 before the mapper can treat them as imports.
  The internal queue rejects new import and standalone postal jobs before insertion.
  A worker that receives an existing job of either type requests failure without processing its data. The queue still fetches the stored job.
- All four new regression checks failed before the repair. All 18 focused tests passed after it.
  Fictional data covered signed-out and signed-in requests, queued work, unsupported types and an unrelated export request.
  The separate order route passed the simulated 501-row upload, partial write and owner-only reload checks.
- `npm test -- --reporter dot --no-color` passed all 595 checks. Full application and separate changed-test TypeScript checks passed.
  ESLint initially reported four warnings. After cleanup all nine touched TypeScript files passed with zero warnings.
  No application UI changed. The native browser was available. No signed-in browser rehearsal was repeated.
- The sandbox could not resolve Google Fonts for Inter. The network-enabled local build generated 112 pages.
  Supabase Realtime still references `process.versions` in the Edge runtime. Verify hosting compatibility before release.
  Tested the local build on loopback port 3010. Both standalone routes, the direct import job and order upload returned 401 without a session.
  An invalid job type returned 400. The temporary server closed after all five checks.
- The December 18 YLS inbox review found only an [automatic reply](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a2826acb64397fd) to the ten-question follow-up.
  The earlier API link was already reviewed. Keep the [matching notification and supplier checks](../dev-docs/redstone-requirements.md#outstanding-supplier-evidence) open. No message was sent.

**Recovery and limits.** Keep standalone imports closed. Review any historical completion against persisted rows before retrying.
Do not replay uncertain jobs. Reopening requires approved list policies and verified writes, counts, exclusions, reload and interruption recovery.
Both permission proposals remain rolled back. No supplier or production approval changed.

## Check Letter window review

**December 17, 2026 · P0.5 / P0.9 · B1 / B2 / B5 · Revision 2026-12-17.6**

Windows, Node 24.22.1, local working files on `codex/repair-customer-orders` at `957c4a9`. Earlier work remains uncommitted.
Rob approved the [separate fictional case](../tests/orders/README.md#separate-check-letter). The primary Yellow Letter and postcard test inputs stayed unchanged.

- Used a portrait 8.5 × 11-inch PDF and a dashed guide above a void, non-negotiable bottom sample.
  No financial details, customer information, signature or real check entered the fixture. Fold instructions remain unset for Redstone.
  Checked three fictional Yellow Letter retail amounts. A missing rate gives no quote. Actual supplier costs remain unknown.
- `node tests/orders/check-letter-proof.mjs` checked one page per example, the sample markings, separation guide, text and rendered pixels.
  All four lines matched the expected fictional window. An 18-point horizontal shift failed all four positions while the text remained visible.
  A solid stripe failed the street check despite complete extracted text. The independent reference covered the entire opening at 144 dpi.
- The built-in browser verified all three examples on the isolated local preview at 1280 and 375 pixels.
  The full sheet and window detail used the same rendered image. Keyboard selection restored the aligned case.
  Every case retained the production hold. No console warnings, browser errors or failed responses appeared in the ten monitored requests.
  The preview returned HTTP 200 and stopped after testing. Its generated files remain in the ignored local cache.
- Four focused tests passed. `npm test -- --reporter dot --no-color` passed all 592 tests.
  The four-file test type check, `npm run typecheck:full -- --incremental false --pretty false` and ESLint on six files passed.
  The isolated preview compiled. No application bundle or production route changed.

**Limits and recovery.** Redstone’s reported experience with similar work does not verify this product.
Hold until [supplier evidence](../dev-docs/redstone-requirements.md#outstanding-supplier-evidence) establishes the actual window, stock, perforation, machine compatibility, insertion and proof release.
Keep revisions separate. Recheck the inserted proof before manual approval. No orders, vendor contact, payments, printing, publication or deployment occurred.

## Yellow Letter fold sequence

**December 17, 2026 · P0.5 / P0.9 · B1 / B5 · Revision 2026-12-17.5**

Windows, Node 24.22.1, local working files on `codex/repair-customer-orders` at `957c4a9`. Earlier work remains uncommitted.
Rob clarified the [folding instructions](../dev-docs/redstone-requirements.md#yellow-letter-quarter-fold) for the fictional order.
The old fixture recorded two half folds. The new test first failed because the old instructions lacked paper choices and fold directions.

- Use an 8.5 × 11-inch portrait sheet of canary-yellow notepad paper or white paper. Neither is a confirmed supplier stock.
- Bring the left and right edges together first. The vertical crease runs parallel to the 11-inch edge. Check 4.25 × 11 inches.
- Bring the top and bottom edges together second. The horizontal crease crosses the first at a right angle.
  Check the nominal 4.25 × 5.5-inch result. Only checking the final size would miss a reversed sequence.
- The fixture derives dimensions from the designer sheet, excluding bleed and marks. All four local letter reports carry the same instructions.
  Keep physical fit in both envelopes and Redstone’s procedure unverified. Preserve the original order and hold for supplier review if evidence differs.
- All 25 focused tests passed, including local proof rendering, size preferences, substitution holds and postcard regressions.
  `npm test -- --reporter dot --no-color` passed all 588 tests. `npm run typecheck:full -- --incremental false --pretty false` and the nine-file test type check passed.
  ESLint passed on the three changed TypeScript files. The 10-file review found no issues.
- Only the isolated test instructions, assertions and documentation changed. No customer selector, application build or browser changes were needed.
  Supplier contact, payments, printing and deployment remain disabled. The pilot stays closed.

## Yellow Letter and ivory invitation preview

**December 17, 2026 · P0.5 / P0.9 · B1 / B2 / B5 · Revision 2026-12-17.4**

Windows, Node 24.22.1, local working files on `codex/repair-customer-orders` at `957c4a9`. Earlier changes remain uncommitted.
Rob selected the Yellow Letter as the primary fictional order. He then confirmed that either size can be a preference.
The [local test guide](../tests/orders/README.md) gives the commands, examples and expected wording.

- The initial default-case test failed because the old entry point ran postcard checkout. It now loads that regression only for explicit postcard cases.
- Rendered the existing Yellow Letter template with one fictional recipient. Checked front and back text in the saved PDF streams.
  Verified the two successive half-fold instructions. No physical fit, stock, envelope artwork or supplier proof was validated.
- Both A6 and A7 run through 16 stock combinations each, with and without a strict requirement.
  Substitution requires the preferred size to be confirmed out and the other ivory size confirmed available.
  Unknown preferred stock, no confirmed alternative and strict requirements hold. Selected envelopes still need layout and supplier review.
- The built-in browser exercised the isolated checkout on loopback port 3010 at 1360 and 375 pixels.
  An initial arrow press moved focus without selection. Switched the isolated preview to native radio inputs.
  Verified the standard label, default A6, both exact notes and label clicks. Eight consecutive arrow changes selected the expected size and note.
  Both 14-pixel notes fit in two phone lines without clipping. Seven monitored responses passed on the final run.
  No browser warning or error appeared. The temporary preview stopped.
- The separate test type check found an inferred literal `false` return type on the provider gate.
  An explicit boolean return type allows the test substitute. The emitted JavaScript matched the original. Spending remains blocked.
  No public route imports the preview. No public strict-size option was added.
- 41 focused order and coverage tests and 20 validation tests passed. The six postcard checkout scenarios remain intact.
  `npm test -- --reporter dot --no-color` passed all 587 tests. `npm run typecheck:full -- --incremental false --pretty false` passed.
  The nine-file test type check and nine-file ESLint check passed again after the isolated radio change.
  The local preview compiled and returned HTTP 200. No production rebuild was needed for the isolated test UI and type-only correction.
  Reviewed 16 files for new whitespace, conflict markers, secrets, broken references and unintended changes.

**Remaining evidence.** See [Redstone checks](../dev-docs/redstone-requirements.md#outstanding-supplier-evidence).
Hold unknown availability. Preserve the preference and recheck actual artwork for each size. Do not transfer approval.
Keep production approval manual and the customer pilot closed. Rob deferred Kim’s handoff drill.
No customer access, external messages, supplier requests, WordPress changes, AccuZIP activation, payments, printing or deployment occurred.

## Local validation policy and backup coverage

**December 17, 2026 · P0.4 / P0.8 / P0.9c · B3 / B4 / B9 · Revision 2026-12-17.3**

Windows, Node 24.22.1, Next.js 15.5.14. Local working files on `codex/repair-customer-orders` at `957c4a9` include earlier uncommitted work.
The commit alone cannot reproduce these results. Rob authorized local implementation only.

### Decisions and limits

- The [pilot policy](../dev-docs/pilot-policy.md) replaces the proposed standalone fees and credits for the supervised 4 x 6 mailing. Both separate amounts are zero.
- Count the header per AccuZIP’s December reply. Estimate costs from the earlier price schedule. No account test or current invoice verified these estimates.
- The server uses fictional drafts. One new check consumes the draft allowance across revisions. Five total batches or $20 stops new reservations.
  Preserve uncertain costs and failed attempts. Require original evidence for recovery. Reuse qualifying results at no expense. Review estimated losses.
- Disabled GET and POST on the standalone validation route. New and queued address jobs cannot return simulated success.
  The older asynchronous spreadsheet path no longer records simulated postal results. It still references `mailing_lists.user_id`.
  Generated types show `created_by`. Mock tests did not verify this older path against a database. Check it separately before use.
- Rob designated Kim as backup. The private local setting holds the contact. The example file contains no contact value.
  The [restricted desk](order-incident-response.md#backup-drill) permits holds, acknowledgment, notes and escalation on fictional incidents only.
  The server requires a confirmed local identity. No invitation, role grant or database change occurred.

### Pilot verification

- 79 focused tests passed. `npm test -- --reporter dot --no-color` passed all 577 tests.
  The eight-file test type check and `npm run typecheck:full -- --incremental false --pretty false` passed.
  ESLint checked all 31 scoped JavaScript and TypeScript files. Four existing unused-symbol warnings remain in the jobs route and processor. No errors.
- The isolated route fixture exercised 122 requests with substituted clients and zero fetch calls.
  It rejected mismatched identities, admin actions from the backup, forged costs, stale revisions and requests outside local development.
- The built-in browser used fictional identities and temporary history on port 3010 at 1360 and 375 pixels.
  A missing receipt reserved $4 and stopped new checks. Matching it kept the expense. A revised list consumed no second slot.
  Five batches used the simulated $20. A sixth stopped. A verified single result still qualified for reuse.
- On YLS-1039 the backup placed a hold, acknowledged the incident, added a note and escalated. The admin view retained the hold and all 14 actions.
  The desk showed the event summary without raw note text. Desktop and phone layouts fit. No browser errors or failed requests appeared in 41 network events.
  The preview stopped. No real account signed in and no alert was delivered.
- `npm run build` generated 112 pages. Supabase Realtime still warns about `process.versions` in the Edge runtime. Verify before hosting.
  On the local production build, both review APIs returned 404 for GET and POST. Standalone validation returned 503 for both methods.
  All six responses prevented caching. Both signed-out pages redirected to login with 307. The catalog returned 401. The temporary server stopped.
- The backup contact was absent from all 240 public build assets. Git ignores the private local environment file.
  The 40-file scope check covered links, new whitespace, conflict markers, credentials and the private contact.
  Initial flags were two pending history links, an unchanged example placeholder and pre-existing trailing spaces. Compared them with the baseline and verified the final links.

### Remaining restrictions and recovery

Keep the pilot closed. Rob approved no spending or AccuZIP trial activation. No provider job, payment, approval, vendor message, release or deployment occurred.
Both list permission changes remain rolled back. Maintain the four-hour approval cutoff and confirm capture before printer handoff.
Keep supplier production on hold pending separate written approval. Preserve original evidence, history and receipts after any failure.
Reload after a conflict. Do not reset counts, retry an unknown expense or clear a payment or printing hold on missing evidence.

Next, confirm staffed hours and rehearse the handoff with Kim. Verify real delivery separately.
Before any paid validation, bind reservations to authorized drafts and verify shared limits across servers.
Reconcile two validation receipts and nine payment records. Redstone’s merged proof, matching notification, hold, costs and recovery remain open.
Rob already sent the follow-up.

## Local shadow review

December 17, 2026 · Revision 2026-12-17.2 · P0.3, P0.4, P0.7–9c, G1, G4 and G6. Local Windows workspace on `codex/repair-customer-orders` at `957c4a9` with existing uncommitted work. Node 24.22.1 and Next.js 15.5.14. The base commit alone does not reproduce these results.

Rob confirmed he sent Marquis the ten-question follow-up in the side chat. No duplicate message. Track the [matching API notification example](../dev-docs/redstone-requirements.md#outstanding-supplier-evidence) with the corresponding fictional merged proof and record. The guide describes form callbacks. It cannot verify this account's delivery, revision identity, mandatory hold, written decision receipt or recovery. No real proof was ingested.

### Administrator review

- The [local Stage 3 exercise](../dev-docs/redstone-proof-review.md#local-exercise) uses six offline PDF comparisons and twelve fictional orders. It preserves the original, list, expected merge, supplier examples and revision history. No customer uploads, live acceptance keys, production decisions or delivery channels are present in the dashboard.
- The first generated back-side comparison exposed nonfinite vertical coordinates. Fixed the pixel bounds and verified the ZIP and price markers. Rule changes recheck measured background noise only. Regrading updates discrepancy counts and records grade changes. An edited correction cannot silently disappear.
- The first revision simulation always returned an exact match. The address scenario now repeats an error, introduces a different error and then resolves both. In a separate scratch exercise, all 13 actions replayed against the generated files. Four successive revisions received D, D, D and A. A repeat ZIP issue remained blocked. The corrected address with a changed price also remained blocked.
- Signed-in development administrators can inspect the fictional queue. A super admin plays the lead reviewer in this exercise. The service rejects unsupported actions and mismatched job, proof, state, evidence or draft versions. The emergency stop blocks pending and new positive decisions. An urgent acknowledgment cannot release a hold. Only local email previews are available.
- Each local command has an exclusive record and a separate checksum of its result. The second record catches a lost final entry, which a chain alone cannot detect. Missing or inconsistent data stops review. Removing both local copies could still erase evidence. Real use requires independent, private and durable audit storage.
- The checkout check runs before a new payment authorization and proof approval. A credential alone cannot enable a fresh paid address check. Eligible reuse and recovery remain available. Staff cannot submit or retry an unverified printer order. A proof-only request stays separate from production.

### Local review checks

- The isolated route fixture exercised 46 requests through the application authentication and authorization checks with substituted database and storage clients. It rejected signed-out users, non-admins, cross-origin updates, stale decisions, invalid settings and nonlocal operation. It made zero fetch calls.
- The built-in browser exercised the actual dashboard components with a fictional super admin, an isolated test server and in-memory changes. No actual administrator signed in. The original sandbox listener timed out. The separate test shell needed an absolute Tailwind configuration path. The loopback retry on port 3010 returned HTTP 200 for the page, fixture and hold examples.
- At 1440, 1360 and 375 pixels, checked the queue, keyboard navigation, both faces, linked zoom, original and expected merge, overlay, difference view and markers. Reviewed a draft, a repeated error, a historical revision, an unreadable proof, the empty automatic approval queue, a manual decision, an acknowledgment, holds and pause/resume. Ten local actions survived a reload of the test shell. Fixed the initial phone menu overlay and verified open and close. Both printer hold messages were visible. The final browser checks recorded no console errors or failed requests. Stopped the temporary server.
- `node scripts/check-redstone-proofs.mjs` passed the matching proof, 13 changed PDFs, incomplete evidence, decoder failure and correction recovery. `node scripts/generate-shadow-proofs.mjs --check` reproduced grades A–E and both saved checksums. Both runs made zero fetch calls. Barcode artwork remains a stand-in.
- The separate test type check exposed an empty-array assertion that narrowed subsequent payment calls to `never`. Checking the length preserves the empty-log assertion. The focused command initially omitted checkout because it used a nonexistent filename. The checkout suite is `tests/orders/checkout-attempt.test.ts`.
- The corrected focused run passed 76 tests including six checkout scenarios and four customer review checks. ESLint passed all 39 scoped code and test files. The final `npm run typecheck:full -- --incremental false --pretty false` and the separate TypeScript check for 13 test sources passed.
- `npm run build` passed locally with telemetry off and font access. The final build generated 111 pages. Its manifest listed 155 routes. Supabase Realtime still warns about `process.versions` in the Edge runtime. Verify hosting separately.
- On the local production build, GET and POST to `/api/admin/proofs/shadow` both returned 404 and private, no-store headers. A signed-out dashboard request redirected to login with HTTP 307. The catalog returned 401. The temporary server stopped. No hosted endpoint was tested.
- The first full run during the build passed 549 tests. The designer print preview exceeded its 15-second timeout. The cause remains unconfirmed. Two additional receipt tests then passed. With the build finished, `npm run test:single -- "Designer print preview"` passed in 6.1 seconds. The final `npm test -- --reporter dot --no-color` passed all 552 tests in 37 seconds. No assertion or timeout was relaxed.
- Scoped `git diff --check` passed with Windows line-ending notices. Checked all 46 scoped source, test and documentation files including untracked files. The check found no missing local references, conflict markers or credential patterns. The generated fixtures, preview and review data remain ignored.

### Recovery and pending approvals

Pause and preserve the original order, payment, artwork, list, proof versions, history and receipts. Reconcile the original request before any retry. Restore only a verified matching set if a file is lost. Never infer permission from a local review. The customer must approve the proof before capture. Confirm successful capture before a proof-only handoff. Require a verified final proof and separate written production approval.

Pending items include supplier evidence and pricing, the previous nine payment records, two validation receipts, spending terms, backup coverage and separate authorization for real data, hosted changes and release. Both list permission changes remain rolled back. No schema, environment, permission or Git history changes in this revision. No customer access, paid check, real financial transaction, printer submission, external email, production approval or deployment.

## Redstone proof preparation and comparison

**December 17, 2026 · P0.0c, P0.3–P0.9b, G2, G6, B1–B6, B9 · Revision 2026-12-17.1 · Codex**

Windows, Node 24.22.1, local working files on `codex/repair-customer-orders` at `957c4a9`. Used the isolated `local-4x6-20261217-1` candidate and fictional inputs. The existing worktree includes earlier uncommitted changes. The Git revision alone cannot reproduce these checks. No migration or permission changes. Both list changes remain rolled back.

### Supplier, owner and technical evidence

- [Marquis accepted the submitted PDF](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a280c4d9c1e774d). The sample uses 100# dull cover 4/1. Acceptance covers the artwork and geometry. No merged proof or production decision followed from it.
- [Rob's business requirements](../dev-docs/redstone-requirements.md) settle sender ownership, recipient merge, postage and barcodes. They retain the P&L postage. They also cover the 5 x 7 bleed, 6 x 11 guide and separate invitation envelope and letter requirements.
- The public documentation redirected to sign-in. After Rob signed in, the built-in browser showed the [current API guide](https://redstonemail.com/apis/documentation). Sections 7–12 and 17–19 supersede the July and August assumptions for simulation. They describe stored sandbox orders, duplicate checks, HTTP 201 receipts, proof URLs, a current key and approval or reasoned denial. No order, callback, proof download or decision endpoint was tested.
- The guide leaves the YLS production hold, authenticated job and revision link, lost receipts, nonbilling and exact account configuration unresolved. The sample proof event lacks an order ID and revision. Rob is preparing the [follow-up questions](../dev-docs/redstone-requirements.md#next-email-to-marquis). No email was sent.

### Local findings and recovery

- Reproduced duplicate return addresses, glyph overhang and inconsistent handling of unit identifiers such as APT #8. Added checks for visible duplicate sender text and printed width. Normalize the unit marker for possible duplicate and exclusion detection. Keep exact validation reuse checks separate. Unusual spellings or layouts can still need human review.
- Bind the color option to the server-saved artwork and quote. Use a black sender for a neutral back. Preserve color on a colored back. Verify the option on approval, staging, retry and acceptance. The simulation uses two distinct designs. It does not recolor an approved file or change rates. Supplier stock equivalence, ink separation, postage mapping and both print costs remain open.
- Updated simulated order fields and matched the receipt to the original external ID and environment. Reject conflicting replies and historical success shapes. The first recovery fixture used a placeholder digest. It now rebuilds the approved manifest and tests changed files, order, assignment, purpose and printer. A status change cannot take a proof preparation job into production.
- Keep the original customer approval and immutable copies of the source, PDF and list in the exercise. Check a separate merge against one fictional CSV record. A batch, missing evidence or failed extraction needs review. [Proof stages and thresholds](../dev-docs/redstone-proof-review.md) distinguish this simulation from live operation. No live OCR, AI, dashboard, proof database or decision transport was added.
- PDF.js inserted a nonprinting spacing run between the sender and postage. Excluding only synthetic zero-height whitespace allowed the correct merge. An independent review then reproduced duplicate decisions across instances and per-page noise allowances. Both regressions failed before repair. Keep one review history per job in each registry and count changed pixels across the entire proof. Hold even matching PDFs when their address differs from the approved list.
- **Recovery.** Pause both handoffs. Preserve the approved bytes, ordered list, quote, hold or capture, job, key association, every proof revision and any pending decision. Reconcile the exact supplier and payment references before proceeding. Do not resend, switch printers or collect again. Changes to customer content require new customer approval.

### Verification on December 17

- The six isolated checkout scenarios and four customer review tests passed. These included manual, upload, saved and reused sources, interrupted approval, rejection and cancellation. The approved path captured once before requesting one simulated handoff.
- The final focused proof run passed 27 tests. `node scripts/check-redstone-proofs.mjs` verified the matching file, 13 changed PDFs, missing reference, decoder failure and a ZIP+4 correction through a second revision and simulated receipt. Original bytes were unchanged. Zero fetch calls. The barcode comparison covered a drawn stand-in only.
- The initial application and test type checks caught a redundant boolean comparison after the server had already excluded sandbox mode. Store the verified flag directly. The final `npm run typecheck:full -- --incremental false --pretty false` and separate TypeScript check of 13 test files passed. ESLint passed on all 32 changed code and test files.
- `npm test -- --reporter dot --no-color` passed 515 tests after the independent review fixes. The Windows and Ubuntu CI workflow runs Mocha on Node 18. Run the separate PDF.js exercise on Node 22.13 or later. Deployment runtime compatibility remains open.
- The sandbox build could not fetch Inter from Google Fonts. The local retry of `npm run build` with font access and telemetry off passed. The output manifest contained 153 application routes and no Redstone proof or decision endpoint. The previous Edge runtime warning remains an open hosting check. This build does not certify hosting. There was no UI, database or permission change. The browser check covered the signed-in supplier guide. No additional application UI or SQL assertions ran.
- Scoped `git diff --check` passed. Git reported LF to CRLF notices on Windows. Checked all 39 scoped files, including untracked files, for missing local references, conflict markers and credential patterns. Prior changes in dependency manifests, environment examples and generated database types remain outside this work. No Git operation changed the branch, index or history.
- Checked the empty product catalog, Stripe test prefix and blocked Redstone setting locally without displaying credentials. A separate code guard blocks both vendor paths and direct Redstone submission. No paid validation, actual payment, customer pilot, supplier submission, production approval or deployment.
- Keep the previous payment records, missing validation receipts, unresolved costs, owner fee policy and backup assignment open. The next evidence is a fictional merged proof with its revision, delivery and hold details. Obtain separate authorization before any supplier rehearsal.

## Postcard text and proof verification

**December 15, 2026 · P0.5, P0.9 and G6 · Revision 2026-12-15.14 · Codex**

Windows, Node 24.22.1, local changes on `codex/repair-customer-orders` at `957c4a9`. Used the static landscape candidate `local-4x6-20261215-2`, synthetic orders and simulated payments. No provider request for production, payment action, migration, deployment or outbound message. The two list changes remain rolled back.

### Supplier evidence

- The local copies of the ZIP and sample were readable. All 24 PDFs passed the archive integrity check. Both pages of `postcard 6x4 safe.pdf` matched the [recorded trim, bleed and crop axes](#december-15-redstone-response). The guide's sheet includes space outside the bleed. Keep ¼ inch inside trim for copy.
- Protect the full labeled 4-inch-wide by 2-inch-high block flush with the bottom and right trim. The shading measures only 1.97 inches high. The upper block measures 0.80 by 0.84 inches, inset ¼ inch from the top and right. These upper dimensions are measurements. The sender allowance and extra clearance for long addresses remain provisional.
- At 5:57 p.m. Eastern, Marquis explained that he meant to include a colleague on the earlier forward. Verified Rob's 6:13 p.m. follow-up in Sent. It asks who adds each mailing element, which 6 x 11 guide applies, the 5 x 7 bleed, A7, folds and matching barcodes. Await answers. No repeat request.
- Keep the pilot closed. Require written acceptance of the exact file and a merged proof with a long address, unit and ZIP+4. Confirm the non-gloss stock and postage codes, costs, quantity limits, approval procedure, test submission and recovery after an uncertain result. Neither the forward nor the template proves acceptance.

### Local checks

- The [designer](../components/designer/preflight/preflight-rules.ts) and [checkout](../lib/orders/postcard-4x6.ts) both accepted a box that ended at the protected boundary. At 300 dpi, a lowercase g extended 0.063 inch past it on both faces. The [shared height check](../components/designer/mail-spec.ts) accounts for the PDF's centered Helvetica baseline. Regular and bold tests rejected size 150 in a 158-unit box. At size 120 the text cleared each boundary by 0.107 inch. This test uses local PDF rendering.
- A simulated change covered the delivery block while preserving both pages and all page boxes. The test updated the filename, revision and checksum together. Approval originally reached simulated capture. The [production check](../lib/orders/recheck-production.ts) now compares the stored bytes with a fresh render of the verified order. The [test](../tests/orders/postcard-proof.fixture.ts) stopped changed files at approval and handoff. A failed render returned HTTP 409. Correct artwork recovered from a lost payment response with one simulated capture and one dispatch request.
- The first comparison used four sender lines and detected the missing unit. With the original five lines, both renders matched all 2,129 bytes sent for review. The reference digest remains unchanged. No printer file was replaced.
- The first browser connection timed out inside the sandbox. The built-in browser then verified the actual preflight panel with synthetic inputs on a separate local server. At 375 and 1280 pixels, tested both faces, selection and recovery without horizontal overflow. The reload returned six HTTP 200 responses with no failed requests or console warnings or errors. Stopped only the temporary server.
- Fixed the test's foreground color and explicitly typed the text element after the first checks failed. All 32 focused tests passed. ESLint passed on eight TypeScript files. Full application TypeScript and separate checks of four test files passed. The full suite passed 483 tests.
- The production build generated 110 pages. The existing Edge Runtime warning about `process.versions` remains. Of 222 browser files, 17 referenced port 42440. None referenced 62440 or matched a Stripe server key pattern. The review covered 11 files, including untracked sources. Git reported line ending notices for two Markdown files.

**Recovery.** A renderer change can produce different bytes for the same order. Stop capture and printing on any mismatch. Retain the original PDF, quote, payment and dispatch references. Check the original charge and supplier status before retry. Require a new proof and approval for changed artwork. Never overwrite the approved file.

## Validation fee review and batch recovery

**December 15, 2026 · P0.4, P0.5, P0.8, P0.9, B3, B4 and G6 · Revision 2026-12-15.13 · Codex**

Windows, Node 24.22.1, local changes on `codex/repair-customer-orders` at `957c4a9`. Reviewed existing correspondence, the supplier's published policy and local aggregate counts. Used simulated supplier responses. No customer prices changed. No provider job, charge, credit, communication, migration or deployment.

### Recommendation for owner review

Include validation in the price of supervised 4 x 6 mailings during the pilot. Defer standalone sales and separate credits. Reuse eligible results first. For new checks, limit the trial to one approved batch per draft, five batches in all and a $20 total validation budget. Stop at the first limit. Confirm the supplier cost before each run. Hold unknown costs, losses and orders below the approved minimum contribution for review. These proposed limits confer no spending authority.

The [original proposal](#validation-fee-proposal-for-rob) gives the full $3 back at 60 mailed pieces and the full $8 at 160. Larger qualifying mailings cost the customer the same under either model. The separate purchase mainly changes prices for small orders, rejected addresses and abandoned jobs. At 60 pieces mailed, increasing the submitted count from 199 to 200 adds $5 to the customer's cost. The alternative leaves YLS responsible for unused checks. Measure that cost during a limited pilot before considering wider access.

The February 3 supplier quote lists $1 through 199 records and $4 for 200–1,000. The [Direct Mail API pricing page](https://accuzip.com/products/restful-api-for-data-cleansing-and-direct-mail/direct-mail-api/) bases tiers on the uploaded file. The [usage policy](https://accuzip.com/products/restful-api-for-data-cleansing-and-direct-mail/direct-mail-api/usage-policy/) bills the first full download per job. It also sets monthly usage conditions and possible extra fees. The December 15 inquiry asks whether headers count, among other billing questions. Do not assume free jobs. If a header counts, 199 addresses could cost $4 and 1,000 could cost $6.

The [comparison](../lib/orders/pilot-economics.ts) uses the [non-gloss First Class estimates](#postcard-costs-and-mailing-layout). Customer totals include postage and any net validation fee. Contribution deducts printing, postage and the assumed provider expense. It excludes processing, support, taxes, setup fees and overhead. Fractional cents are retained.

| Submitted | Mailed | Assumed expense | Customer with proposed credit | Customer with validation included | YLS contribution with validation included |
|---:|---:|---:|---:|---:|---:|
| 4 | 1 | $1 | $4.20 | $1.25 | −$0.535 |
| 5 | 2 | $1 | $5.40 | $2.50 | −$0.070 |
| 10 | 10 | $1 | $15.00 | $12.50 | $3.65 |
| 199 | 60 | $1 | $75.00 | $75.00 | $26.90 |
| 200 | 60 | $4 | $80.00 | $75.00 | $23.90 |
| 200 | 0 | $4 | $8.00 | $0.00 | −$4.00 |
| 250 | 249 | $4 | $311.25 | $311.25 | $111.785 |
| 250 | 250 | $4 | $227.50 | $227.50 | $74.75 |
| 1,000 | 1,000 | $4 | $760.00 | $760.00 | $161.00 |

The zero-mail row assumes completed validation and no refund. A failed check earns no fee. At $0.465 per small-run piece, three mailed pieces cover $1 and nine cover $4 before other costs. These are arithmetic thresholds only. One verified address can still qualify through reuse. Fresh single-address requests remain excluded. If the eligible count falls from 250 to 249, First Class costs the customer $83.75 more. Requote and obtain fresh approval before any hold.

Checked all 501,498 combinations of 2–1,000 submitted addresses and zero through the submitted count mailed. The difference in customer totals and contribution matched the retained fee throughout. These combinations carry no assumptions about actual demand. Separate tests cover failed checks, cached results, cumulative refunds, numeric limits and repeated calculations. A refund cannot overlap a credit. A refund after mailing leaves physical costs intact. This simulation does not issue money or establish ledger recovery.

### Local verification and recovery

Two completed December batches in the local database had four and five rows. One and two addresses respectively qualified. Four other live-mode records reused earlier evidence. There were no private December receipts. The [December 13 record](#accuzip-verification-on-december-13-2026) also describes a provider test. Preserve the prior $3 reserve until each attempt is reconciled. Local counts cannot establish supplier charges.

The [operations report](../scripts/order-review.sql) initially missed a completed batch with no receipt. It now flags both original local batches. The [rollback drill](../tests/orders/order-review.ps1) covered skipped checks, reuse, jobs in progress, mismatched owners and fingerprints, pending receipts, completion and manual resolution of a legacy job. Detection took 60.36 ms. Scripted checks and recovery took 582.72 ms. The transaction rolled back. See the [receipt procedure](order-incident-response.md#missing-validation-receipts).

The [supplier client](../lib/api/accuzip/direct-mail.ts) could start certification or download results despite unfinished status. Four initial tests reproduced this. Additional cases found misleading success messages and incomplete progress. A pending job now polls only its existing status within the original time limit. An explicit failure stops the request. The [offline tests](../tests/lib/orders/accuzip-direct-mail.test.ts) also verified recovery of confirmed jobs without repeating certification. Preserve the original job and receipt. Check the supplier log before any retry.

### Printer response and file check

At 5:44 p.m. Eastern, Redstone forwarded the original review request back. The attached PDF matched all 2,129 bytes of the original sample. No merged proof, answers or file acceptance accompanied the forward. The standard footer requests written approval by email. The approval procedure for API orders remains open. No new message was sent.

### Validation review checks and limits

- The changed test files passed 23 focused checks. ESLint passed on the four changed TypeScript files. Full TypeScript and separate compiler checks of both test files passed.
- The first suite passed 480 cases. Further review reproduced a false completion on ambiguous messages and an unsafe total for an extreme expense. Both now have regression tests.
- The expanded suite passed 480 and timed out on the designer preview during the build. One separate preview run also exceeded 15 seconds. The next full run passed all 481. A diagnostic run spent 3.79 of 5.30 seconds setting up the DOM and loading modules before rendering. The unchanged isolated test then passed in 4.53 seconds. The cause of the earlier delays remains unconfirmed. No timeout or assertion changed.
- Both production builds generated 110 pages with the existing Edge Runtime warning for `process.versions`. Seventeen of 222 browser files reference 42440. None reference 62440 or match the Stripe server key pattern. No rendered interface changed.
- The local YLS database retained its 42 migrations, original list permissions, triggers and order counts. The ten-file review checked caller scope, PowerShell syntax, whitespace, identifiers and links. No receipt was created or resolved for a historical job.
- Keep new spending paused pending supplier reconciliation and owner approval. The proposed budget is only a recommendation. The manual report sends no alerts. Real delivery, backup coverage, the merged printer proof, payment reviews and customer rehearsal remain open.

## Address reuse and shipment review

**December 15, 2026 · P0.4, P0.5, P0.7–P0.9 and G6 · Revision 2026-12-15.12 · Codex**

Windows, Node 24.22.1, local changes on `codex/repair-customer-orders` at `957c4a9`. The owner authorized one supplier email. No customer data, paid validation, payment operation, printer job, permission change or deployment.

**File review.** Sent the six numbered questions to Redstone at 4:55 p.m. Eastern. Verified one sent copy, one recipient, the saved Standard signature and the original 2,129-byte synthetic PDF. The message requests a merged proof, file acceptance, order codes, cost limits, safe API testing, receipt lookup and written approval instructions. It requests a quote before any fee. It explicitly prohibits printing, mailing, charges and order creation. Keep the file on hold pending written confirmation.

**P0.4.** Two cases reproduced incorrect reuse when a rejection shared a timestamp with an accepted result. A ninth job or a job over 500 rows could hide that rejection. The [history check](../lib/orders/validation-reuse.ts) reads one extra metadata row. It still downloads at most eight jobs of 500 rows each. A positive result must be strictly newer than the first unread job. The [request handler](../lib/orders/validation-request.ts) and [recipient check](../lib/orders/recipient-check.ts) share this rule. The first focused run failed two checks. All 13 passed after the change.

**P0.8.** The [report](../scripts/order-review.sql) missed a missing shipment date and a shipped order without a dispatch. The [rollback drill](../tests/orders/order-review.ps1) reproduced both before their respective fixes. The report now flags missing or inconsistent dates and missing printer records. Tied dispatches within the same millisecond cannot establish acceptance. Campaigns require the matching vendor, order, shipment status and consistent dates.

The local drill on YLS port 42441 covered ten date cases, duplicate warnings, missing and tied records, a linked campaign, a missing printer identity and recovery. Detection took 128.76 ms. Scripted checks and recovery took 1,030.43 ms. The transaction rolled back. These figures exclude notification delivery and human response. The 42 installed migrations, original list policies, triggers and order counts remained unchanged. Neither pending list change was applied.

The read-only local report counted nine unmatched payments, nine missing proof records, two unknown hold deadlines, six captures without acceptance and one unresolved shipment notice. Findings overlap. None of these counts establish the outcome at the provider.

**Application checks.** All 25 focused cases passed, including the [request test](../tests/orders/validation-route.test.ts). Both disputed results returned HTTP 503 without a write or provider call. A result one millisecond newer remained eligible. Full TypeScript, separate compiler checks of three test files and ESLint on all four changed TypeScript files passed.

The first full suite passed 471 tests. After the additional request case, `npm test` passed all 472. The ten-file review covered report consumers, PowerShell syntax, whitespace, private identifiers and documentation links.

`npm run build` generated 110 pages. Of 222 browser files, 17 referenced 42440. None referenced the old port or matched the Stripe server key pattern. The existing Edge Runtime warning for `process.versions` remains. No interface changed in this revision.

**Recovery.** Preserve the draft when reuse is uncertain. Review the original validation before retrying. Follow the [shipment procedure](order-incident-response.md#shipment-records) for conflicting records. Keep orders paused until the supplier and payment evidence agree. Never repeat an uncertain job. The manual report sends no alerts. Backup coverage, delivery, cost approval, nine payment reviews and a complete customer rehearsal remain open.

## Customer recovery and browser verification

**December 15, 2026 · P0.0c, P0.3, P0.5, P0.7–P0.9 and G3–G6 · Revision 2026-12-15.11 · Codex**

Windows, Node 24.22.1, local changes on `codex/repair-customer-orders` at `957c4a9`. No live payment, email, vendor job, hosted change or deployment. No change to the approved migration set.

- The prior build generated 110 pages but still referenced 62440 in 17 browser files. Next loaded both approved URLs on 42440. Authentication and the payment projection returned HTTP 200. The payment query requested zero records.
- Before repair, canceling before proof generation could show a rejected proof. A generic failure also promised staff follow-up. [Customer recovery](../lib/orders/order-summary.ts) now distinguishes canceled holds from other failures. Conflicting payment evidence requires review. Customers receive a support contact and a warning before ordering again.
- A simulated interrupted update returned `shipped` even while the printer records conflicted. [Shipment checks](../lib/orders/customer-fulfillment.ts) now verify the authenticated owner, current order, latest printer assignment, dates, tracking and corrections. Missing or conflicting evidence shows “Needs review” and withholds tracking. No tracking number is required when both records agree there is none. List, detail and recent orders use the same check. The dashboard offers failed and review filters.
- Ran the actual list and detail route handlers against local Supabase in an isolated 42-migration stack. Two synthetic users had 60 orders and one order respectively. Verified 60 dispatch rows, two query batches, 15 individual cases and a 404 for an unrelated user. No private assignment or package fields were returned. Removed the isolated stack and volumes. The existing YLS ledger, permission checks and counts still matched.
- The built-in Codex browser displayed the real preflight and mapping components with synthetic inputs at 375 × 812 and 1280 × 800. The initial light theme made warnings difficult to read. Rechecked the corrected colors, keyboard activation, flips, clearing and restoring mappings, phone scrolling, units and ZIP+4. Reviewed sample recovery messages and badges. The browser reported no warnings or errors. Both test server runs served seven requests each without missing assets, including the shutdown identity check. The native client did not expose a separate network panel.
- The built-in browser already had a signed-in local session. Used the real Order History page for read-only checks. At a 375-pixel screen width, content measured 643 pixels with rows and 430 without them. The main dashboard column now shrinks to the viewport. Status and sort controls stack on phones and have accessible names. The table retains its own horizontal scroll.
- Verified the rebuilt page at 375 × 812 with rows and an empty filter result. Both controls fit. At 1280 × 850 they were side by side. The populated page width matched the available 367 and 1272 pixels respectively. Tested keyboard access, review and failure filters, sorting and reload. The browser logged no warnings or errors. Restored the viewport. Separate requests without a session returned 307 to login with the return path, and 401 for both order APIs. Stopped the temporary servers.
- Both corrected `npm run build` runs generated 110 pages. In the final 222 browser files, 17 used port 42440. None used the old endpoint or matched the Stripe server key pattern. The existing Supabase Realtime warning about `process.versions` in Edge remains. No hosted runtime was tested.
- The initial suite passed 467 tests. The new control-label test then caused the designer modal test to fail. Loading the order page before the test DOM affected the shared UI library. Moved that server render into an isolated [fixture](../tests/lib/orders/order-history.fixture.ts). All six checks in the affected files passed in both orders. The final `npm test` passed 468 tests. No timeouts or assertions were relaxed.
- `npm run typecheck:full` and direct TypeScript checks of five test files passed. ESLint on 15 changed TypeScript files found no errors. The dashboard layout still has existing unused imports for `Bell` and `Key`. The scoped review covered whitespace, identifiers, the ignored environment file and revision links. The 42-migration local installation retained both original list policies and the original order and attempt counts.
- Component checks, order history and separate authenticated API calls do not prove the complete signed-in checkout, notice delivery or printer acceptance. A local draft requests file review with a fictional sample. It authorizes no order or fee.

**Recovery.** If the browser bundle points to an unexpected endpoint, stop the local server. Verify both saved settings and the running project before rebuilding. Keep uncertain orders in review. Verify original receipts, payment and vendor assignments before correcting any records. Do not create a replacement charge or print job from a missing status.

## Local payment installation and printer template

**December 15, 2026 · P0.0c–P0.3, P0.5, P0.8–P0.9 and G1–G6 · Revision 2026-12-15.10 · Codex**

Windows, Node 24.22.1, Supabase CLI 2.83.0. Local changes on `codex/repair-customer-orders` at `957c4a9`. The owner authorized only the local payment migration. No hosted change, provider transaction, external message or print release.

### Installation and recovery evidence

- Docker identified the running YLS API on 42440 and PostgreSQL on 42441. Repository CLI settings still use 62440 and 62441. The app previously pointed to an inactive port. Both app keys matched the running stack. Rob approved using 42440. Only the two URL port numbers changed in the ignored local file. Next loaded both values. Local auth health and the payment schema read each returned HTTP 200. The latter requested zero rows.
- Verify the running project before future connections. If the local stack returns to the configured ports, verify its identity and keys before restoring both URL ports to 62440. Restart development and rebuild browser assets after changing public settings. Do not use an unverified endpoint.
- Compared all 41 installed versions. Used a temporary CLI work directory with those original files and only [20261215190229](../supabase/migrations/20261215190229_checkout_hold_charge.sql) added. Verified the file digest and ran `supabase migration up --local` there. The 42-version ledger, nullable charge column, unique index and hold constraint passed. Policy, grant, RLS and trigger checks matched the baseline. Order and attempt counts did not change.
- Both older list migrations, `20261215062508` and `20261215062702`, remain absent by instruction. Do not use a blanket upgrade or include older files without separate approval. The original team access behavior remains in the database. The designer owner checks do not replace those policies.
- Regenerated public types against that local database. Compared the output before updating the application. Only the three generated charge fields changed from the existing working copy. Preserved local aliases and re-exports.
- The payment and charge SQL checks passed inside rollback. The local incident drill detected the synthetic conflict in 17.69 ms and completed its scripted recovery checks in 72.31 ms. These numbers do not measure alert delivery or staff response.
- Ran [checkout-recovery.ps1](../tests/orders/checkout-recovery.ps1) against the installed database. The application routes used a single rollback transaction with simulated pricing, proof and external services. Lost authorization and capture replies, failed insert, lost link and retries produced one order, one simulated authorization, one capture and one handoff. Changed owners, amounts, charges, deadlines and conflicting decisions stopped. The rollback check found zero synthetic rows.
- An empty, disposable local stack applied the same 42 migrations. Twelve pairs of competing charge writes used independent HTTP clients. Each retained one charge through retry. Opposing capture and release decisions retained one winner each time. No actual charge or cancellation took place.
- Before the designer fix, an inactive list could return HTTP 200. The [recipient route](../app/api/designer/recipients/route.ts) checks active ownership again when loading records. The ID breaks timestamp ties. A signed-in synthetic XLSX upload and a fresh session returned all 501 rows across six pages. Leading zeros, ZIP+4 and units survived. Missing sign-in returned 401, invalid mapping 400 and unrelated ownership 404. Incomplete lists stayed hidden. This covered unrelated users, not all team grants. Removed the temporary server, isolated stack and synthetic volumes.

### December 15 Redstone response

Marquis supplied templates and confirmed crop marks, ¼ inch clearance, fixed mailing areas across postage types and “100# dull cover, 4/4” for non-gloss. Only the two faces in `postcard 6x4 safe.pdf` were used for this candidate. No customer artwork or supplier attachment was added to the repository.

- The drawn guides show a finished size of exactly 4 x 6 inches. Use 4.25 x 6.25 artwork with ⅛ inch bleed on every edge. The landscape PDF sheet measures 504 by 360 points, including space for marks. Trim is 432 by 288 at (36, 36). Bleed is 450 by 306 at (27, 27). The marked preview now reports the actual sheet size.
- Measure from the upper-left trimmed corner in inches. Protect the lower-right 4 by 2 inch delivery area beginning at (2, 2). The label takes precedence over its slightly shorter shading. Reserve postage at (4.95, 0.25), width 0.80 and height 0.84. Keep the earlier centered-address clearance for long addresses and the local sender allowance. Confirm ownership of sender, recipient, postage and barcode placement with a merged supplier proof.
- [Designer geometry](../components/designer/mail-spec.ts) and [checkout](../lib/orders/postcard-4x6.ts) share these areas. The new test first reproduced four missed overlaps. It now checks the back separately from the front and other formats. The API metadata check covered 48 PDF faces using simulated authentication and storage. Earlier product revisions failed before authorization. A changed product revision also stopped approval without replacing the proof.
- Repeated rendering of the synthetic sample produced SHA-256 `166fd5f7728e9cc33756b9ce0dc2cb8dd414e5d91dad9747dc0b2ba613ebf704`. Both faces had eight crop strokes outside bleed. All 232 characters stayed inside the safe area. Reviewed both faces visually. Poppler warned about local Symbol and ArialUnicode display fonts. The sample uses Helvetica.
- Keep the approved catalog empty. The test stock identifier does not establish equivalence to 100# dull cover. Verify order codes, quantity limits, final costs, merged placement, written approval requirements and receipt lookup. The template alone does not establish acceptance of an API order.

**Recovery.** Stop new attempts and handoffs on any mismatch. Preserve the additive column, original charge, hold, proof bytes, receipts and decisions. Reconcile before any retry. Require a fresh quote and approval when artwork or the product changes. Never replace an approved file in place. Review a forward repair separately before changing the database. Preserve all nine earlier payment cases in review.

## Original charge verification

**December 15, 2026 · P0.1–P0.3, P0.8 and G6 · Revision 2026-12-15.9 · Codex**

Windows, Node 24, `codex/repair-customer-orders` at `957c4a9` with local changes. The [historical review](#previous-stripe-test-account) identified missing charge evidence. All nine records already failed other checks. Isolated tests removed just the charge evidence from otherwise valid orders. The old code still contacted the simulated provider and accepted a simulated refund. A replacement charge with the same hold deadline also passed a retry.

- [Record the charge and deadline](../lib/payments/checkout-attempt.ts) in one conditional write. Reuse only the same pair. An absent database column, partial hold or mismatched charge stops checkout. Keep old attempts for review. Never assign a charge based only on its amount or deadline.
- Check the saved charge when linking an order, authorizing a proof decision, reserving a refund and releasing to print. The status route still serves an accessible proof when evidence is incomplete. It withholds the approval deadline and keeps charge IDs private.
- An independent review found that a notification could name one charge while a later lookup returned another. The regression test reproduced the incorrect link. [Webhook recovery](../lib/payments/reconcile.ts) now compares both references before saving the recovered authorization. A conflict leaves the receipt pending.
- The [additive migration](../supabase/migrations/20261215190229_checkout_hold_charge.sql) adds a nullable charge reference and enforces uniqueness across attempts. Existing table permissions remain unchanged. The [SQL test](../supabase/tests/checkout_charge.sql) checks access, incomplete writes, duplicates, competing writes and legacy rows.
- The [isolated rehearsal](../tests/orders/phase0-install.ps1) passed all 44 migrations and 15 SQL assertion files. A matching charge cleared the payment warning. Changing just the charge triggered urgent review. The transaction rolled back the last three migrations. The [incident drill](../tests/orders/order-review.ps1) also passed on the earlier YLS schema at 42441 and rolled back. The read-only preflight found 41 installed migrations, no checkout attempts and no charge column. The configured CLI port 62441 differs from Docker's 42441.
- The 30 focused checks passed before the notification repair. All 17 order payment tests passed after it. The final `npm test -- --reporter dot --no-color` passed 456 tests. The application passed `npm run typecheck:full -- --incremental false --pretty false`. The separate test check initially found incorrect type assumptions about empty arrays, sender fields, list sources and order status. All six changed test files passed after explicit checks. ESLint passed on all 11 changed TypeScript files.

The local `npm run build` generated 110 pages with the existing Edge warning about `process.versions`. Of 234 browser files, one contained a Stripe test publishable key pattern. None contained a Stripe server key pattern. The scoped diff, whitespace and identifier review covered 18 files. The running database and generated types remain unchanged. The isolated tests cover the migration and application separately. Signed-in checkout on the installed schema remains open.

**Recovery.** Keep checkout paused until the approved target has the new column and the application can read it. Verify the migration ledger before retrying a failed installation. Preserve all existing holds, charges and pending events. If a problem appears after installation, keep the column and correct the code or schema. Removing it could discard the only charge evidence. No test authorized a real transaction or release.

## Previous Stripe test account

**December 15, 2026 · P0.1–P0.3 and P0.8 · Revision 2026-12-15.9 · Codex**

Windows, `codex/repair-customer-orders` at `957c4a9` with local changes. Rob authorized nine exact reads with the previous server test key. The local YLS database on 42441 supplied the [previously reviewed references](#stripe-account-review) in a read-only transaction ending in rollback. The check verified the previous key differed from the active key. It made no account search, live request, retry or write.

| Local record | Previous Stripe test account | Outstanding checks |
|---|---|---|
| Two authorizations with unknown mode | One `canceled` and one `requires_capture`. Both showed zero captured. | The canceled charge showed a positive refunded amount that differed from the local record. The other test authorization still had a capturable balance. No release or capture was attempted. |
| Three captures with unknown mode | Three `succeeded` | One lacked enough owner and customer evidence to establish the link. |
| Four captures marked as tests | Three `succeeded` and one missing | The missing reference contains a fixture label. No exact match appeared in 1,078 checked project files. |

All eight matches had the requested intent ID, test mode, USD amount, manual capture and a linked test charge. Seven had matching owner and customer evidence. The six captured amounts matched the local records. None of those six charges showed a refund or dispute. The five records with previously unknown mode all matched test payments. The [December 13 simulations](#local-evidence) support investigating a test fixture. The date and amount cannot identify the missing payment.

**Containment.** None of the nine had a linked checkout attempt, stored charge ID or proof digest. Six local captures lacked recorded printer acceptance. The local payment and printer checks each rejected all nine in an offline replay of the required fields. Neither check called Stripe. A recorded dispatch alone cannot confirm a supplier outcome.

**Recovery.** Keep all nine in review. Preserve the canceled hold discrepancy, missing receipt and incomplete ownership evidence. Confirm the open test hold with the owner before any separately authorized action. Never change a historical record to make it pass. Keep the [verified YellowLetterShop keys](#yellowlettershop-test-connection) active. No order, configuration, payment or supplier record changed.

## YellowLetterShop test connection

**December 15, 2026 · P0.1 and G6 · Revision 2026-12-15.8 · Codex**

Windows, Node 24.22.1, `codex/repair-customer-orders` at `957c4a9` with local changes. Rob supplied both test keys through a masked local dialog. Stripe confirmed the server key belonged to the exact YellowLetterShop account Rob specified. The dialog changed only `STRIPE_SECRET_KEY` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` in the ignored local configuration. Unused alternate names still refer to earlier settings. Do not substitute them.

The installed Stripe SDK loaded the saved configuration in a new process. The account matched again. Rob approved a single empty test SetupIntent. The browser key retrieved the exact test object from Stripe. The server canceled it and verified the canceled status. No customer, payment method, live request, hold, charge or print job was involved. This checks the credentials. Actual checkout, webhook delivery and historical payment reconciliation remain separate.

The post-change `npm run build` generated 110 pages. One of 234 static browser files contained the new publishable key. None contained the previous publishable key or any of the three checked server keys. The build retained the Supabase Realtime Edge warning about `process.versions`. Git confirmed the local environment file remains ignored.

The configured local API port 62440 had no listener. Docker exposed YLS on 42440. A temporary loopback test on 3010 set the API URL for that process only. Signed-out GET and POST requests to the upload route each returned 401. The dashboard returned 307 to sign-in. The server exited. The configured URLs remain unchanged.

**Recovery.** If either key changes, pause payment tests until the account and pair are verified. Keep secrets in the ignored local configuration. Restart any existing local app process after changing keys. Never use the previous mismatched account as a fallback.

### Isolated database rehearsal

The [PowerShell rehearsal](../tests/orders/phase0-install.ps1) started a new PostgreSQL 17 container from the installed YLS image. It used no network, published ports or host folders. The disposable database started with an empty application schema. The local stack provided only selected managed Auth and Storage definitions. No customer records, files or active sessions were copied.

The stock image lacked the expected Storage ownership, table privileges, Auth sessions and combined claims support. The first role assertion failed because the image read only individual claims. The installed Auth definitions restored the expected behavior. No application assertion or policy was weakened. The test replaced legacy inner rollbacks with per-file savepoints inside a final transaction.

All 43 ordered migrations and 14 assertion files passed on the corrected setup and again with the saved script. The final two migrations ran inside the rollback transaction. The test verified that both new guard functions disappeared. The container removed itself. No running database changed. This verifies the SQL chain with local platform prerequisites. It does not verify a hosted migration or the complete managed service stack.

The preview server returned all four expected ZIP and unit pairs over local HTTP. Playwright again blocked the page with `ERR_BLOCKED_BY_CLIENT`. Browser layout, interactions, console, network and authenticated reload remain open.

## Upload visibility and payment deadlines

**December 15, 2026 · P0.0c, P0.1, P0.8, G2, G5 and G6 · Revision 2026-12-15.7 · Codex**

Windows, Node 24.22.1, `codex/repair-customer-orders` at `957c4a9` with local changes. The running YLS Docker project used API 42440 and database 42441. The application configuration still points to local port 62440. The checks explicitly targeted the running project. No hosted database, deployment or supplier action.

### Import and reload

- The [upload route](../app/api/orders/upload-list/route.ts) accepted an empty mapping before the fix. It now requires the same mandatory columns as the mapping screen. A blank cell remains available for review. A missing column, duplicate mapping or nested value fails before writing.
- Count each batch, then compare the active row count and the database counter before publishing the owner’s inactive list. Rollout depends on the [single counter trigger](../supabase/migrations/20261213042809_protect_customer_checkout.sql). A failed or partial write cannot return a successful upload. Confirm the original list after an interrupted response before submitting again.
- The [simulated route checks](../tests/orders/upload-list-route.fixture.ts) covered signed-out requests, two users, a 501-row upload, partial writes, a failed cleanup and reversed pages. Validation restored source order, both ZIP formats, a unit and a company. No provider received these records.
- Three [list query tests](../tests/orders/list-visibility.test.ts) failed before adding the active-list restriction. The separate local API check then returned `PGRST200` because the record query requested a nonexistent `record_tags` relationship. Removed that join. List tags remain separate. Both corrected queries returned HTTP 200 for a random unused ID. Exclusion checks still consider inactive lists.
- A separate local SQL test kept a 500-row upload inactive, added the last row and published exactly 501. The first run stopped on an ambiguous column in the verification query. After qualifying the record metadata, the owner saw 501 distinct positions and the other user saw zero. The unfinished list stayed hidden. Rollback left zero synthetic users, lists or records. The signed-in browser and a real multi-request save remain unverified.

### Incident drill

The [report](../scripts/order-review.sql) previously missed differences between the order and payment attempt deadlines. The expanded [rollback drill](../tests/orders/order-review.ps1) failed before the change. Missing, malformed or conflicting order deadlines now trigger urgent review. A matching deadline restores the internal reminder. It cannot establish customer approval eligibility. Independent review caught an instruction to contact the customer despite missing proof evidence. That instruction was removed.

The final local drill tested UTC offsets, precision, four-hour and five-hour boundaries, correction and completed captures. Detection took 18.24 ms. Scripted recovery checks took 94.98 ms. PostgreSQL confirmed rollback. The [operator guide](order-incident-response.md) covers escalation, manual review and a draft response. Neither the query nor the guide sends a message. Human acknowledgment, actual delivery and backup coverage remain open.

### Checks and limits

All 28 focused tests and all 454 tests passed with the project’s Mocha setup. Ran `npm test -- --reporter dot --no-color`, `npm run typecheck:full -- --incremental false --pretty false` and a separate TypeScript check on the three new test files. Changed-file ESLint passed with eight existing warnings for unused declarations and explicit `any` in `lib/supabase/mailing-lists.ts`.

The YLS Stripe connection listed the designated test account. Both the original local server key and the alternate restricted test key identified a different account. Preserve all nine unresolved references. Keep app payment tests paused pending verification. The December 15 supplier thread still contained only automatic replies. Keep checkout and printing closed.

## Stripe account verification

**December 15, 2026 · P0.1–P0.3 and P0.8 · Revision 2026-12-15.6 · Codex**

Windows, `codex/repair-customer-orders` at `957c4a9` with local changes. Rob approved one server test key check and five live payment lookups. The local YLS database on 42441 supplied the five distinct [unknown-mode references](#stripe-account-review) in a read-only transaction ending in rollback.

- **Account mismatch.** The installed Stripe client retrieved the account for the local development server test key from Stripe. Its ID differed from Rob’s confirmed YellowLetterShop ID. Both active development keys came from `.env.local`. The browser key has a test prefix. Its account remains unverified. No credential or configuration changed.
- **Live review.** The YLS Stripe connection used Rob’s exact account. Neither of the two authorization references nor any of the three capture references matched. The four test-marked captures stayed out of the live check. No other account was searched. No payment or order changed.
- **Recovery.** Keep payment testing paused. Verify a matched pair of test keys for YellowLetterShop, restart the local app and confirm its account before payment tests. Never put key values in chat, logs or project documentation. Keep all nine outcomes unresolved. The current mismatch cannot identify the historical account. Trace the original receipts and possible holds with approval before any action. Do not repeat a payment or printer request.

## Excel address import

**December 15, 2026 · P0.0c / G2 · Revision 2026-12-15.5 · Codex**

Windows, Node 24.22.1, `codex/repair-customer-orders` at `957c4a9` with local changes. The [Excel reader](../lib/utils/excel-parser.ts) returned a stored number without the format that displayed its leading zeros. Two regression tests failed before the repair. A displayed ZIP of `01234` reached the preview as `1234`. ZIP+4 also lost its separator.

- The reader now preserves explicit zero masks of 2–15 digits and the tested ZIP+4 formats on nonnegative safe integers. It leaves text and plain numbers alone. A plain `1234` still needs review. The reader cannot recover digits that the source file no longer stores or displays.
- The [workbook tests](../tests/lib/orders/persist-upload.test.ts) used synthetic XLSX bytes and a simulated save request. Preview, request rows, mapped columns and validation inputs agreed. Formula cells, missing records, duplicate headers and multiple populated worksheets failed as expected. A server error, interrupted request and partial count each prevented a successful save result.
- A separate transaction used the local YLS database on port 42441. The owner saw one active list with a count of two. Both ZIPs, unit labels and row positions matched. An unrelated user saw zero rows. Rollback left zero test users, lists or records. This checked database reads separately from the upload route. A signed-in browser reload remains open.
- All 18 focused tests and all 450 tests passed. Ran `npm test -- --reporter dot --no-color`, changed-file ESLint and `npm run typecheck:full -- --incremental false --pretty false`. A separate TypeScript check covered the new test using the Mocha configuration. Independent review found no further issue in this change.
- The local `npm run build` passed. Playwright blocked both loopback names on port 3010 with `ERR_BLOCKED_BY_CLIENT`. Separate HTTP probes timed out. The temporary server exited. JSDOM could not parse the bundled stylesheet. A separate check of the rendered `DataPreview` markup confirmed all four ZIP and unit pairs. Desktop and phone layout, interactions, console and network behavior remain unverified.

**Recovery.** The change affects future imports. Existing records remain unchanged. Check suspect addresses against the original worksheet before mailing. Preserve exclusions. Require fresh validation, pricing and approval after a correction. Keep uncertain saves on hold until the owner’s list and row count are verified.

## Stripe account review

**December 15, 2026 · P0.1–P0.3 and P0.8 · Revision 2026-12-15.4 · Codex**

Rob confirmed YellowLetterShop ending in `ijLY`. The refreshed YLS Stripe connection listed that exact account in both modes. This resolves the earlier [account selection issue](#local-incident-drill-and-recovery).

**Environment.** Windows, `codex/repair-customer-orders` at `957c4a9` with local changes. Verified the YLS database port 42441. Read the [review population](../scripts/order-review.sql) in read-only transactions ending in rollback. Both local development keys have test prefixes. Those prefixes alone cannot confirm the account.

| Local payment state | Local mode | Distinct references | Found in YLS test mode |
|---|---|---:|---:|
| Authorized | Unknown | 2 | 0 |
| Captured | Unknown | 3 | 0 |
| Captured | Test | 4 | 0 |

Stripe returned a missing payment for each exact reference. One test reference contains a fixture label. No exact reference appeared in the checked tests, scripts or migrations. Multiple rows fit earlier sample quantities and amounts. These clues cannot verify payment identity, capture, refund, dispute or hold status.

**Recovery.** Preserve all nine records. Resolve the two possible holds first. Obtain approval before live checks. Match the original account, mode, reference, owner, customer, amount, currency and charge. Verify proof and printer receipts separately. Never retry, capture, refund or print based on a local status or a failed lookup. No payment, order, configuration or supplier record changed.

## Phase 0 order readiness

**December 15, 2026 · P0.0b–P0.9, G1–G7 · Revision 2026-12-15.3 · Codex**

**Pilot closed.** The candidate is immediate, full-service US mail with customer-owned addresses, static 4×6 artwork and a non-gloss finish. Rob Speciale owns the decision. The catalog contains no approved products. No rate, stock, supplier, payment or release received production approval.

**Environment.** Windows, Node 24.22.1, Next.js 15.5.14, `codex/repair-customer-orders` at `957c4a9` plus uncommitted work. Reviewers used isolated payment, validation, email and printer substitutes. Only the internal report read historical local rows. All database writes used synthetic records inside transactions ending in rollback. No hosted writes, customer messages, printer submissions, charges or deployment.

### Results by case

| Case | Expected result and local observation | Remaining check |
|---|---|---|
| P0.0b / G4 · Quantity and options | Standard and discounted First Class require 250 deliverable postcards or 200 letters. Four postcard sizes and two letter formats passed boundary checks. A smaller list invalidates the bulk choice without replacing the stamp. The candidate uses non-gloss. A saved unsupported service requires a deliberate change. Unverified upgrade prices and delivery dates are hidden. | Confirm active prices, weight, finish, minimums and the full price shown through invoicing. A legacy 14 pt key does not prove 100 lb stock. |
| P0.0c · Campaign evidence | List and record views stopped inventing mailed counts, dates and statuses. They show campaign links and let users clear unsupported filters. The report caught a synthetic campaign with no shipment evidence. No local historical campaigns were available to reconcile. | Test persisted edits, imports, interrupted saves, totals and reloads across all remaining entry points. Keep unverified sends and list dialogs closed. |
| G1 / G2 · Lists | The local database still had permissive profile-based rules. The proposed migration restricted team access to active owners, admins and current grants. Anonymous users, stale memberships, unrelated users and a platform role alone received no access. A view grant allowed no writes. Edit grants allowed updates without reassignment, deletion or creation. Owner operations passed. Exclusions survived attempts to change status, change addresses, delete, restore and reimport. | Stored policies remain unchanged. Verify a fresh installation and account removal, export, retention, shared access and correction of mistaken exclusions before rollout. |
| G1 / P0.1 · Account matching | A rejected bearer token previously fell back to the signed-in browser and returned 200. It now returns 401. Cookie-only requests still work. Stored payment methods require customer ownership evidence. Direct attachment is paused. | Review historical customer records with missing ownership evidence. Verify remaining team and platform role combinations. |
| P0.1–P0.3 · Payment and proof | Match the order, owner, attempt, charge, amount, mode, revision and provider deadline. A changed, disputed, refunded or unconfirmed charge stops handoff. Simulated challenge, cancellation, interrupted capture and reconciliation tests passed. A successful example recorded one capture and one simulated handoff request. Rejection kept printing closed. | Match old references to the original provider environment. Rehearse refunds, disputes, release of unused holds and renewed consent with approval. |
| P0.3 / B6 · Deadline | Rob chose proof approval, confirmed capture, then printer release. Approval and new capture close exactly four hours before the hold expires. The server checks the deadline again before capture. A missing or mismatched deadline pauses approval. Rejection remains available for eligible holds. A confirmed earlier capture can be reconciled without another charge. | A missed cutoff requires review of the original hold. No automatic release, replacement charge or extension. Verify timely resolution and customer notices before the pilot. |
| P0.4 · Validation | During 43 focused cases, checks rejected padded batches, stale evidence and wrong owners. The latest job takes precedence. A larger job outside the supported reuse check stops fallback to an older job. Existing receipts support recovery after an interrupted confirmation. New single-address requests remain blocked. | Reconcile supplier statements and uncertain jobs before retry. Verify account rights, valid batch limits, reuse, fees, hosting limits and approved capacity. |
| P0.5–P0.6 · Printer package | Checkout now refuses blank, ambiguous or oversized Redstone instructions. Dispatch matches the chosen printer, stock, finish, original proof digest, quantity and staged recipient bytes. Both email and Redstone require explicit instructions. Late exclusions stop both paths. | Printer codes and templates await approval. The supplier must confirm print settings, file access, actual output, receipt and acceptance. Keep personalized work closed. |
| P0.7 · Recovery | A production hold incorrectly allowed a manual retry. Only confirmed file staging failures permit it now. A competing reservation cannot erase an intervening exclusion. Staff recovery uses the exact attempt. Uncertain notices and supplier callbacks wait for verification. Tracking requires a matching shipment. | Verify actual supplier identifiers, signed links, duplicate handling, correction order and real notification delivery. Never repeat an uncertain submission. |
| P0.8 / B9 · Incident response | Rob Speciale is primary for payment and print incidents. Pause immediately. Acknowledge urgent cases within 15 minutes and escalate unresolved cases at 30 minutes. Respond to routine delays within four business hours. The local report warns one hour before the approval cutoff. | Rob left the backup unassigned. No pilot until coverage is confirmed. The query sends no alerts. Test alert delivery, human timing and escalation separately. |

### Validation fee proposal for Rob

This calculation runs only in [the review model](../lib/orders/pilot-economics.ts). It makes no charge and issues no credit.

| Submitted | Qualifying pieces mailed | Proposed fee | Proposed credit | Retained |
|---:|---:|---:|---:|---:|
| 10 | 10 | $3.00 | $0.50 | $2.50 |
| 100 | 100 | $3.00 | $3.00 | $0.00 |
| 199 | 0 | $3.00 | $0.00 | $3.00 |
| 200 | 0 | $8.00 | $0.00 | $8.00 |
| 200 | 160 | $8.00 | $8.00 | $0.00 |

The proposal charges $3 for 2–199 submitted addresses and $8 for 200–1,000. The $0.05 credit per qualifying mailed piece stops at the paid fee. The fee increases $5 at 200 addresses. Postcard bulk postage starts at 250 deliverable pieces. Resolve the fee change, qualifying event, repeat use, expiry, refunds, cancellations, costs and larger batches before a customer pilot.

### Local incident drill and recovery

Run the read-only [exception report](../scripts/order-review.sql) in the intended environment. Keep identifiers private. The December 15 local counts overlap.

All nine authorized or captured orders have an owner and an intent reference. None has a linked checkout attempt, stored charge ID or proof digest. Four captures carry a local test marker. The two authorizations and the other three captures have no mode marker. Only one of those three captures has recorded printer acceptance. Local markers cannot establish the provider outcome.

The local query found no duplicate payment intent references, unlinked checkout attempts, unprocessed payment events or unresolved refund reservations. Review the five unknown-mode records first. The Stripe connection labeled YLS listed no account clearly identified as YLS. Only connection labels and modes were inspected. No provider payment records were opened. Match references against the original provider environment with separate authorization. No local record was changed.

| Finding | Count | Safe action |
|---|---:|---|
| Payment match incomplete | 9 | Verify the original environment, attempt, receipt, owner, amount, currency and charge before any action. |
| Hold deadline unknown | 2 | Confirm the original hold status. Do not renew or capture it from the report. |
| Captures without recorded printer acceptance | 6 | Locate the original job, files and quantity. Confirm any receipt before retry or refund. |
| Proof URL or digest incomplete | 9 | Check private storage and the approved bytes before resuming. |
| Shipment notice unresolved | 1 | Verify prior delivery before retrying a notice. |

The [rollback drill](../tests/orders/order-review.ps1) covered missing approval, failed tracking, callback review, payment cutoffs, repeat validation expense, campaign claims and legacy and structured exclusion holds. Detection took 28.07 ms. Scripted checks and recovery took 41.42 ms. The run took 1.012 seconds including the Docker command. These times measure SQL execution only. Human acknowledgment and resolution remain untested.

**SQL evidence.** The running YLS Docker database mapped to 42441 and the API to 42440. The checked-in CLI configuration points elsewhere. The test used local `psql` with stop-on-error and an outer rollback. It loaded [exclusion protection](../supabase/migrations/20261215062508_protect_mailing_exclusions.sql) and [list access](../supabase/migrations/20261215062702_mailing_list_grant_boundaries.sql). Both new assertions, the earlier grant assertion and payment reservation checks passed together. The runner omitted the older grant test’s inner rollback in memory. It rolled back the entire transaction. A follow-up check found the original policies and no new authority trigger. File ordering and prerequisites passed static inspection. No reset or persistent migration ran.

**Recovery.** Keep checkout and printer handoff paused. Preserve draft, receipt, proof, attempt, charge and dispatch history. Check membership and grants before correcting access. Protect blocked addresses during account deletion or a correction. Use an approved corrective migration for a deployed change. Never reopen a broad policy to restore access. Require a new quote, proof and consent after changes. Inspect the migration ledger and applied objects before retrying an interrupted rollout.

### Local verification and remaining work

- The first checks reproduced the 200-piece postcard error, stale postage, missing printer instructions, premature delivery recovery and an identity fallback. The first type check caught a missing export during integration. A later check found a widened Supabase select string. A single literal preserved column inference. Hook dependencies were corrected.
- The isolated browser on port 3010 used actual React controls with synthetic values and simulated requests. An initial mobile overflow measured 331 px in 312 px of available space. The revised form fit 320 px and 775 px frames. Tests covered 249 and 250 postcards, 200 letters, reselection, a legacy draft, pricing failure, shipment review and recovery, linked campaigns, empty results and removal of a paused filter.
- Proof review showed the local deadline and time zone. An open confirmation closed at the cutoff. Closed and unknown deadlines disabled approval. Rejection remained available. A captured example offered only a payment check. The initial tab logged an unattributed MutationObserver error. It did not recur on the final run. Repeated network captures showed no failed loads or HTTP errors. These checks used a placeholder proof. See the [earlier signed-in PDF check](#interrupted-submission-and-proof-review).
- The initial suite passed 438 cases. After the proof changes, 444 passed and the designer preview exceeded 15 seconds. An isolated command omitted the project timeout and used two seconds. Under the proper 15-second setting the preview passed alone. A two-file run reproduced the empty dialog. Importing Radix for server rendering before JSDOM initialized the portal without a browser. Server rendering now runs in the isolated proof fixture. No application behavior or test timeout changed for this fix.
- The five preview and proof checks passed in both file orders with the project’s 15-second default. The combined run passed all 445 tests with `npm test -- --reporter dot --no-color`. The full check passed with `npm run typecheck:full -- --incremental false --pretty false`. Changed-path ESLint passed on 78 TypeScript and TSX files. The scoped whitespace check passed, including untracked files.
- The final `npm run build` generated 110 pages. Supabase Realtime still warns that `process.versions` uses a Node API unavailable in Edge. Verify the affected middleware in the intended hosting environment before release. No deployment ran.

**Remaining evidence.** B1, B2 and B5 need printer instructions, cost confirmation, seller and rate approval. The latest YLS mailbox check found only the automatic reply to Rob’s request. B3 needs provider reconciliation and batch limits. B4 needs fee review. B6 still needs resolution of historical payments and rules for reauthorization, cancellation, refunds, disputes and reprints. B9 requires a named backup and verified coverage. Complete the remaining G1–G7 checks, including data rights, restoration, hosting, capacity, accessibility, alert delivery and the full signed-in journey. Rehearse the exact product, transactional email, supplier receipt and physical output only with separate approval. No phase or release gate closes from a simulation alone.

## Catalog and checkout prices

**December 15, 2026 · P0.0b / P0.9 · Revision 2026-12-15.2 · Codex**

Windows, Node 24.22.1, `codex/repair-customer-orders` at `957c4a9` plus uncommitted changes. Local simulations only. The owner sent the template request. The only response at the time of review was automatic.

- **Defects.** The new test observed two rate reads for one quote. Previously, a change between those reads could make the approved rates differ from the billed rates. Other failing tests exposed a missing size priced as 4×6, a substituted stamp and a postcard base price in a file-only breakdown.
- **Products.** The catalog skips unavailable choices. Estimates, quote revisions, proof checks and release checks use the selected product, including its finish and quantity range. Ambiguous matches stop the order. A different finish on the same size cannot change another offer's quote.
- **Rates.** Each check uses one complete query for active rates. Missing, duplicate, malformed or unsupported required rates block the order. A truncated result fails the lookup. A missing or inactive printing discount gives no discount. The calculation honors both ends of a range and rounds discount cents down.
- **Evidence.** All 29 focused tests passed. The isolated checkout test used a synthetic printer, price rows and payment provider. Changed rates and product revisions blocked the old approval before a payment request. The complete suite passed all 400 tests. Changed-file ESLint and `npm run typecheck:full -- --incremental false --pretty false` passed.
- **Browser.** Checked the isolated review card at 320 and 770 pixels on port 3010. A simulated 5% printing discount showed 500–600 at 500 pieces. It disappeared at 601. The synthetic totals were $610.00 and $751.25. These examples do not set retail prices.
- **Browser recovery.** The first preview timed out. The temporary server then blocked fonts and the browser logged one observer error. Repeated the test on loopback with the built Inter class and local fonts. All 14 responses returned 200. No new console errors. This did not exercise a signed-in purchase.
- **Build.** The local Next.js build generated 110 pages. Supabase Realtime still warns that the Edge runtime does not support its use of Node APIs. No deployment.
- **Limits and recovery.** The catalog is empty. No production rates, live payments or supplier jobs changed. Keep orders closed until approved prices, stock, templates and quantities match. If a rate changes, preserve the draft and any payment references. Reconcile an existing hold before taking another. Require a fresh quote, proof and customer approval.
- **Next.** Align the postcard mailing controls and server eligibility checks with the published 250-piece threshold. Check 199, 200, 249 and 250 pieces. Keep letter rules separate. Hosted rates and B1, B2 and B5 remain open.

## Postcard costs and mailing layout

**December 15, 2026 · P0.9 / B1, B2, B5 · Revision 2026-12-15.1 · Codex**

Windows, Node 24.22.1, `codex/repair-customer-orders` at `957c4a9` plus uncommitted changes. Local candidate `local-4x6-20261215-1`. No production catalog entry, customer price change or live transaction.

- **Owner decisions.** Default to non-gloss for all postcard sizes. Use the Profit/Loss Breakdown postage figures for estimates. The existing `matte` option has no gloss surcharge. The local `standard_14pt` value remains a placeholder. Ask Redstone for the order code for 100 lb dull cover, 4/4. Do not infer a thickness from a stock weight.
- **Costs.** Checked [published pricing](https://yellowlettershop.com/#pricing) and the underlying values and formulas in Profit/Loss Breakdown G35:T121. Use thousandths of a dollar for print and postage. Non-gloss print costs are $0.135, $0.145, $0.155 and $0.170 for 4×6, 5×7, 6×9 and 6×11. Gloss and other extras are outside this estimate. The local calculation excludes processing, validation, fees and overhead.
- **4×6.** At 1–249, require First Class in the estimate. $1.25 retail less $0.135 printing and $0.650 postage leaves $0.465 per piece (37.2%). At 250+, postage is $0.460 First Class or $0.467 Standard. The isolated 1–12 piece route simulation uses $0.60 retail before postage plus $0.65 postage. The old $1.18 test remains a fallback regression only. Reconcile database rates, the legacy 200-piece checkout threshold and the designer before release.
- **Discrepancies.** The 64 retail cells matched. The three larger Standard rows below 250 show bulk Standard costs. Use First Class there per the website. The three larger First Class formulas charge $0.495 even in the first tier. The notes list $0.65 retail below 200 and $0.71 above 6×9 at 200+. Flag larger small runs and 6×11 First Class for review. No spreadsheet edits.
- **Evidence.** Reviewed April–October 2026 supplier emails. Twelve matching 4×6 files yielded ten distinct PDFs after comparing hashes. Excluded an older 5×7 file. All 220 distinct-file pages had matching 432 × 288 point media, crop, trim and bleed boxes. A finished proof cannot establish the requested source bleed. Measured 100 populated address/message pairs with PDF.js and Poppler at 200 dpi. Excluded the leading sample pair in each file from address measurements. No customer content retained here.
- **Observed placement.** Coordinates are inches from the upper-left trim corner. The return address was upper left and postage upper right. The recipient block centered near x=3. Its printed text spanned roughly x=0.85–5.17 and y=1.83–2.96 across samples. Barcode ink fell near x=2.29–5.63 and y=3.53–3.77. These are observed bounds, not required clearances. No uniform minimum text inset appeared.
- **Temporary limits.** Keep 0.125 inch bleed per edge, giving 6.25 × 4.25 inches of artwork. Allow background color to bleed. Protect important front content with a 0.25 inch inset in the candidate check. On the reverse, allow customer art only at x=0.25–5.75 and y=1.15–1.60. The previous left-side area crossed long addresses. The generic designer still has a 0.125 inch safe inset. Reconcile its guides with the supplier template before launch. Confirm page order, crop marks and who adds the postal elements.
- **Local checks.** The new placement test failed under the old bounds. All 16 focused Mocha tests passed after the change. Verified both synthetic faces with a five-line sender. Poppler warned about Symbol and ArialUnicode display fonts. Both faces rendered with visible text and clear mailing space. Changed-file ESLint, full TypeScript and all 398 Mocha tests passed. The first build could not reach Google Fonts in the sandbox.
- **Build.** The local retry with font access passed and generated 110 pages. Supabase Realtime still warns about Node APIs in the Edge runtime. No deployment.
- **Next and recovery.** Saved an unsent request for marked postcard, letter and envelope examples. Wait for owner approval to send. Keep the catalog closed. If supplier rules differ, revise the candidate, rerun cost and proof checks and require a new quote and approval. Never reuse an existing hold for changed artwork.

## Interrupted submission and proof review

**December 14, 2026 · P0.9 / G4 · Revision 2026-12-14.8 · Codex**

Windows, Node 24.22.1, `codex/repair-customer-orders` at `957c4a9` plus uncommitted changes. Static 4×6 candidate `local-4x6-20261214-1`. No approved rate or supplier.

- **Lost reply.** A successful submission closed the draft. Reopening its link returned 404. The browser could report a payment failure and suggest a new order. The regression fixture reproduced the 404.
- **Recovery.** The browser now checks the original draft once after an uncertain response. A matching order opens its current status. The server checks ownership, payment reference, attempt, price and quote revision. A closed draft cannot restore an editable order. Conflicting records require review. The lookup makes no payment, printer or database write.
- **Proof.** Check the private PDF against the stored SHA-256 digest before enabling approval. Use the same file for both sides and download. A retry requests fresh access to the existing proof. Keep rejection available if verification fails.
- **Local environment.** Started Docker Desktop. Verified the YLS project labels, API 42440, database 42441 and private proof bucket. Used process settings for the local build on port 3010. No environment file changed. The configured CLI port 62441 refused the connection. Both `checkout_isolation.sql` and `payment_operations.sql` passed with error-stop in `supabase_db_yls`. Rolled back the payment test.
- **Browser recovery.** Used a separate loopback hostname to preserve an existing sign-in. The synthetic order started with two pieces, a simulated $2.36 hold and no proof. Both the wizard and designer draft links opened the same order. Retry proof produced the private PDF. The stored hash matched the .6 sample. Both trim boxes measured 432 × 288 points. The active draft still offered upload, saved lists and manual entry. A missing draft returned 404 with retry and order history actions.
- **Browser review.** Checked both 1800 × 1224 canvases, front, back, zoom, fit and dismissal of the rejection dialog. Tested desktop, 390 and 320 pixels. The warning needed better dark-mode contrast. Updated the text color and included the amount on the approval button. A browser timeout interrupted the first trace. The repeated trace showed local requests only, with successful draft, order and file reads. No unexpected browser console errors. Disabled email produced the expected server warning.
- **Duplicate check.** Multiple local draft reads before and after proof recovery returned one matching order. Verified one test attempt, one test order, no refund and no dispatch. Signed-out requests returned 401. The catalog returned no product. Simulated lost responses, a broken response body, duplicate submissions and conflicting references in tests. The browser did not submit a new card authorization.
- **Isolation.** A second synthetic user received 404 for both drafts and the order. Private storage refused download and signed link creation. A separate local component check rejected expired and altered files. It ignored a late response, cleared the cancelled preview and revoked both temporary download links.
- **Checks.** Thirteen focused tests passed. Changed-file ESLint passed with three existing warnings in the order provider and order types. `npm run typecheck:full -- --incremental false --pretty false` passed. Two runs during builds timed out in the designer preview with 391 other tests passing. The isolated preview passed in 7.1 seconds. Both reruns passed all 392 tests with unchanged timeouts. The last `npm test -- --reporter dot --no-color` took 23 seconds. Both `npm run build` runs generated 110 pages. Supabase Realtime still warns about Node APIs in the Edge runtime.
- **Final review.** Rechecked the payment warning and amount at 320 pixels in dark mode. Both fit. The payment confirmation showed the same $2.36. Dismissed it without submitting. No payment request appeared in the server log. Removed both temporary accounts, the test file, drafts, order and attempt. Local totals returned to ten prior orders and zero checkout attempts.
- **Limits and recovery.** Keep checkout closed. Check the original payment, attempt link, order and proof before any manual repair. A missing attempt link still needs reconciliation before capture or release. Preserve existing references and proof bytes. Do not retry a payment or dispatch on an unknown outcome.

## December 14, 2026 · P0.9 documentation review · 2026-12-14.7

- Compared the four development documents with local source files, test records, configuration and GitHub workflows on `codex/repair-customer-orders`. The base was `234bd35`.
- Recounted the source and test files. Updated the [feature inventory](../ylsbrain/knowledge/roadmap.md#feature-inventory) and separated earlier failures from local safeguards. P0.9 remains open.
- Reran `npm test -- --reporter dot --no-color` on Windows with Node 24.22.1. All 385 tests passed. The CI workflow uses Node 18, below the local PDF.js requirement.
- No new browser, build, database, supplier or hosted checks ran during this review. Keep checkout closed pending the [remaining checks](../TASKS.md).

## Postcard 4x6 local qualification

**December 14, 2026 · P0.9 · Roadmap 2026-12-14.6 · Local checks only**

| Candidate | Fulfillment and options | Test record | Approval and next review |
|---|---|---|---|
| Static 4×6 postcard, landscape, immediate US mailing to customer-owned recipients | Full service. Simulated Redstone mapping. Assumed 14 pt matte, color on both sides, ⅛-inch bleed and first-class stamps. | `local-4x6-20261214-1` · Windows, Node 24.22.1 · Codex · December 14, 2026 · `approve`, `reject`, `reject-proof`, `upload`, `saved`, `reuse` | Rob selected the size for local tests only. No approved supplier, rate or release. Review B1 and B2 before an external rehearsal. Confirm batch access and fees under B3. Resolve B5, B6, B9 and the release checks. |

- Used `codex/repair-customer-orders` at `234bd35` with prior uncommitted changes. The real catalog stays closed. The test candidate exists only in an isolated test process. Its 1–12 piece range is a fixture limit. New designs still wait for an approved product.
- Read the local Docker YLS rates without changing data. Printing was 45 cents and postage was 73 cents. Stock, finish and full-service shipping added zero. Test totals were $1.18 for one, $2.36 for two and $14.16 for twelve. Checked the printing discount at 499 and 500 separately. The figures exclude validation and tax. They do not establish costs, margin or approved customer prices.
- Added checks for current sender ownership, return address fit, matching product and rates, static artwork and clear mailing space. Block unsupported formats, postage and services instead of substituting alternatives. The 4×6 proof includes the sender on the reverse. The recipient file stays separate. Only simple static text and shapes passed this preflight. Images, personalization, complex text and other formats need separate checks.
- Used the actual proof renderer and compared the review PDF with the stored proof by SHA-256. Both pages have a 432 × 288 point trim and 450 × 306 point bleed box. Inspected both rendered pages and the twelve text lines. The sample has a fictional sender and an open delivery area. Sample SHA-256 was `2f8d3b4d6e635d6be072b46d02190e21f57be1d617349920dab9046efaaacdda`. Poppler warned about missing Symbol and ArialUnicode display fonts. The sample uses Helvetica. Verify actual font, crop, address and barcode handling with the printer.
- Exercised draft conflicts, manual entries, CSV mapping, saved recipients, a simulated two-record batch and one verified reuse. No fresh single-address lookup. Checked unit and ZIP+4 retention. Verified payment stops for changed inputs, an expired hold and altered proof bytes. Tested failed order insertion, failed rendering and a lost capture response. Replays produced one order, one simulated capture and one simulated refund. Rejection with or without a proof released the hold once and prevented capture.
- Added a Do Not Contact record before authorization, before capture and after capture. Both repeated checks against the stored recipients stopped. The actual dispatch guard blocks test payments. Used a stub for handoff and inspected the CSV and job fields offline. No Stripe, AccuZIP, email or printer operation left the simulation. No spending, database writes, deployment or change to Git history.
- Initial regression checks exposed missing PDF trim boxes, unsupported printer defaults and one-piece personalization. The corrected checks passed. Corrected the PDF font enum type before the final type check. The session restarted during verification. Rechecked the file hash and reran checks with missing results.
- Final checks passed for 132 focused tests, ESLint on 17 edited TypeScript files, `npm run typecheck:full -- --incremental false --pretty false` and `npm test -- --reporter dot --no-color` (385 passing).
- PDF.js rendered both sides locally at 900 × 612 and 1800 × 1224. The second check used the viewer's rendering options. The right half of the trimmed reverse remained clear. Corrected a Windows font path in the first local diagnostic. Regenerating the file after restart reproduced the original bytes. Changing the sender or headline changed the file.
- The first build after restart failed because the isolated environment cleared the required Stripe webhook value. Reran `npm run build` with a temporary local value. All 110 static pages built. Supabase Realtime still warns about Node APIs in the Edge runtime. No Stripe settings changed.
- Restored the local build at 127.0.0.1 on port 3010 with test keys, reuse only and outgoing mail and printing disabled. The order page returned 200. Signed-out catalog and pricing requests returned 401. Docker was offline after restart. The browser, console, network and signed-in database flow remain unverified for this product. The simulated route tests do not depend on Docker.
- **Still open.** One active local print vendor had no Redstone integration flag. The job fields do not specify stock or finish. Confirm exact paper, print and postal requirements, supplier pricing, supported quantities, approval deadlines and recovery rules. A supplier must confirm the finished job and recipient placement. No full signed-in browser checkout, provider notifications, challenge flow or physical print was verified for this candidate. Check browser recovery after a lost submission response before release.
- **Recovery.** Keep checkout and handoff closed. Preserve orders, proofs, references and receipts. Reconcile prior holds, charges and supplier outcomes before retrying. Changes to recipients, options, quantity, price or proof require a fresh quote and approval. Keep the two unresolved authorization records and six captures without printer acceptance under review. Get separate owner approval for any external action, spending, supplier test or release.

## December 14, 2026 · P0.1–P0.2 and early P0.3 · .5 local safeguards

- Local working tree on `codex/repair-customer-orders`, base `234bd35`, including prior uncommitted work. Node 24.22.1. Next.js on 3010. Existing Docker YLS uses API 42440 and database 42441. The tracked config says 62440 and 62441. Check the project and ports before running migrations.
- Applied the additive migrations `20261214173805_protect_payment_operations.sql` and `20261214180733_protect_validation_receipts.sql` only to local YLS. Regenerated public schema types using the local Supabase generator. Keep these private tables on rollback. Prevent direct client access. Do not remove pending records.
- P0.1–P0.2. The server reserves an attempt before payment. It checks the draft, owner, amount, quote, provider mode and existing reference. Approval and release compete for one decision. A refund reserves the outstanding balance. Webhook receipt and application are separate. Disputes and uncertain results remain open. Staff cannot bypass the checked actions with status edits.
- P0.3, G2, P0.5 and P0.7. Verify the product, rates, artwork, printer, current list and exclusions before authorizing and again before capture. Verify the private proof bytes against the approved digest. Recheck after staging immediately before email or Redstone submission. Missing legacy snapshots and changed orders stop. Uncertain supplier replies stay reserved. No automatic replay or fallback to another printer.
- P0.0b–c and G4. The homepage withholds unverified prices. Unverified list edits, repeat orders and campaign sends are paused. Active draft saves require the previous server revision. New designs wait for an approved product. Saved files keep their format. No format has qualified. The 4×6 appears only as a candidate in this work.
- B3 and P0.4. Fresh single-address validation stays off with either key configuration. Tests cover genuine batches, eligible reuse, verified one-piece recipients and blocked requests. A private receipt preserves progress around billable validation. Uncertain jobs require reconciliation. Costs, capacity and supplier recovery remain open.
- P0.8. Run `scripts/order-review.sql` against local YLS for internal references. It makes no changes. A one-hour warning is for review only. It sets no customer deadline. The local database has ten older orders. Nine active payment records lack the new matching and proof evidence. Two authorized records lack mode and deadline evidence. Six of seven captures lack recorded printer acceptance. These checks cannot determine actual processor or printer status. No prior order or payment was changed.
- Route simulation with `tests/orders/checkout-attempt.test.ts` uses isolated service substitutes and a synthetic product. Stale saves, unsupported personalized batches, changed prices, quantities, missing snapshots, exclusions and changed proof bytes blocked the relevant steps. A failed insert, render failure, duplicate requests and lost capture reply recovered with one order, one simulated capture and one dispatch request. A separate cancellation released one simulated hold without a proof. The printer call and PDF renderer were simulated in this test.
- All 12 local SQL assertion files passed on the upgraded database using PostgreSQL with error-stop. The first wrapper conflicted with nine files that manage their own transactions. Reran those unchanged and wrapped the other three for rollback. The checkout isolation check also passed through the local Supabase CLI. The additional `tests/orders/order-review.ps1` check passed with rollback. Two concurrent $3 and $4 refunds on a synthetic $10 capture totaled $7. Only one competing $2 reservation fit the remaining $3. Verified fixture cleanup.
- 142 focused Mocha tests passed. One full run timed out in the two-sided PDF preview test. It passed alone in eight seconds. All 375 passed on the full rerun with the original timeout. Full TypeScript passed with incremental writes off. ESLint on the changed application and test files passed with 16 warnings in the list manager, filter bar and order provider. The Next.js build generated 110 pages. Supabase Realtime still warns about Node APIs in the Edge runtime. The build skips lint and types. Checked both separately. The tracked diff and new file checks passed.
- Desktop and phone checks used the local production build and a synthetic account. A saved flyer kept its text, 8.5×11 size and portrait orientation after refresh. Blank designs and unsupported repeat orders stopped. Upload, existing list and manual entry remained visible. The manual form opened. The list toolbar initially overflowed at 390 pixels. After wrapping the buttons, the page fit at widths 320, 390 and 1280. Repeated the route checks after a truncated network buffer. No new console errors or failed responses appeared during the final checks. The full checkout ran in the isolated route simulation. The unapproved catalog prevented a complete browser payment.
- Recovery. Keep affected orders and new checkout closed. Review the original reference, mode, owner, approved revision, actual payment and supplier status before taking action. Do not infer receipt from a timeout or missing record. Changes require a new quote, proof and consent. Keep pending references and private proof files intact. Retry only a confirmed safe step. Keep historical cases separate from the new attempt model.
- Still open. No fresh install or hosted checks. Confirm B1/B2/B5/B6. Prove challenges, expired hold recovery, automated cutoff, customer and staff alerts, changed-order reapproval, permission history, suppression after deletion, supplier acceptance and end-to-end release. No provider writes, spending, deployment, Git operation changing state or Tessaras changes.

## December 14, 2026 · P0.0a and B3 · local repair

- On `codex/repair-customer-orders`, base `234bd35`, Node 24.22.1, two offline counts for ZIP 02108 produced 5,684 and 5,725. A new regression test observed zero instead of an unavailable result.
- Replaced the signed-out landing, signed-in summary and purchase footer with one unavailable page. Removed the header offer and changed the campaign link. Direct sourcing links stop before mounting the order provider. Existing draft IDs still go to the owned draft loader. No search criteria or order records were removed.
- The estimate, usage, count, search and create-list handlers now return 503 without consulting a supplier, reading input or writing data. The obsolete build route did not exist. No client estimate timer or simulated value can replace an unavailable result.
- The authenticated upload route retains the manual `list_builder` discriminator. Strict input checks reject mixed purchase requests. Applied B3 at this boundary. Fresh single checks stay unavailable even with a separate key. Batch and eligible reuse tests use an in-memory database and simulated transport.
- 35 focused tests passed. The first full run had a PDF preview timeout under concurrent load. All 348 passed on a separate run with the original time limit. TypeScript passed. ESLint passed after correcting an unescaped apostrophe, with two existing header warnings. Diff check passed. The initial build could not fetch Inter in the sandbox. The approved build retry passed. Signed-out and signed-in checks showed the unavailable page on desktop and phone. The five local endpoints returned 503. Signed-out upload returned 401. The wizard offered uploads, saved lists and manual entry. Source handling used offline tests. The existing list selector and manual form opened. A synthetic manual draft survived reload with a stale sourcing link.
- Corrected a session restore redirect and a missing dashboard team link. The expanded focused run passed 37 tests. The browser logged an expired prior session and a script error during the server switch. Repeat broad checks with the next package. No paid validation or printer test ran.
- Local YLS Docker uses 42440/42441. Project configuration lists 62440/62441. Read-only local reconciliation counted seven captures, two authorizations and one cancellation. Recorded amounts matched. The two authorizations lack mode evidence. This does not confirm provider state. Never recapture, release or refund them without reconciliation.
- Recovery keeps sourcing and fresh single checks disabled. Preserve the existing order, validation and draft references. No provider transaction, email, printer submission or deployment.

## December 14, 2026 · Roadmap revision 2026-12-14.2

**Scope.** YLS documentation review on `codex/repair-customer-orders`, base `234bd35` with pre-existing working changes.
Application code and deployment settings remained unchanged. No provider transaction ran.

- Inventoried 33 page modules, 116 route handlers, 48 Mocha test files, 39 migrations and ten SQL assertion files.
- On local Node 24.22.1, `npm test -- --reporter dot --no-color` passed all 340 tests.
- `npm run typecheck:full -- --incremental false --pretty false` passed. The application type check excludes test files.
- Seven in-memory pricing controls passed with default rates. First-class 4×6 totals were $1.18 for one and $14.16 for twelve.
- Standard postage input gave $234.82 for 199 and $140 for 200. The 6×9 and 6×11 defaults rejected quotes. The digital fee gave $24.25 at 500.
- The homepage's $0.95 first-class 4×6 price requires reconciliation under P0.0b. Hosted prices remain unverified.
- Reviewed the main chat's priorities, historical plans and review notes. Mapped six open tasks and the draft refresh failure to the roadmap.
- The previous 69-test review and separate synthetic failure cases remain in the roadmap. The full suite does not resolve those findings.
- No new build, browser, database, supplier or production verification ran. P0.0a remains open. No development or release approval is implied.

## December 13, 2026 · Original customer order checklist

The following record preserves the original `TASKS.md` before the December 14 planning update.
Its check marks refer to the stated scenarios. Later tests supersede earlier results only for the same scenario.
Open items are mapped in the master roadmap. Historical test budgets and settings grant no current permission.

**Superseded by B3 on December 14.** YLS excludes fresh single-address requests even with a key. The original test notes below describe the earlier service investigation. Keep eligible reuse, genuine batches and verified one-piece orders.

---

# Customer order repairs

## Single addresses and validation speed

- [x] Verify the supported AccuZIP service for one address and the batch timing rules.
- [x] Route one address safely. Check valid, invalid, incomplete and unavailable responses offline.
- [x] Reduce wait time for unchanged lists. Check ownership, changed records and duplicate submissions.
- [x] Run relevant tests, changed-file lint, full TypeScript, tests, build and diff review.
- [x] Check one customer order in the browser through proof approval, Stripe test capture and order status.
- [x] Verify no paid address call, real payment, email or dispatch from this test.

### Browser checks on December 13, 2026

- All 30 focused tests and 337 full-suite tests passed. Changed-file lint, TypeScript, test-file diagnostics and diff review passed.
- The build generated 109 pages with Supabase Edge warnings. Tests also reported a dialog description warning.

- The local server used ACCUZIP_CACHE_ONLY=true with both provider keys removed, test Stripe keys and email disabled.
- Reusing a verified address from a previous batch took 1.355 seconds. An identical repeat took 0.215 seconds. Both used one local validation job.
- The order kept the new recipient, the original validation time and ZIP+4. The validation controls fit at desktop and phone widths.
- The order used a manual DC address, an example sender, a personalized 4×6 postcard and one immediate full-service mailing.
- Both proof files rendered with two pages and the correct first name. The embedded designer preview was blank in the in-app browser.
- The sample order showed a $1.18 test authorization before proof approval. The order history showed one piece in processing after approval.
- Stripe confirmed a $1.18 test capture and no remaining hold. No print dispatch, real payment or outbound email occurred.
- A second draft blocked an invalid ZIP and rejected a changed apartment number in cache-only mode. Correcting the address allowed validation. No second order was submitted.
- New addresses require separate CASS access. We tested that request and reply with local fixtures. New live validation times are unknown.
- If a provider call has an unknown result, check the provider job before retrying. An upload can incur another fee.

## AccuZIP batch repair

- [x] Verify CSV, CASS and download behavior with offline tests, including error paths.
- [x] Check a mixed live batch and match each result to its source.
- [x] Verify local checkout with real validation, a Stripe test payment and no dispatch.
- [x] Repeat with a final independent CSV batch. Stop after three jobs.
- [ ] Reconcile the actual provider fees when AccuZIP posts the December job logs.
- [x] Run targeted lint, full type checks, tests, build and final diff review.

- [x] Match uploaded, saved and manual recipient counts in validation and checkout.
- [x] Match design size to an available price. Reject unsupported sizes.
- [x] Identify skipped validation and block unverified production orders.
- [x] Check private proof and recipient access with local SQL assertions.
- [x] Verify payment ownership, totals, replay handling and failed vendor delivery with local simulations.
- [x] Check personalized proofs, navigation, draft recovery and payment review.
- [x] Run lint, type checks, tests, build and local customer checks. Record remaining gaps.
- [x] Authorize and capture one $14.16 order through the repaired checkout in Stripe test mode.

## Local evidence

- The browser reached payment with a saved test card. I checked the review at desktop and phone widths.
- One initial load failed while the development server compiled. The next load worked. The final review showed no network or console errors.
- The 12-row CSV and saved list both produced 12 pieces at $14.16 for a 4×6 postcard. A manual address produced one at $1.18.
- A 10-row claim against 12 records failed. Missing pricing stopped checkout for 6×9 and 6×11.
- The two-page PDF contained the first recipient. A public request and a different account could not read the proof.
- I applied 20261213042809_protect_customer_checkout.sql only to local Supabase. checkout_isolation.sql passed. No list counts differed from their rows.
- Simulated payment requests used the order routes and the local database. A duplicate submission returned one order.
- A retry recovered a lost capture response. A failed release kept the hold active until a successful retry.
- On December 13, 2026, Stripe held $14.16 for the 12-piece sample order. Stripe showed $0 captured before final proof approval.
- After approval, Stripe recorded one $14.16 test capture and no remaining hold. YLS recorded one matching order in processing and no vendor dispatch.
- The vendor tests blocked unverified jobs, test payments, incorrect proofs and personalized samples for multiple recipients.
- The 29 targeted tests and all 318 Mocha tests passed. Full TypeScript and git diff --check passed. ESLint reported 27 warnings and zero errors.
- The production build generated 109 of 109 pages. After restart, /orders/new returned HTTP 200 with the Create New Order heading.
- The full TypeScript check excludes ignored copies in docs/temp. Generated public database types retain the project's existing aliases.

## Open checks before launch

- [x] Verify batch address validation with AccuZIP and authorized test data.
- [ ] Verify large-list hosting limits and measure new batch speed with a separate testing budget.
- [ ] **Historical check 3, replaced by B3.** Test that a new single-address request stays blocked. Verify eligible reuse separately.
- [x] Check designer PDF display and the default recipient selection for a manual order.
- [ ] Confirm prices for 6×9 and 6×11 before enabling them. Only immediate, single mailings are supported.
- [ ] Prepare production artwork for each personalized piece. Verify each piece against its recipient before enabling batch dispatch.
- [ ] Verify transactional email and printer acceptance in an approved test environment. No email or print job was sent.

## Recovery

Keep checkout and vendor delivery paused during a production rollback. Keep the bucket private and preserve payment uniqueness.
Review existing holds without a matching quote before capture. Reconcile a pending payment or vendor attempt before any retry.
Use a corrective migration for permission or count issues. Do not reset customer data or restore the duplicate counter.

## AccuZIP verification on December 13, 2026

- The four-row provider test returned results in a different order. The row references matched every input.
- The JSON file included delivery flags that the CSV omitted. One misspelled street was corrected.
- The local API test excluded three of four rows. Both proof PDFs had two pages.
- Stripe held and captured $1.18 in test mode for the one confirmed address. No vendor dispatch occurred.
- The five-row CSV test rejected a stale count before upload. Two recipients qualified for a $2.36 quote.
- The two YLS validation requests took approximately 70 seconds each. Large batches remain untested.
- All 326 tests passed on rerun after one preview timeout. The timeout setting stayed unchanged.
- Changed-file lint, full TypeScript and the diff check passed. The build generated 109 pages with Supabase Edge warnings.
- The restarted local server returned HTTP 200 and the Create New Order heading. This session skips AccuZIP and disables email. Stripe uses test keys.
- Reserve the full $3 at the quoted rate. The portal still showed only the 18 earlier jobs.
- If a live request fails, reconcile the job before submitting another list. A new upload can incur another charge.

## Embedded proof repair

- [x] Confirm that private storage serves a two-page PDF on the active local YLS stack.
- [x] Show both sides of that PDF in the designer and keep the download available.
- [x] Check that recipient changes, failed requests and retries never show an older proof.
- [x] Check that the order preview uses the same eligible recipients as checkout.
- [x] Run preview tests, changed-file lint, full type checks, the Mocha suite and a production build.
- [x] Check the local browser preview, including the front and back controls.

The in-app browser blocked the PDF frame after storage returned HTTP 200. PDF.js now displays both pages locally.
The manual test used a cached address. The preview showed the new name and ZIP+4. No order was submitted.
Desktop and phone checks covered both sides. Desktop checks included zoom, fit, search, download, failed request and retry.
The focused run passed 20 tests after an initial timeout during the build. The full suite passed 340 tests.
The build generated 109 pages with existing Edge Runtime warnings. Local testing used the active database API on port 42440.
Opening a designer draft link directly or refreshing it returned to the dashboard. The order wizard opened the designer successfully.
