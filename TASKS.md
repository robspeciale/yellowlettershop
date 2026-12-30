# YLS active work

[Master roadmap](ylsbrain/knowledge/roadmap.md#delivery-sequence) · [Development history](docs/development-history.md)

**Standing local authorization · December 28, 2026.** [Rob’s approved instructions](AGENTS.md#standing-authorization-for-local-yls-development) carry forward across YLS development sessions. Continue eligible local roadmap work, fictional simulations, fixes and verification without routine approval pauses. Keep the pilot closed. No spending, trials, real customer data, live actions, deployment or unapproved Git or permission changes. Preserve blocked work and continue independent tasks.

## G1 / G2 / G3 / P0.0c · Change designs without losing a draft

**December 29 Eastern · Revision 2026-12-29.35 · Fix verified locally.** [Checks and limits](docs/development-history.md#change-designs-without-losing-a-draft). Open each valid editor URL in its own visit. Suppress old previews and shortcuts during transitions. Preserve in-progress edits, pending work and other tabs' recovery copies. Use only fictional designs, drafts and local storage. No external requests, payments, orders, trial or pilot.

- [x] Trace the editor, URL navigation, automatic and manual saves, local recovery and draft linking. Reproduce an old design surviving a changed draft ID. The mounted editor opened the first example, then failed to show the second after a same-page change to draftId. The load effect used the initial URL and the save handler could link or redirect after navigation. Another tab could also replace a draft’s local recovery copy.
- [x] Check valid, empty, malformed and duplicate references. Protect rapid changes, late responses, sign-out and Back and Forward. Confirm the original design remains recoverable. A customer who left during the first read and came straight back stayed on Loading. The editor now keeps that late reply hidden and shows it on return. An already submitted order opens only while its own link is selected.
- [x] Test edits before autosave, during a save or link, after an interrupted response and when another tab owns a newer copy. Preserve the pending reference and block a replacement write or stale redirect. Three more defects failed first, then passed: a link sent after the customer had left, a late link receipt that replaced another tab's copy, and a missing warning or hold after an unconfirmed save.
- [x] Verify the switch in mounted components and the built-in browser with fictional data. Check visible content, controls and recovery after pause or failure. The browser switched between one saved draft and the blank editor. Two different saved drafts and linking ran in mounted tests only.
- [x] Run focused checks, lint, app and test types, related and full tests, offline build and loopback checks. 78 focused and all 1,619 full-suite tests passed. Changed-file lint, app types and the 118-page offline build passed. On December 30 the 8 type errors in four test files were fixed, and all 1,619 tests passed on GitHub on Windows and Linux. 28 signed-out loopback checks passed. The earlier list of 28 was not saved, so this is a new list of the same size.
- [x] Record evidence and release limits.

**Recovery.** Return to the original design if the browser cannot preserve the latest edit. Check the original link or conflict before retrying. Preserve saved data and prior attempt IDs. Never assume an interrupted write failed.

### Private preview session verified locally · G1 / G2 / G3 / P0.0c / P0.5 · Rehearse private drafts and checkout in the built-in browser

**December 29 Eastern · Revision 2026-12-29.34.** [Checks and limits](docs/development-history.md#signed-in-preview-history). Local verification only. The pilot stays closed.

- [x] Verify that the rehearsal refuses unapproved origins and requests, runs with fictional configuration and cannot forward credentials, make a payment or start validation. The build uses an isolated loopback address and fictional public configuration. The service rejects unverified origins and unlisted operations, disables forwarding and keeps profile, list, mail, payment and PDF data in memory. The preflight checked both accounts and all five local sources.
- [x] Prove two account boundaries, session changes, stale and expired preview handling, consent, and confirmation retry in the disposable service. Both synthetic profiles passed a fresh process test. The real checkout reader checked the in-memory file, hash, owner and draft. The simulated UI service rejected a stale selection, a second account, an expired PDF, partial review and a stale price. Repeating a complete confirmation recovered its original ID. Sign-out invalidated the fictional session.
- [x] Use the built-in browser for the designer, recipient selection and checkout. Inspect content, both pages and per-account controls where available. At 1280 × 720, the normal sign-in opened the intended draft. I checked the fictional front, back and another recipient. Checkout showed its two pages and kept both consent controls disabled through the first page. After both pages, the controls unlocked. Continue stayed disabled without consent.
- [x] Sign out with previews open. Change accounts with the regular login controls and check both Back and Forward. Verify that only the current account can reopen its draft. Both directions passed through the normal sign-in form and header logout. Open previews closed. Back and Forward, a previously visited checkout and the original draft links did not restore the previous customer’s proofs. The service rejected seven draft reads for another profile.
- [x] Check applicable layouts, console and request failures, run regressions, review the changes and stop the local service. 13 focused, 581 related and all 1,618 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 28 loopback checks passed.
- [x] Record evidence and release limits. 13 focused, 581 related and all 1,618 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 28 loopback checks passed.
- [x] Protect the editor when a different draft opens during a save or preview. Then repair the signed-out tablet header and make phone proofs easier to read. On December 30 the full menu moved to screens 1280 pixels and wider. Smaller screens use the menu button. Checkout proofs on a phone grew from about 245 to 306 pixels wide, and a Zoom button shows them at 936 pixels. Checked in the built-in browser with fictional data.

**Recovery.** Close only the fixture tabs, sign out of the fictional account and stop the disposable server. Start a clean exercise if the origin is occupied, a fixture has expired or a previous session exists. Never touch a real session. Leave live access and the pilot closed.

### Checkout owner verified locally · G1 / G3 / P0.1 / P0.3 / P0.5 · Check the active owner before every checkout action

**December 29 Eastern · Revision 2026-12-29.33.** [Checks and limits](docs/development-history.md#checkout-owner-at-each-step). Local verification only. The pilot stays closed.

- [x] Trace session, proof, payment and submit paths. Identify where the account could change during a delayed reply. The wizard sent no expected viewer for several payment actions. An interruption during an awaited read could start another operation. The signed-in account could remain unchanged while its billing profile changed.
- [x] Check the owner on server requests and again in the current tab before setup, authorization, a challenge and submission. Withhold success for a wrong viewer, card, mode or customer. Mounted tests withheld a saved card, setup, challenge, approval and receipt when the viewer changed. Tests also rejected a different linked billing account, mode or card. The initial delayed-body case failed before the additional owner checks.
- [x] Interrupt before and after each simulated checkout action. Confirm no extra writes or second authorization and verify the original reference is recoverable. Simulated interruptions covered review, reservation, customer lookup, card lookup, authorization, submission and replies. The reservation test now runs before the separate check that deliberately reserves a payment. Retries kept the original intent, hold and order.
- [x] Exercise the PostgreSQL recovery paths and competing-session test in isolation. Confirm stalled replies, retries, closure and restart preserve the original order. Two isolated PostgreSQL 17.11 clusters passed the recovery run and 11 competing-session cases. The rollback left seven checkout tables empty. The race check repeated after restart. Both disposable clusters were removed.
- [x] Run focused checks, lint, app and test types, related and full tests, offline build and signed-out loopback checks. 111 focused, 580 related and all 1,617 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 28 loopback checks passed.
- [x] Record evidence and release limits. 111 focused, 580 related and all 1,617 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 28 loopback checks passed.
- [ ] Rehearse the regular sign-in and sign-out controls with fictional accounts, two open previews and browser history on a loopback-only build.

**Recovery.** Stop on a changed account. Recover only the original attempt with its current receipt. Reconcile uncertain results before retrying. Never create another payment on a timeout or rely on the browser to establish that a payment completed.

### Current designer recipient verified locally · G2 / G3 / P0.4 / P0.5 · Verify the current recipient on designer previews

**December 29 Eastern · Revision 2026-12-29.32.** [Checks and limits](docs/development-history.md#current-designer-recipient). Local verification only. The pilot stays closed.

- [x] Trace the picker, mailing validation, preview renderer, storage metadata and reopen paths. Check how a changed selection could reach a PDF. The previous picker opened its own session and could send raw recipient values. The renderer and temporary download checked the sender or artwork without binding the selected recipient.
- [x] Bind the sample to the current source. Check saved and linked lists, owner and draft changes, an interrupted lookup, rejected rows, exclusions, expiry, page counts and altered references. The saved-list test processed 501 synthetic rows. A reproduced edit during a read now blocks download. Origin-only changes, a competing checkout and altered selection or mailing evidence also failed closed.
- [x] Check both pages of a fictional PDF. Reject missing or changed evidence on text-only and private-image previews. Keep owner, sender and expiry checks on download. PDF.js read exact text on each page, with and without private imagery. The separate linked mailing used the chosen deliverable on the front and the saved sender on the back. Withdrawal during checking blocked access. The 30-minute boundary held.
- [x] Exercise a switched order, late search, retry and focus return in the mounted picker. Keep recipient names and private search text out of URLs. Block stale selections. Five mounted cases passed. A held list left another list usable. Retry retained its source and required an explicit selection. A stale result did not replace it.
- [x] Run focused checks, lint, app and test types, related and full tests, offline build and loopback requests. 24 focused, 580 related and all 1,617 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 25 loopback checks passed.
- [x] Record evidence and release limits. 24 focused, 580 related and all 1,617 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 25 loopback checks passed.
- [ ] Verify the signed-in owner at every checkout step, including account switches during an interrupted approval, card setup or order submission.

**Recovery.** Reopen the current mailing and reselect the recipient. A hold cannot start a new validation. Retain existing owner-only checks and expiration. Review rollover of any unmarked older files separately. No existing file or account changes.

### Pending checkout protection verified locally · G1 / P0.0c / P0.1 / P0.5 / P0.9 · Protect pending checkout from a competing edit

**December 29 Eastern · Revision 2026-12-29.31.** [Checks and limits](docs/development-history.md#pending-checkout-protection). Local verification only. The pilot stays closed.

- [x] Trace draft, approval, recovery and provider paths. Confirm an application check alone can report a hold after the write. The interrupted-save fixture recorded the update before returning its hold. The baseline PostgreSQL schema lacked the pending draft reference. No approval was inferred from a matching total.
- [x] Prepare and exercise an additive migration in isolation. Verify the private receipt, complete matching row, stale approval, pending hold, legacy history, owner and post-association behavior. PostgreSQL 17.11 enforced both references. A missing owner, partial receipt, unapproved or changed sample, wrong amount or different closing revision failed. Prior records retained their independent recovery checks.
- [x] Force overlapping edits, review replacements and reservations in both orders using two PostgreSQL sessions. Assert an actual lock wait, one winner and consistent recovery across restart. Eleven competing and interrupted cases retained their expected state after restart, including a late save during a failed or unconfirmed close.
- [x] Recheck before a payment or upload. Keep pending work on hold. Preserve valid checkout, original recovery and one simulated handoff through interrupted replies. 77 focused checks passed. An interrupted close and an interrupted acknowledgment kept both references. Recovery used the original link. A separately rolled-back legacy replay also linked once. The main simulation confirmed one capture and one handoff. No external operation.
- [x] Run focused checks, lint, app and test types, related and full tests, offline build and signed-out loopback checks. 110 focused, 522 related and all 1,614 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 23 loopback checks passed.
- [x] Record evidence and release limits. 110 focused, 522 related and all 1,614 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 23 loopback checks passed.
- [ ] Bind the designer sample selection and PDF to the current owner, mailing, recipient and revision. Preserve the checkout and release holds.

**Recovery.** Keep the original draft, approval and attempt. Reconcile provider evidence before any retry. A missing or expired receipt never grants a new payment. Do not apply the migration to an existing database. Preserve legacy records and require separate rollout and recovery review.

### Interrupted order draft saves verified locally · G1 / P0.0c / P0.9 · Recover an interrupted order draft save

**December 29 Eastern · Revision 2026-12-29.30.** [Checks and limits](docs/development-history.md#interrupted-order-draft-saves). Local verification only. The pilot stays closed.

- [x] Trace the save queue, draft endpoints, wizard Back and designer actions. Reproduce two records after a lost first reply. The mounted wizard committed the first save, lost the reply and inserted again on the next edit. The original probe counted two inserts, no reads or updates and two distinct drafts.
- [x] Freeze the complete outgoing draft. Require the same owner, ID and an advancing revision. Reconcile missing responses without a second insert. Test concurrency, expired drafts, changed data, pending checkout, wrong accounts, invalid receipts and a stalled clock. The repeated wizard probe found one insert, one read, one update and one saved record with the last edit. Malformed replies and conflicting snapshots held. Two clients presented the same revision to an isolated PostgreSQL 17.11 backend. One edit won and the other held. A foreign update failed. After rollback and restart all seven tables were empty. Both editor routes withheld confirmation for a checkout waiting for its first receipt.
- [x] Confirm the active link recovers the one saved draft after reload. Keep current edits through a queued write, Back, designer navigation and failure. Hold unconfirmed work and clear it on sign-out. The mounted order page passed lost request, lost reply, queued edits, Back, Open Designer, reload and account switch. An extra switch before the first save exposed a missing recovery link. Both return paths now recover the same ID without changing the destination.
- [x] Run focused UI and route checks, related flows, lint, app and test types, full suite, offline build and signed-out requests. 75 focused, 496 related and all 1,606 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 19 loopback checks passed.
- [x] Record evidence and release limits. 75 focused, 496 related and all 1,606 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 19 loopback checks passed.
- [ ] Verify the race between a saved revision and a checkout reservation at the database. Then bind designer recipient searches and personalized previews to the current mailing. Keep real account, hosted and supplier checks separate.

**Recovery.** Keep this page open after an uncertain save. Check the exact original draft before another write. Compare a conflicting revision separately. Do not replace or duplicate a draft to clear a payment hold.

### Saved status and order recipient reads verified locally · G2 / P0.4 · Keep saved job status and designer recipient reads current

**December 29 Eastern · Revision 2026-12-29.29.** [Checks and limits](docs/development-history.md#saved-job-status-and-recipient-privacy). Local verification only. The pilot stays closed.

- [x] Trace the status, full report, rejected-address review and order recipient picker. Verify whether any current screen needs the old full CSV. Exercise expired jobs with private diagnostics. The two old endpoints returned 200 for an expired fictional job. The CSV included an accepted contact and a diagnostic. Status reported completion with a private message and no cache directive. No active application screen uses that CSV. The two compiled list-entry denials also lacked an explicit no-store rule.
- [x] Keep status read-only and owner-specific. Pin list import and selection to the original account and avoid caching a denial. Withhold stale or unverified counts, internal messages and contact data. End the legacy full CSV response without looking up a list. Keep the private rejected-address review. Both legacy lookups now return private errors on the expired example. The retired report read zero rows. Owner mismatches and unauthenticated list requests also read zero rows and returned private errors.
- [x] Recheck the entire job and source before projecting accepted order recipients. Reject stale lists, wrong owners, pending receipts, exclusions, ambiguous requests and late changes. Keep standalone list access separate. Block a pending review even with an older completed ID. The direct route checks and 119 focused tests passed. A pending review blocked pricing and payment even with the same job ID. The network-disabled full postcard case also blocked the stored order check on conflicting evidence.
- [x] Exercise actual local routes, service interruptions and no-write behavior. Run focused and broader tests, types, lint, full suite, build and HTTP checks. 119 focused, 480 related and all 1,583 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 18 loopback checks passed.
- [x] Record evidence and remaining access, retention and supplier limits. 119 focused, 480 related and all 1,583 full-suite tests passed. Changed-file lint and both application and test types passed. The offline build generated 118 pages and all 18 loopback checks passed.
- [ ] Verify real session and supplier evidence separately. Recover interrupted draft saves next. Then bind designer recipient searches and PDFs to the current source.

**Recovery.** Review rejected addresses in the original signed-in draft. Reconcile an unknown outcome against the original job. Do not repeat a supplier operation to find out whether it succeeded.

### Draft switching and interrupted checkout verified locally · G1 / P0.9 · Open only the selected order and preserve interrupted checkout

**December 29 Eastern · Revision 2026-12-29.28.** [Checks and limits](docs/development-history.md#draft-switching-and-interrupted-checkout). Local verification only. The pilot stays closed.

- [x] Trace the page, session, save queue, draft loader and server checkout records. Reproduce a same-page draft switch that leaves the old order visible. Before correction the URL changed to draft B but the page still displayed A. A separate synthetic lookup returned editable details after an interrupted hold and a submitted order ID for a conflicting draft.
- [x] Require one clear draft reference. Verify A to B and Back, malformed and stale replies, first save, later edits, navigation during a save and recovery after a failed save. Keep the previous account and order out of the next visit. The real order page with simulated routing hid old content through Back and Forward, ignored an older submitted-order reply, flushed a pending edit and protected concurrent saves and account changes.
- [x] Recover an already submitted order only from agreeing server records. Hold interrupted authorizations and conflicting evidence without exposing private data. Preserve same-attempt recovery and prevent duplicate or redirected payments. The current visit is checked before payment continuation and redirection. Both rollback-only PostgreSQL 17.11 tests refused replacement checkout after losing an attempt. All seven tables were empty after restart.
- [x] Check the actual components and local handlers. Run affected regressions, lint, app and test types, full suite, offline build and loopback checks. 50 focused, 462 related and all 1,582 full-suite tests passed. Lint, test and application types, the offline build and 15 loopback checks passed.
- [x] Record evidence and remaining native checks. 50 focused, 462 related and all 1,582 full-suite tests passed. Lint, test and application types, the offline build and 15 loopback checks passed.
- [ ] Verify navigation and interrupted payments in a native signed-in browser. Check legacy validation reports and status reads next, then interrupted draft saves.

**Recovery.** Return to the original draft or order after a failure. Keep the original payment for review. Never use a second checkout to resolve a missing confirmation.

### Order wizard validation recovery verified locally · G2 / P0.4 · Recheck mailing evidence in the order wizard

**December 29 Eastern · Revision 2026-12-29.27.** [Checks and limits](docs/development-history.md#order-wizard-validation-recovery). Local verification only. The pilot stays closed.

- [x] Trace the validation step, saved drafts, checkout and signed-in session. Reproduce progression with stale or conflicting results. Expired evidence, inconsistent counts and an inconsistent legacy job ID could reach Design. A previous useMailingData flag made validation optional.
- [x] Bind requests and replies to the current customer, selection and job. Retry the read only after a result is saved. Display only rejected rows from that job. Protect interrupted or late replies, panel changes and account changes. One simulated upload survived a failed summary read, saved draft, failed issue read, another save and successful rechecks. Closing the panel and switching accounts suppressed late replies.
- [x] Recheck counts, mode, timestamp, saved source and mapping before restoration. Keep zero deliverable available for review. Expiry must block progress, preserve the original payment hold and prevent a new authorization. All four conflicting cases returned to Address Validation. The isolated checkout stopped before authorization or kept the original simulated hold locked as appropriate.
- [x] Exercise the real components with synthetic responses. Run local order regressions, test and app type checks, lint, full suite, offline build and private route checks. Verified the wizard and simulated checkout in JSDOM. Native browser checks remain open.
- [x] Record evidence, limits and remaining native checks. 25 direct, 107 focused, 435 related and 1,580 full-suite tests passed. Both type checks, lint with one existing warning, offline build and 14 HTTP checks passed.
- [ ] Native review and supplier evidence remain open. Protect switching draft links and interrupted payment recovery next.

**Recovery.** Reopen only the current account's draft. Keep the original validation and any payment attempt for review. Never repeat a supplier operation or start another payment to recover a missing response.

### Private validation results verified locally · G2 / P0.4 · Confirm saved validation results privately without another job

**December 29 Eastern · Revision 2026-12-29.26.** [Checks and limits](docs/development-history.md#private-review-of-saved-validation-results). Local verification only. The pilot stays closed.

- [x] Trace saved, uploaded and manual sources, result readers and authentication. Reproduce an expired response revealing unrelated details. An expired fictional job returned HTTP 200 with an accepted recipient’s email, a private diagnostic and no cache directive.
- [x] Require the exact owner, input, mapping, mode, source order, result and time. Check pending receipts, original evidence for reuse and current exclusions. A replay or failure must cause no new job, write or external request. A changed mapping or edited record now holds even when addresses or counts agree. Recheck active ownership on each list page and reread the list after the receipt and exclusions.
- [x] Verify private responses and a minimal list of rejected addresses. Test wrong viewers, missing rows, repeated IDs, same-count changes, stale evidence, unavailable reads and the exact expiry boundary. 52 direct tests passed. A 41-address case confirmed rejected rows on three pages, including an earlier page revisited after a change. No supplier request or write occurred during a saved review.
- [x] Run local regressions, types, lint, offline build and unauthenticated HTTP checks. The three anonymous validation requests returned 401 with private, no-store. The existing Edge warning remains.
- [x] Record results and any limits. Follow with wizard verification on resume and account changes. 52 direct, 153 focused, 422 related and 1,574 full-suite tests passed. Lint, both type checks, offline build and 14 local HTTP checks passed.
- [ ] Check the order wizard on interrupted reviews, expired evidence and changes to the current account or list. Keep larger hosted workloads and supplier behavior open.

**Recovery.** Keep the saved job. Hold unavailable or conflicting evidence for review. Never restore the unfiltered result feed or treat an unreadable receipt as permission to begin a fresh check.

### Local mailing exclusion checks verified · G2 / P0.4 · Check current mailing exclusions before validation and reuse

**December 29 Eastern · Revision 2026-12-29.25.** [Checks and limits](docs/development-history.md#mailing-exclusions-before-validation). Local verification only. The pilot stays closed.

- [x] Trace validation, cached results, pending receipts, checkout and final eligibility checks. Reproduce a suppressed recipient reaching simulated validation. A fictional opt-out reached a simulated batch and returned HTTP 200, one synthetic supplier operation and four writes before the fix.
- [x] Require a complete exclusion check for manual, saved and uploaded rows. Hold opt-outs, returns, missing evidence and inconsistent pages. Keep separate units and customers independent. The direct client fixture withheld all three source types. Disposable PostgreSQL 17 returned the same owner’s 502 exclusions across two pages, including after restart.
- [x] Check the exact cache, prior checks and interrupted jobs. An existing receipt must survive a hold. A later exclusion must prevent use of the new result without repeating billing. 48 targeted cases passed after adding the receipt recovery, standardized evidence and UUID comparison checks. No real validation took place.
- [x] Verify the same boundaries at checkout and on retries. Run focused and related checks, type checks, lint, the full suite and the offline build. The proof and checkout retries withheld exclusions. Reviewed the changed files. The existing Edge warning remains.
- [x] Record verified results, limits and recovery. 48 direct, 138 focused, 405 related and 1,571 full-suite tests passed. Lint, both type checks, offline build and 11 local HTTP checks passed.
- [ ] Hosted isolation and supplier evidence remain open. Verify saved validation results privately against the current selection next.

**Recovery.** Keep the original selection and any unresolved validation receipt. Do not silently remove anyone, erase historical opt-outs or start a new check. A corrected list must pass a fresh review before checkout.

### Local QR proof comparison verified · G3 / P0.5 · Read the QR content from the reviewed proof

**December 29 Eastern · Revision 2026-12-29.24.** [Checks and limits](docs/development-history.md#qr-proof-comparison). Local verification only. The pilot stays closed.

- [x] Reproduce rectangular distortion, faint or hidden content and partial personalization. Trace editor, proof, preflight and order checks. A 180 × 90 frame stretched the symbol to 129.6 × 64.8 PDF points. A white cover, an almost-white code, 10-unit width and an extra brace all passed before the fix.
- [x] Render the same square in the editor and PDF. Keep four empty modules per edge. Cover changing values, invalid inputs, locks, rotation and reopening. Withhold unresolved content until the actual fields are available. Both views centered the square. The simulated editor preserved keyboard focus, displayed no earlier symbol after failure, respected locks and recovered LF, CRLF and CR text.
- [x] Check contrast, printable size, reserved areas and later layers on each side. Reject bad proofs before storage and approval. Keep the original static product and multi-recipient restrictions. Both handlers held the covered symbol, overflow from later copy, a rotated stroke and reserved areas without creating files or receipts. Both static hashes stayed unchanged. All 81 focused checks passed.
- [x] Read the actual payload independently from rasterized fictional pages. Compare with the expected text and destinations. Include damaged and wrong controls. The reader recovered 12 PDF pages at 300 dpi. It also checked 40 controls across eight masks, plus damaged copies and borders. All nine table pages passed again.
- [x] Repeat applicable checks. Record evidence, limits and recovery. 81 focused, 325 related, 1,556 full, 12 QR pages, nine table pages, types, lint and offline build passed.
- [ ] Native editor and physical scan checks remain open. Check owner-wide mailing exclusions before validation and reuse next.

**Recovery.** Retain the original editable content. Withhold unusable proofs, clear any earlier code and correct the source before a fresh review. Keep physical and supplier qualification separate.

### Local upload publication verified · G2 / P0.0c / P0.4 · Verify every recipient before making a saved upload available

**December 29 Eastern · Revision 2026-12-29.23.** [Checks and limits](docs/development-history.md#verified-upload-publication). Local verification only. The pilot stays closed.

- [x] Trace first publication, receipt recovery and mapping. Reproduce a same-count edit during the first save and a wrong list reference returned to the editor. A response with a different list reference and name still advanced. A changed ZIP at row 501 produced HTTP 200 and one visible list.
- [x] Compare all staged rows with their original source positions and selected fields across all pages. Check team, owner and upload metadata. Keep changed, truncated, competing or incomplete versions unavailable. All 501 rows passed on intact lists. A changed ZIP, apartment, extra column, status, position, membership or partial read held the list. A conflicting active marker also blocked selection and validation.
- [x] Test the local migration on a new isolated cluster, including legacy counters, simultaneous edits, equal counts, a restart, publication, a missing revision and isolation. Verify grants, policy, active lists and cleanup. A pending edit blocked publication through a restart. Exactly one corrected attempt succeeded. A simultaneous membership suspension blocked activation. Ordinary owner edits retained the list version. The temporary cluster was removed.
- [x] Require an exact confirmation of the current file, name, row count and attempt before advancing. Test a lost answer, replays and changed files in the simulated editor. Both fictional formats passed. Replaced, cancelled, wrong, late and malformed answers could not advance. The same file recovered one confirmed list.
- [x] Repeat applicable checks. Record evidence, limits, rollout order and recovery. 111 focused, 331 related, 1,549 full, PostgreSQL rollback and races, simulated migration inventory, types, lint and offline build passed.
- [ ] Verify the installed Supabase stack and native workflow separately. Check QR payloads, sizing, layers and printed output locally next.

**Recovery.** Keep pending rows unselectable. Check for an existing receipt under the same owner before retrying. Preserve changed or uncertain versions for staff review. For a future release, verify the migration first. An older app can read previously published lists. A failed upgrade must keep unverified uploads paused.

### Local table proofs verified · G3 / P0.5 / G2 · Keep every table cell in the reviewed proof

**December 29 Eastern · Revision 2026-12-29.22.** [Checks and limits](docs/development-history.md#complete-table-proofs). Local verification only. The pilot stays closed.

- [x] Reproduce a dropped field and an overflowing cell. Trace the editor, inspector, draft representation, preflight, both proof routes, and separate product checks. The original ragged second row lost the phone field. The renderer accepted 46 W characters in a 120-unit cell. Neither caused a preflight warning. Both preview routes use this renderer.
- [x] Verify a rectangular table against declared dimensions. Keep intentional blanks. Hold inconsistent rows, invalid cells, missing fields, overflow and invalid placement. Preserve the original editable draft. Both malformed examples now stop before PDF creation. A valid control preserved all four values in order.
- [x] Check the header, column widths, line breaks, scaling, grid, partial opacity and pivot in PDF output. Compare the simulated canvas and keyboard editing. Verify locked layers, undo and reopen. Nine rasterized pages passed across the letter and 6 x 9, including four rotations and a dark background. Simulated React checks passed focus, plain text, Escape, lock, undo, redo, isolation from other layer shortcuts and reopening. Overlaid content held.
- [x] Verify both preview routes hold invalid content before storing or registering a proof. Preserve the marked and unmarked static 4 x 6 controls. Both isolated routes refused missing, inconsistent and oversized table content on each side. Neither wrote a file or registered a proof. The static controls still matched.
- [x] Repeat applicable checks. Record limitations, recovery and the next action. 67 focused, 307 related, 1,547 full, nine rendered pages, types, lint, offline build and held requests passed.
- [ ] Repeat in the target browser and verify physical output separately. Check every saved upload row before making the mailing list available next.

**Recovery.** Keep the source draft and literal fields. Correct the table or restore a complete version, then render a fresh proof. A preview cannot enable a restricted product.

### Local shared request limits verified · G1 / P0.4 / G5 · Verify shared request limits and validation reservations

**December 29 Eastern · Revision 2026-12-29.21.** [Checks and limits](docs/development-history.md#shared-request-and-budget-checks). Local verification only. The pilot stays closed.

- [x] Trace existing counter and billing decisions. Distinguish a consumed request from a reserved supplier expense. Preserve the simulated budget, one-use job controls and all real spending holds. Checked the RPC and simulated ledger. With the header included, 1,000, 199 and 999 addresses cost 600, 400 and 400 fictional cents. Only the budget rehearsal reserves a cost.
- [x] Bind limits to a checked identity and operation. Withhold work on malformed replies, interruption, identity change or unavailable counters. Check a legitimate retry and independent scopes. Verify that private values stay out of errors and logs. The isolated requests returned 401, 409, 429 or 503 without using an upload body. A retry within the quota saved one original.
- [x] Race independent counter clients on actual local SQL. Verify the exact boundary, account isolation, restart, lost reply and renewal in a later window. Confirm the temporary cluster is removed. Four waiting writers produced counts one through four. Two were admitted. The counter survived restart, then a separate one-second window reset. Both disposable clusters were removed.
- [x] Race two workers for the final fictional budget and the last available job. Retry after interruption and restart. Confirm no second reservation, debit or acceptance. One worker used the final 400 simulated cents. In the separate job-count exercise, one claimed batch five with 1,500 simulated cents left. Replays left both balances unchanged.
- [x] Repeat applicable checks. Document evidence, unresolved permissions, policy decisions and recovery. 59 focused and 201 related tests, the SQL exercises, both type checks, lint, build and private responses passed. All 1,539 tests passed.
- [ ] Keep hosted counters and real budget enforcement open. Compare table layout, merge fields and approval holds next.

**Recovery.** A lost counter reply may use a slot. Wait for a new window and recheck. Hold any uncertain billing claim until reconciliation. Never reset a shared limit or retry a supplier operation to resolve uncertainty.

### Local personalized proof text verified · G3 / P0.5 / G2 · Keep personalized text inside its proof frame

**December 29 Eastern · Revision 2026-12-29.20.** [Checks and limits](docs/development-history.md#personalized-proof-text). Local verification only. The pilot stays closed.

- [x] Trace letter and postcard text, substitutions, required-field checks, fonts, positioning, both preview routes and saved proof comparisons. Measure the existing mismatch and freeze a 4 x 6 byte comparison. The 100-unit editor expected center 280. A rendered heading measured 233.25. A longer message reached 283.5 below a frame ending at 134. Captured both 4 x 6 files as byte-length and hash controls before editing.
- [x] Use the PDF font and per-line positions for wrapping, horizontal alignment, padding and center rotation. Preserve explicit lines. Hold overflowing, malformed, invisible or unsupported text after the merge without silently changing the font, shrinking, clipping or losing a recipient field. Static canvas labels and PDF text use the same line positions. Measured 2,592 visible glyphs in the local viewer. The rotated ink and mailing area checks passed.
- [x] Keep preflight and both previews consistent. Show safe repair instructions. Confirm a failed merge cannot publish a proof or enable approval. Keep existing product gates. Hold Property Address without an independently verified property field. Preserve the mailing alias, existing drafts and ZIP strings. Both simulated proof routes rejected unverified fields and incorrect layout before publication. Incomplete checkout proofs supplied no approval. The property token remains a hold until it has a separate source.
- [x] Check fresh Yellow Letter and larger card examples, both sides, long names, lines at the limit, font choices, missing glyphs, opacity and rotation. Inspect actual rendered PDF positions and verify both 4 x 6 controls. Ten rendered pages passed, including both Yellow Letter sides. Both marked and unmarked 4 x 6 outputs retain their previous file length and digest. The local heading now centers at 280. The overflowing message is held.
- [x] Repeat checks and document results, limitations and recovery. 55 focused, 249 related and 1,533 full tests passed with type checks, lint, build, ten page layouts, fifteen personalized pages, unchanged controls and private route holds.
- [ ] Obtain separate property data and supplier samples before qualifying those fields or fonts. Check shared request counters and the final fictional validation reservation next.

**Recovery.** Keep the original draft and approved revision. Correct the source or layout, generate a fresh proof and review both sides. Do not infer review of a new PDF from an earlier approval.

### Local private image placement verified · G1 / G3 / P0.0c / P0.5 · Place a private image without exposing the file

**December 29 Eastern · Revision 2026-12-29.19.** [Checks and limits](docs/development-history.md#private-image-placement). Local verification only. The pilot stays closed.

- [x] Trace selection, upload, drag, background, undo and save through the editor and proof consumers. Keep the normal page disconnected. The regular page does not supply the transfer service. Only the isolated test injects a personal directory, checked transfers and a simulated save response.
- [x] Recheck the owner and latest image for each explicit action. Stop on a changed page, history, mode, file, replacement target or session. Recover the original upload after lost confirmation without a second write. A lost reply reused the original operation and receipt. A later failed placement check kept a confirmed file selectable without another upload.
- [x] Keep filenames, URLs, original bytes and permits out of private layers, history, backups and drags. Preserve user labels, background settings and independent page edits. Reject stale selections and out-of-page drops. Account for the centered board at different zoom and pan settings. Checked request bodies, automatic and manual backups, undo and redo, drag expiry, stale drops and the centered board calculation.
- [x] Exercise placement, replacement, background upload, held access, drag, retry, undo, redo, recovery and switching users with the actual components and simulated services. Check that protected image proofs stay in review. Ran the regular editor in the simulated DOM. Checked save, preview and handoff during stalled transfers, plus concealment and switching accounts. The ordinary service remains disconnected.
- [x] Repeat applicable checks. Document constraints, evidence and the next action. 62 focused, 238 related and 1,522 full tests passed. Type checks, lint, build, file review, local HTTP holds and PDF comparisons passed.
- [ ] Keep the regular picker closed. Verify native browser layout, persistent private transfers, permissions and print acceptance separately. Check proof text alignment, wrapping and overflows after personalization next.

**Recovery.** Keep the original document and file when any check fails. Select a verified original again after a change. Do not reuse a stale drag or authorize printing from a successful preview.

### Local protected editor display verified · P0.5 / G1 / G3 · Reopen protected images in the designer

**December 29 Eastern · Revision 2026-12-29.18.** [Checks and limits](docs/development-history.md#protected-editor-display). Local verification only. The pilot stays closed.

- [x] Trace active image and background consumers across the designer, server proof and history. Verify exact private source references and unsupported shapes. Keep hidden or inactive placements out of this page's reads. Traced the editor, inspectors, print checks, PDF bleed, library and backup format. Repeated references use one original per side.
- [x] Check fresh permissions, bytes, decoding, expiry and ownership for all required originals. Hold the set on changes during verification. Limit browser memory and resolve a reused image once per page. The owner-bound verification call rechecks the set after decoding. Lost receipts, changed accounts and an incorrect response ID hold all images.
- [x] Display checked artwork in the canvas, inspector and preflight using temporary local URLs only. Compare background fitting to the proof bleed. Preserve inline image editing and hold private cropping. No temporary URL, bytes or permit in saved designs. The selected and unselected frame kept the same dimensions. Background-only pages stay visible. Both sides and both orientations matched the 4 x 6 PDF bleed with and without marks. The separate pilot print check remains restricted.
- [x] Rehearse interrupted reads, page changes, stale selection, bad files, conflicting references, retry, active tab changes, expiry and sign-out. Check no owner can reopen another account’s originals. Keep native browser evidence separate. 47 focused tests passed. The DOM fixture exercised the actual canvas, simulated image load and tab events, failed display, full-set disposal and two fictional accounts. Four PDF comparisons matched at 200 dpi.
- [x] Reproduce the editor import timing issue alongside the batching UI. Keep the drawing context independent of the account provider. Verify the separate checkout fixture waits for the pending PDF page and keeps approval disabled. The 230 combined checks and 15 delayed file reads passed.
- [x] Repeat relevant checks and record results, gaps and the next action. 47 focused, 230 broader and 1,514 full checks passed. Types, lint, offline build, local HTTP, PDF and file checks passed.
- [ ] Keep the regular reader and customer access closed. Qualify native display, private storage persistence and supplier proof separately. Check the file selection path, placement, undo and background handling next.

**Recovery.** On lost access, discard temporary images and recheck the current page after sign-in. Leave original references and unsaved edits intact. Do not substitute a local URL, copy image bytes into a design, change the original, approve a proof or reuse a prior permission.

### Local personal file transfer checks verified · G1 / P0.0c / P0.5 / G4 · Recover a customer's private file transfer

**December 29 Eastern · Revision 2026-12-29.17.** [Checks and limits](docs/development-history.md#private-media-recovery). Local verification only. The pilot stays closed.

- [x] Trace personal files, account checks, current upload and read contracts, filename and owner changes, and UI recovery. Keep legacy public links off. Use the same 30-minute file permission on client and server. The regular media page supplies no transfer service. The routes remain disconnected by default.
- [x] Check personal PNG and JPEG uploads, exact receipt and read-back. Keep an opaque operation ID for explicit recovery after an interruption or restart. Avoid saving names, image bytes, permits, session data or viewer IDs in browser storage. Test simultaneous attempts and changed files. A confirmed early rejection allows a repaired image. An uncertain save keeps its original operation ID. Tested two tabs, delayed sign-in and cancellation during read-back.
- [x] Verify the original before a preview or explicit download. Stop on wrong user, changed metadata, wrong bytes, missing or expired permission and canceled work. Clean up temporary URLs, interrupted loads, sign-out and account changes. Checked exact bytes, expiry, changed viewer, invalid responses, pending reads, tab hiding and temporary URL cleanup.
- [x] Test the local library interface, keyboard labels, clear recovery instructions and default hold. Verify client, route, directory and original behavior with simulated external services. Distinguish local DOM checks from native browser evidence. 37 focused checks passed, including the actual React library with a fictional service and a simulated browser. Native browser access remains unverified.
- [x] Repeat applicable checks, record results, limits and the next action. Keep storage, account and release gates in place. 209 broader and 1,508 full checks passed. App and test types, changed-file lint, offline build, local HTTP and file checks passed.
- [ ] Verify real browser storage, Web Locks, downloads, account changes and private storage separately. Lost local recovery tickets require review. Leave ordinary transfers, customer access and release closed.

**Recovery.** Do not repeat a lost upload automatically. Re-select the exact file after sign-in to check the original operation. Require review for conflicting records. An unknown storage configuration keeps transfers closed. No real user files are needed.

### Local issued proof checks verified · G1 / P0.5 / G3 · Verify issued private previews

**December 29 Eastern · Revision 2026-12-29.16.** [Checks and limits](docs/development-history.md#published-private-previews). Local verification only. The pilot stays closed.

- [x] Trace temporary storage, existing authenticated links, expiry and cleanup. Reproduce a stale read after an interrupted publication or loss of original access. Preserve ordinary unexpired previews and the existing retention markers. Both protected routes initially reopened a file after ownership changed. Confirmed the lost publication label plus lost receipt could otherwise resemble a legacy file. The PDF now carries an independent nonprinting marker.
- [x] Bind the owner, route, ID, exact PDF, complete protected source set and any sender binding. Store no receipt, file IDs or image bytes in the download URL. Refuse uncertain, missing or conflicting evidence. Never infer payment or production eligibility from a preview. Only the pending entry for those exact inputs can be confirmed. Neither a pending entry nor a protected preview can authorize payment. The expiry clock starts before staging.
- [x] Test both routes with new requests after issue, duplicate and interrupted confirmation, account changes, lost access, stale content, store and timing errors, restored state and missing records. Check the instant of expiry and failures during a read. 56 focused tests passed, including both cookie downloads, explicit viewer checks, simultaneous confirmation and the last millisecond of the access window. All 4,925,000 pixels matched across four independent comparisons.
- [x] Run focused and broader checks, types, lint and an offline build. Record results, limitations and remaining release gates. 56 focused, 207 broader and 1,506 full cases passed. All 4,925,000 pixels matched. Types, lint, offline build, eight local HTTP checks and file checks passed. Existing Supabase Edge warning remains.
- [ ] Qualify a real private destination, published-record persistence, managed keys, rollback and retention, real browser navigation and actual printer handling separately. Keep image approval, payments and release closed.

**Recovery.** Withhold the file on any mismatch. Keep unconfirmed files under existing cleanup rules. Require a fresh full review and leave older protected records intact. No external storage or database changes, charges, trial or deployment.

### Local private proof references verified · P0.5 / G1 / G3 · Match private artwork to the proof

**December 29 Eastern · Revision 2026-12-29.15.** [Checks and limits](docs/development-history.md#private-artwork-in-proofs). Local verification only. The pilot stays closed.

- [x] Inspect source formats and render callers. Require an unambiguous ID and exact original checksum. Preserve the design and both backgrounds, with no storage link, grant, copied bytes or filename in the reference. Verified the stable reference in the saved row, lost create and edit replies, account-scoped backup and draft. The row ID is stored separately on creation.
- [x] Verify each visible file under the current owner and application request. Check the exact source again at publication. No remote fetch or automatic public fallback. Reject conflicting, malformed, mixed, stale or revoked references before releasing a PDF or registering a sample. Reproduced stale authorization with two files, then checked all distinct IDs together after reading bytes. Confirmed byte-identical output for an inline and a private copy of the same image.
- [x] Verify simulated preview and checkout storage, rename, content, replays, partial failures, expiry or account change and an interrupted proof. Confirm the existing print eligibility and payment policy stay closed. Both handlers originally returned success after a late revocation. With the new checks, all 37 focused tests passed. The actual checkout rehearsal stopped registration when verification failed. A sample write already in progress may finish without returning a handle.
- [x] Exercise new and prior cases, run applicable type, lint, build and file checks and document the evidence, limitations and next step. 37 focused and 199 broader checks passed, plus all 1,499 in the full suite. Three disposable PostgreSQL clusters, 248 reference samples, types, lint, file checks, six held HTTP requests and the 117-page offline build passed. The existing Supabase Edge warning remains.
- [ ] Recheck issued and interrupted temporary files on access. Keep hosted storage, real browser history, image qualification, official proofs and production on hold.

**Recovery.** Resolve a current private reference again on every review. If it cannot be confirmed, correct the design and require a fresh proof. Never repair it by substituting another image. Keep historical access, native browser and live acceptance checks open.

### Local artwork transfers verified · G1 / P0.5 · Recover private artwork transfers

**December 29 Eastern · Revision 2026-12-29.14.** [Checks and limits](docs/development-history.md#private-artwork-recovery). Local verification only. The pilot stays closed.

- [x] Trace former public paths, grants and the personal library. Separate editable display names and labels from the original bytes and upload identity. Prove the existing transfer routes stay closed. The old code used the avatar bucket, returned public URLs and attempted deletion after an inconclusive database reply. Keep transfer and sharing disabled on all public paths. The new exercise requires an independent protected store. No new permissions.
- [x] Require a current owner for every request, a verified private destination, bounded verified originals and a create-only operation. Match both the protected object and the database index. Issue no public URL. Reject forged paths, unverified files, invalid inputs, tenant changes and missing storage assurances. The real new routes return a private 503 without reading a body. Injected operations use a signed-in viewer, their own scoped database client, PNG or JPEG verification, no overwrite, an independent original and a versioned receipt. An unreadable answer cannot authorize a new file.
- [x] Check interrupted saves before and after indexing and final confirmation. Retry with the original operation. Simulate restart, competing writes, altered data, late edits, duplicate requests and rollback. Never replace or remove another file or resurrect a confirmed missing record. A forced interleaving initially rejected an identical upload completed by a peer. It now verifies a newly appeared receipt against a fresh row. Simulated interruptions, competing changes, matching retries, missing originals, missing accepted rows and metadata edits passed.
- [x] Exercise authenticated, expiring reads including changed owners and stale or changed data. Test two simulated accounts, wrong IDs, revoked access and incomplete responses. Check request and response privacy. Current authorization and time are checked again before loading content and after reading it. Forced sign-out, scope changes, expiry during receipt lookup, expiry in flight, stale selection, public or missing stores and another user all blocked. Returns bytes with private no-store headers only to the matching session.
- [x] Verify the real database queries in disposable PostgreSQL, check precision, and repeat focused, broader, type, lint, build and file checks. Record evidence and outstanding production requirements. Passed 15 focused, 157 broader and 1,493 full Mocha tests including the Windows fixture checks. Both TypeScript checks and ESLint on 13 files passed. The offline build generated 117 pages.
- [ ] Verify the dedicated hosted store, Auth and permission evidence, managed keys, limits, physical separation, interrupted object publication and real browser behavior before any rollout. Keep public and signed storage paths disabled.

**Recovery.** Keep the same operation and bytes for a retry. Hold a discrepancy for review. Do not delete the original or fall back to public storage. Reconnect the editor only through explicit private resolution in a separate local exercise.

### Local image proof checks verified · P0.5 / G1 / G3 · Verify images before publishing a proof

**December 29 Eastern · Revision 2026-12-29.13.** [Checks and limits](docs/development-history.md#complete-image-proofs). Local verification only. The pilot stays closed.

- [x] Trace upload, edit, preview, checkout and proof regeneration. Reproduce a missing image and damaged bytes. Check handling of incomplete placeholders, references, QR codes and unsupported formats. A fictional missing image and a damaged PNG each returned a two-page PDF with no image. The old renderer fetched one supplied URL through the test double. The placement code scaled images to the full frame and caught QR failures without stopping. The prior 1-pixel test PNG declared an 11-byte data chunk but the end marker was displaced by two bytes.
- [x] Require readable, bounded artwork. Hold images that need private retrieval until ownership and bytes can be verified. Do not fetch supplied URLs. Keep the pilot restrictions unchanged. Return a private, actionable error before a rejected file reaches storage. A failed image or QR now blocks both simulated writes. Both preview screens show a specific correction and withhold the PDF. A failed checkout clears the price and approval. Missing and invalid editor sources also failed before the changes. The new display, crop and measurement checks passed.
- [x] Exercise valid images, including transparent, wide, tall, rotated and partially opaque content, centered cover and contain, bleed, crop marks, front and back. Keep hidden layers hidden. Check actual PDF content and render sample pages independently. Poppler passed 248 color checks across four rendered pages. Both legacy sides keep backgrounds. Corrected an older damaged image example and retained it as a negative test. Nonempty QR destinations that lost a field, invisible or clipped codes and an unrecognized image layer now require correction.
- [x] Stabilize the temporary proof and reservation restore steps on Windows. Two directory renames failed in the full run. Both identical cases passed separately in the same sandbox. Bound any fixture retry to verified original paths and unchanged directories. Keep every approval, checkpoint, failure and recovery assertion. The four fixture tests and all related restore paths passed together, 60 in total. Both file checks passed after replacing an unsupported BigInt literal.
- [x] Verify route failures, storage calls and missing outputs. Exercise both new and existing design and checkout checks. Run lint, both type checks, full tests and a local offline build. Passed 176 focused and 1,474 full Mocha tests on repeat. After a fixture-only change, 60 restore and reservation checks passed. Both TypeScript checks and ESLint on 33 files passed. The offline Next.js build generated 116 pages.
- [ ] Check the actual browser, camera readability, private storage, supported native decoder and physical production proof separately. No product or printer authorization follows.

**Recovery.** Correct the artwork, recheck each affected page and require a fresh review. Keep prior proofs separate. Proceed to protected artwork storage simulations only after verifying the renderer.

### Local file record checks verified · P0.0c / G1 / G2 / G4 · Verify personal media records

**December 29 Eastern · Revision 2026-12-29.12.** [Checks and limits](docs/development-history.md#personal-files-and-interrupted-edits). Local verification only. The pilot stays closed.

- [x] Trace the active media, dashboard, designer and API paths. Reproduce unintended public rows, extra fields and lost labels with a fictional transport. Check the storage and record definitions. The previous handler returned another fictional account’s public record, a raw path and a custom field. Both edits returned success from one starting state. The second erased the first label. A public bucket also serves avatars.
- [x] Require a verified same-account response. Check exact personal pages, empty or partial data and invalid tags. Withhold unsafe paths and unsupported actions before file transfer or tag creation. Verify direct callers and error handling. The installed SDK and in-memory transport returned 1,001 records in order. Missing totals, partial pages, stale identities, ambiguous names, malformed files and interrupted edits all held. Eight legacy file paths stopped before database or storage calls. The tag count first showed three instead of one. The two surfaces now exclude public, team and delegated rows consistently.
- [x] Compare the file and its reviewed revision on every name or tag edit. Preserve unrelated metadata. Check tag identity, commas, duplicate names, case normalization, repeated changes, interruptions, conflict, links and a restart in disposable PostgreSQL. The PostgreSQL 17 test paused both transactions on the same record. Exactly one updated it. The loser could not overwrite it. Reopening after a lost reply recovered the original version and label without a second write. Both tag and file database rehearsals cleaned up their clusters.
- [x] Verify actual UI behavior with fictional accounts, including several selected files, an uncertain second save, current selections, expired replies, sign-out, history and a new login. Keep an uncertain edit on hold and recheck without resubmitting it. Covered 25 files, two layouts and both forms with simulated visibility and page events. Confirmed the original two writes after a lost reply without replay. A deliberate new action changed only the third file. The isolated review exposed a stale selection, an unselected label collision and a later conflicting edit. All three passed after correction. The native browser remains unavailable.
- [x] Run focused and broader regression tests, lint, both type checks and the offline build. Document results, remaining evidence and next action. Passed 32 focused and 1,457 full Mocha tests. Both TypeScript checks and ESLint on 38 files passed. The offline Next.js build generated 116 pages.
- [ ] Check real browser, Auth, permissions, private file transfers, signed expiry, sharing and proof integration. Do not infer storage protection from the file metadata.

**Recovery.** Recheck the original account and reviewed revision. Never replay uncertain writes, treat an old signed URL as proof of privacy or repair a file association from a filename. Next, verify protected artwork delivery, upload and designer integration with locally simulated private storage.

### Local list filter checks verified · P0.0c / G1 / G2 / G4 · Verify mailing list filters

**December 29 Eastern · Revision 2026-12-29.11.** [Checks and limits](docs/development-history.md#mailing-list-filters-and-personal-tags). The pilot stays closed.

- [x] Trace consumers and reproduce cross-account tag names, mismatched sort choices and unstable selections. Confirm which filters apply to lists. Keep unsupported recipient and mailing history claims out of the results. The original transport exposed a foreign tag name on an accessible list. The sort menu ignored count direction. Reversing the input changed both top and sample selections. The January hook included January in last month and retained different quick and advanced tag choices.
- [x] Check paged active lists and personal tag links separately. Preserve accessible lists and distinguish incomplete evidence from no matching tags. Verify account changes, invalid rows, empty results, repeated or missing pages. Six focused SDK checks passed. An isolated PostgreSQL 17 rehearsal returned 1,001 active lists and 1,001 personal links, including a shared list. A change in visibility between pages withheld tag results. A newer read and both viewers after restart retained the right IDs and unchanged associations. The local SQL exercise simulates list access. Docker Desktop is stopped, so the separate Auth and PostgREST exercise remains open.
- [x] Unify quick and advanced tags. Verify name and list filters, date windows across month boundaries, grouped rules, count ranges, repeatable samples, exact sorting and pagination. Keep saved names and IDs intact. Thirteen directory, criteria and history tests passed. The prior-month test returned only December instead of December and January. Both controls showed the same IDs. Equal counts, repeated samples and reversed inputs gave consistent membership.
- [x] Exercise real React components locally with controlled replies, account changes, stale selections and a second page. Check independent database evidence where available and record any integration gap. React document checks passed with 23 lists, matching table and menu sorts, restored search focus, blank and fractional conditions, stale selections, a missing page, changed viewer, delayed links and zero writes. Existing record edits, exclusions and sign-out checks passed. The simulated focus event still emits a Node timer warning. Actual browser checks remain open.
- [x] Run focused and broader regression checks, lint, both TypeScript checks and the offline build. Document release blockers and the next eligible work. Passed 47 focused and 1,450 full Mocha tests. Both TypeScript checks and ESLint on 34 files passed. The offline Next.js build generated 116 pages. Six follow-up cases passed, including delayed records after a missed account event and withdrawn list dialogs.
- [ ] Keep actual browser use, Docker Auth, PostgREST, event delivery and database access policies open. No permission changes.

**Recovery.** Do not infer access or missing associations from a partial read. Withhold incomplete filters, recheck the session and reread. No record repair or grants. Next, follow tag creation through media upload and editing.

### Local personal tag checks verified · P0.0c / G1 / G2 / G4 · Verify personal tags

**December 29 Eastern · Revision 2026-12-29.10.** [Checks and limits](docs/development-history.md#personal-tag-history-and-media-counts). The pilot stays closed.

- [x] Trace tag consumers and stored associations. Reproduce incorrect totals, unsupported success and ambiguous account requests using simulated transport. Separate application checks from the pending database access decision. The simulated routes returned a different account hint with the parent field, counted one media file twice, called a failed read unused and claimed a deletion with no matching row. In a React document the prior label survived sign-out and a hidden tag still counted. List links use IDs while media stores names. Teamless tags still need a separate policy review.
- [x] Check owner, creator, visibility and viewer. Count each personal media file at most once per label. Distinguish unavailable, ambiguous and verified zero results. Test a second page, duplicate labels and incomplete or mixed responses. Keep mailing lists and recipient counts separate. Actual route handlers and the local Supabase SDK transport passed two identities, 1,001 labels and assets, exact totals, conflicting page counts, replay, invalid entries and repeated names. An incomplete media read leaves the names available and the media count unavailable.
- [x] Require verified private saves and fresh reads of the same record. Test conflicts, interruptions, repeats, simultaneous writers and preserved existing links with disposable records. A failed lookup cannot trigger another creation. Real PostgreSQL 17 locks with a disposable adapter demonstrated one creator and one editor from concurrent requests, independent ownership of an equivalent label, intact associations and no additional write on lost replies, restart or replay. Corrected a malformed UUID found by the rehearsal. No regular database connection.
- [x] Render the manager with fictional accounts. Check search, category, usage, navigation, both layouts, stale requests, hidden documents, sign-out, another login, incomplete replies and recovery. Withhold unsupported controls. Passed React document checks at 375 and 1,280 simulated pixels. An ordinary tab change preserves an edit in memory after a fresh session and original-row check. A changed original closes the editor. Lost replies required a new read. Actual browser verification is still open.
- [x] Check focused tests, changed-file lint, both type checks, the full suite and an offline build. Record limits and the next unblocked work. Passed 21 focused and 1,438 full Mocha tests. Both TypeScript checks and ESLint on 25 files passed. The offline Next.js build generated 116 pages.
- [ ] Keep direct database access, real browser use, external writers and unresolved tag actions open. No permission changes.

**Recovery.** After uncertainty, reread the current account. Do not retry writes automatically or repair a link from a label alone. Keep database policies and supplier access unchanged. Next, check the active list filters and preserve the owner scope of nested tags.

### Local staff account checks verified · P0.0c / G1 / G4 / G5 · Verify staff account history

**December 29 Eastern · Revision 2026-12-29.9.** [Checks and limits](docs/development-history.md#staff-account-history-and-credit-checks). The pilot stays closed.

- [x] Reproduce a missing count or stale directory, an unsupported password-reset claim, an unverified credit balance and an incomplete order view. Trace readers and writers before changing a contract. An offline route returned one profile with a total of zero, an unused settings field and no private cache header. A simulated page kept the profile after sign-out and marked an unknown status active. Source review found a reset link reported as email sent and no link to orders older than 20. A 51-entry sample hid the incorrect first balance. Simultaneous fictional changes of $2 and $3 from $1 both succeeded as $3 and $4. A failed read started another entry from zero.
- [x] Verify filtered counts and deterministic pages with both staff roles. Reject invalid filters, unexpected fields and incomplete results. Preserve missing statuses, display only relevant details and keep account actions on the reviewed profile. Passed route and simulated page checks for staff, non-staff, exact filtered totals, split names, interrupted searches and owner-specific order navigation. The original extra profile field and the missing total now each withhold the directory.
- [x] Reconcile all available entries for the selected account in integer cents. Check more than 50 records, ties, corrupt balances, missing profiles and unreadable history. Hold unverified changes. Simulate simultaneous adjustments and a lost reply. Admit at most one successor to the balance staff reviewed. Do not combine personal credits with supplier credits or payment refunds. Verified 0–1,000 entries, held longer or contradictory histories and kept older errors visible to reconciliation. In a disposable PostgreSQL 17 test, two sessions waited on the same prior balance. One saved. Both stale requests were refused after restart. A fresh review reached $6. A lost reply left one $0.15 debit after a second restart. Missing activity evidence blocked even a new request. The shared temporary cluster helper also passed four order notice races and a restart.
- [x] Check staff notes and the full order link. Exercise sign-out, role loss, a different viewer, hidden pages, stale responses, errors, retry, no results, navigation and narrow displays locally. The 63 focused checks passed. In-memory SDK requests and rendered React fixtures rejected mismatched recovery identities, stale profile changes, different notes and a plausible credit receipt without a matching history entry. Simulated widths, navigation, sign-out, changed viewer, late results and role checks passed. Native browser access remains unverified.
- [x] Run focused and full tests, type checks, changed-file lint and an offline build. Record differences between simulated, rendered and integrated behavior and keep unresolved release checks open. Passed 63 focused and 1,429 full Mocha tests. Both TypeScript checks and ESLint on 34 files passed. The offline Next.js build generated 116 pages.
- [ ] Keep browser rendering, database API and access policy integration, real recovery, delivery and independent storage open. No actual access or payment changes.

**Recovery.** Reopen the reviewed account and check its source history. Do not infer a zero balance after a failed read, repair gaps by adding entries or repeat an uncertain operation. Preserve the current role and all historical data. Next, check private tag and list operations.

### Local notices verified · Delivery unverified · P0.3 / P0.5 / P0.8 / G1 / G5 · Verify proof publication and order notices

**December 29 Eastern · Revision 2026-12-29.8.** [Checks and limits](docs/development-history.md#proof-publication-and-customer-notices). The pilot stays closed.

- [x] Reproduce a missing or misreported notice and an unverified proof. Trace the submit, proof, capture, customer page, staff report and sender paths. Preserve existing approvals, contact limits and dispatch controls. With an offline storage and mail substitute, a successful upload led to zero file reads and one notice despite damaged contents. A rejected address lookup and lost publication reply each reported failure after the proof was saved. A rejected notice left no record.
- [x] Verify private proof contents and type after storage. Test a lost upload reply, conflicting bytes, a changed mailing, concurrent publication, a lost database response and subsequent owner access. Never replace a different file or notify twice. The storage rehearsal caught a late quantity change before publication. It rejected a matching digest on non-PDF data. Two publishers produced one reference and one simulated proof notice. The same file check protects owner access and approval.
- [x] Preserve the original submission, proof and captured payment despite a failed address lookup, stale account, failed send or interrupted response. Check the exact order and owner, claim once and separate transport acceptance from delivery. Withhold uncertain retries and remove private provider details from logs. The first tests exposed a late deadline edit and an inconsistent decision time. Both now suppress sending. Failed address lookup, account change, an interrupted claim, a reserved refund and missing replies preserved the underlying records. The simulated transport attempted each eligible event once.
- [x] Verify evidence on interrupted, concurrent and repeated requests. Show unresolved notices in the private incident report without adding a sender, background worker or automatic retry. Test older data, malformed records, deadlines and recovery. Both checkout runs accepted one of two competing claims, with no repeat. The incident report passed 136 cases in each database layout, including 52 new checks in each. Rollback, restart and cleanup passed.
- [x] Rehearse both capture paths and incident reporting with disposable PostgreSQL. Verify rollback, restart and cleanup. Run focused and full tests, both type checks, changed-file lint and an offline build. Record limits and the next local check. Passed 156 focused, 28 repeated after final adjustments, and 1,410 full Mocha tests. Both TypeScript checks and ESLint on 14 files passed. The offline Next.js build generated 116 pages.
- [ ] Keep integrated application workers, independent recovery evidence, real delivery and bounce processing open. Real tests need separate approval.

**Recovery.** Preserve the existing order, charge, private file and notice record. Read them again before taking action. Never repeat a customer decision, charge, production request or uncertain send to repair a notice. Verify the actual delivery separately before a pilot. Next, check the staff directory, older account history and credit totals.

### Local safeguards verified · Integrated checks pending · P0.1–P0.3 / P0.5 / P0.8 / G1 / G4 · Recover the original checkout

**December 29 Eastern · Revision 2026-12-29.7.** [Checks and limits](docs/development-history.md#recover-the-original-checkout). Next, compare proof publication with notification outcomes. Keep the pilot closed.

- [x] Reproduce the lost association after a successful order insert. Keep draft and order reads passive. Verify that retrying the proof and releasing the hold need the same original link. The original lookup found the saved order after one simulated submission. The prior owner component offered both a proof retry and release without a link. Both server actions require that link. A separate unresolved capture still showed both payment and rejection and accepted the same reservation again.
- [x] Restore only the original association on explicit owner action. Verify the session, owner, order, draft, original review, quote, currency, amount, attempt, charge and deadline. Hold incompatible or expired evidence. Lose the confirmation and race two requests. Verify no repeat authorization, submission, publication, contact or payment. The actual owner handlers rejected conflicting records, a same-time edit, an expired draft and a changed server approval. A lost reply and two competing retries produced one link to the same saved order. A concurrent draft edit stayed open for review.
- [x] Exercise the order screen and API. Preserve proof access while independently blocking contradictory decisions. Require a fresh proof review before the first approval. Confirm original release recovery and preserve legitimate unused hold rejection after cutoff. Passed a simulated DOM check using the real owner page, file hash and two-sided viewer with a simulated PDF.js engine. Required both sides, blocked a failed render, a third page, stale files and a lost approval reply, then hid the proof on sign-out and account switch. The eligible unused hold could still be released after the cutoff.
- [x] Interrupt capture reservation before the approval timestamp and cross the cutoff. Require staff review without a new approval, release or charge. Reconcile an already captured payment only against the original timely decision, matching receipt and PDF. Keep the original date. Two simulated interruptions, one at the exact cutoff, blocked approval, capture, release and handoff. The disposable database also verified a lost capture reply, a stale PDF and a pending refund. With matching evidence, reconciliation preserved both original timestamps.
- [x] Verify staff alerts and recovery with a disposable local SQL exercise. Check rollback and cleanup. Separate simulations and local SQL evidence from actual provider, hosted and end-to-end browser evidence. Passed 84 incident examples with the charge field and 84 without it. Both checkout recovery paths passed with PostgreSQL 17.11 in standalone mode and simulated provider responses. Rollback, empty tables after restart and cleanup passed. No integrated service was exercised.
- [x] Run the related checkout paths, focused cases, changed-file lint, both TypeScript checks, full tests, offline build and available browser checks. Record outcomes and remaining holds. Passed 125 focused and 1,407 full Mocha tests. Both TypeScript checks and ESLint on 32 files passed. The offline Next.js build generated 116 pages. Page checks used a simulated DOM.
- [ ] Verify actual browser rendering, concurrent operations in an integrated stack and independent provider receipts separately.

**Recovery.** Retain the order, original hold and incident references. Never clear the decision, overwrite a different draft, renew an authorization, repeat a charge or send a replacement order to repair uncertainty. Next, verify publication and notification failures independently, then check staff account history.

### Local safeguards verified · Browser recheck pending · P0.0c / P0.1–P0.2 / G1 / G4–G5 · Check staff dashboard and service status

**December 29 Eastern · Revision 2026-12-29.6.** [Checks and limits](docs/development-history.md#staff-dashboard-and-service-checks). Next, verify interrupted checkout and proof delivery. Keep the pilot closed.

- [x] Reproduce incorrect status and totals. The offline request interceptor trapped an attempted Stripe balance lookup. A fictional key alone showed AccuZIP as healthy. A failed profile read appeared as zero. One test capture with $197 remaining appeared in net revenue even when only one of 1,001 rows came back. The unavailable home page retained five loading messages. Settings continued to claim a hosting provider and Stripe test mode.
- [x] Make the service check passive. Report only what the authenticated database read verified. Leave Stripe and AccuZIP unchecked. Remove unsupported environment, deployment and readiness claims. Verify no provider calls. The route reused the guard’s current staff profile read. It passed the simulated access checks without any additional database, payment or validation request.
- [x] Check exact profile and order counts without fetching private records or pricing history on the home page. Cover 0 and 1,001 records, missing counts, partial results, failed reads, and UTC month and year boundaries. The installed client sent only count requests for the overview. Zero, 1,001, missing, contradictory and failed counts stayed distinct at the UTC year boundary.
- [x] Check the existing recorded amounts, dates and profile links with fictional orders. Exclude test payments. Withhold unverified or incomplete totals and unsupported status claims. Keep accounting, supplier costs and new reports deferred. The net was $209.34 for three verified fictional captures. Attribution by UTC capture date, a fully refunded day, an interrupted capture, mismatched receipts, missing profiles and an incomplete query passed.
- [x] Verify both staff roles, denials, access changes, stale responses and private navigation. Verify visible loading, retry, empty and held states on the dashboard, settings and existing analytics screen. The two route and page fixtures passed inside the 82 focused checks. Account switch, sign-out, a timed staff recheck and restored-page navigation removed stale content in the simulated DOM. An actual signed-in browser remains open.
- [x] Run focused tests, changed-file lint, both type checks, regressions, offline build and available browser checks. Record the evidence and any remaining holds. Passed 82 focused and 1,403 full Mocha tests. Both TypeScript checks and ESLint on 20 files passed. The offline Next.js build generated 116 pages. Page checks used a simulated DOM.
- [ ] Recheck the signed-in pages and small screens in a real browser. Verify integrated records and settlement separately.

**Recovery.** Use the authorized order history to investigate uncertain figures. Keep provider connectivity, settlement and production checks separate. Do not initiate an external check to fill missing information. Next, test interrupted checkout links, the capture cutoff and proof publication separately from notification delivery. Then check the staff user directory and incomplete account history.

### Local safeguards verified · Browser recheck pending · P0.0c / P0.7–P0.8 / G1 / G4 · Reconcile staff orders with customer history

**December 29 Eastern · Revision 2026-12-29.5.** [Checks and limits](docs/development-history.md#staff-order-history-and-recovery). Next, verify the staff dashboard and passive service status. Keep the pilot closed.

- [x] Reproduce legacy staff claims with the normalized order shape. A recorded shipment rendered as Submitted. A missing profile crashed the table. A $217.50 payment appeared near $2 with an invalid date in the user record. A detail request returned unverified completion, proof references and raw audit fields.
- [x] Verify the order list, detail and recent account history against the same independent receipt rules as customer history. Bind the owner, dates, counts, proof, attempt and status. Hold ambiguous or inconsistent evidence. Verified current independent receipts and held inconsistent histories. No real supplier evidence was used.
- [x] Limit private fields and original audit values on staff reads. Test both staff roles, ordinary and signed-out users, invalid filters, a missing profile, partial results and query failures. Check totals, counts and dates in the correct units. Private reads returned only the fields used by the staff views. Verified both roles, denials, incomplete results, missing profiles, errors and 20 of 25 recent orders.
- [x] Verify the rendered staff screens with fictional results. Hide protected information during account changes, sign-out and navigation. Reject stale responses. Preserve refund and dispatch checks without moving money or changing a dispatch. Checked the actual components in a simulated DOM, including delayed replies, sign-out, role loss and page restoration. A browser check is separate.
- [x] Compare the read-only incident report with current production and campaign safeguards in a disposable rollback-only database. Verify the database is empty afterward. Preserve every existing reason and escalation. Verified 51 cases with a charge column and 51 without it. Reopened each database after rollback and verified it was empty. Removed the disposable cluster. The PowerShell parser passed.
- [x] Recheck all visible dispatch attempts, including an older interrupted handoff behind a safe staging failure. Treat incomplete history as unresolved. Verify the retry, staff, customer and incident views together. A late acceptance or changed claim stopped handoff. Nineteen safe failures allowed the twentieth simulated attempt. Longer histories and tied times required review.
- [x] P0.1–P0.3. Bind staff actions to the active page and viewer. Hold partial refunds after an interrupted response or changed balance. Test overlapping reservations, a lost reply, delayed identity checks, unlinked payment evidence and restored screens with local fakes only. No real account, money or permission change. Verified a $217.50 capture, $20.50 already refunded, a $197.00 balance and one simulated $12.34 request. Pending and interrupted results stayed on hold. Rechecked all three fictional checkout paths.
- [x] Check refund outcomes and fulfillment together. Distinguish failed and canceled requests from lost replies. Withhold dispatch actions on an open refund. Require complete refund history before handoff. A reservation during the charge lookup stopped handoff. Both final failure states, a pending request, an interrupted result, a mismatched reply and a confirmed refresh passed in simulated staff checks.
- [x] Run focused and regression tests, independent TypeScript checks, changed-file lint, a local offline build and available browser checks. Record evidence and limits before continuing. Passed 184 focused and 1,390 full tests, the checkout fixtures, both type checks, lint on 57 files and the offline build. Used a simulated DOM. Native browser unavailable.
- [ ] Verify actual browser navigation, integrated concurrent transitions and independent supplier evidence separately.

**Recovery.** Keep uncertain claims with staff. Check the original owner, order and audit evidence without resending a job, retrying a payment or inferring a mailing from an old status. Check staff dashboard queries for false totals and external calls before browser testing.

### Local safeguards verified · Browser recheck pending · P0.0c / P0.7–P0.8 / B5–B6 / G1 / G4 · Verify release and shipment history

**December 29 Eastern · Revision 2026-12-29.4.** [Checks and limits](docs/development-history.md#release-and-shipment-history). Next, reconcile the staff order, account and incident views. Keep historical campaigns on hold. Keep the pilot closed.

- [x] Reproduce the false shipment and production claims through staff controls, the update route, customer history and confirmation messages. Trace callers and alternate paths before editing. The original write returned 200 on an unverified shipment. Owner history reported Mailed. The rendered staff panel offered an update and the replay route returned the stored status.
- [x] Require evidence from an independent server source for the current owner, order, printer, attempt, job and approved revision. Hold legacy, test, proof-only, incomplete or inconsistent cases. Keep the release source closed outside isolated tests. Only the isolated test reader can supply a record. Legacy claims, wrong providers, test flags and mismatched evidence failed the focused checks.
- [x] Check separate proof approval, confirmed capture, written approval, portal decision and release. Confirm production, mailing and delivery separately. Keep callback records and original order history, with no automatic promotion, resend or status repair. Separate decision receipts, timestamps, proof, exact payment, mailing and delivery checks passed against isolated fixtures.
- [x] Test interrupted updates, competing staff, corrections, stale tracking and missing acknowledgments. Prevent repeat notices and changes without current evidence. Keep proof-only acceptance separate. Interrupted writes, two simultaneous staff actions, late correction A after B and loss of evidence during notification or delivery passed. No duplicate notice or supplier request.
- [x] Check owner list and detail, staff dispatch controls, the success page and payment and printer templates. Suppress unverified tracking and any promise of production from payment alone. 153 focused checks passed, including the rendered staff panel in JSDOM. The checkout simulations recovered the original ID and preserved proof, payment and print restrictions.
- [x] Bind the approved PDF and approver before reading shipment evidence on every customer view. Reject a previously failed job without explicit evidence that it stopped before handoff. Verify mismatched proof versions and valid archived access. The owner and file mismatches now hold across the detail, history and staff panel.
- [x] Page backward through older orders within the current account. Keep filters honest about the loaded range. Check equal and missing dates, duplicate pages, additions, search, retry and malformed results. Never suggest a replacement from a failed lookup. Recovered all 53 fictional orders exactly once across equal and null dates and a later insert. Checked the installed client’s request locally.
- [x] Bind order history, counters and detail responses to the current account. Check fresh authorization on reload. Clear results on sign-out, account change, hidden pages and navigation through saved history. Block a delayed reply or restored search from another account. Rendered delayed, aborted and mismatched responses on simulated account changes. Signed-in browser verification remains separate.
- [x] Separate unavailable dashboard counts from verified zero. Preserve recent orders and links. Remove invented staff activity and unverified export. Keep account-specific controls out of other sessions. Dashboard failure, zero, retry, account switch and history navigation passed in the simulated DOM.
- [x] Contain unsupported campaign actions and legacy event claims without modifying actual order, payment, printer or cancellation behavior. Show no history, approval, cancellation, send or payment confirmation without evidence. Unsupported actions and unverified events now stop before changes. Observed zero writes in the isolated fixtures.
- [x] Run focused tests, type checks, changed-file lint, full suite, offline build and available browser checks. Document remaining supplier, integration and release requirements. 158 focused and 1,373 full tests passed, plus three checkout scenarios, both type checks, lint and the offline build. The Supabase Edge warnings remain. The built-in browser is unavailable.
- [ ] Verify the signed-in screens in a browser, database concurrency and independent supplier receipts separately.

**Recovery.** Stop advancement and read the original records. Reconcile with the recorded printer attempt and separate decision receipts. Keep the job on hold when the evidence is uncertain. Verify a previous notice before considering any retry. Never send files, change tracking or move money just to correct the display.

### Local safeguards verified · Browser recheck pending · P0.0c / G1 / G2 / G4 · Keep the selected sender current through proof and payment

**December 29 Eastern · Revision 2026-12-29.3.** [Checks and limits](docs/development-history.md#current-senders-through-checkout). Next, compare customer and staff status with release and dispatch evidence. Keep the pilot closed.

- [x] Check contact routes and draft, preview, approval, payment, submission and status consumers. Reproduce a stale sender or an interrupted save with synthetic data before changing behavior. The original late change and a restored deleted sender both passed incorrectly before the fixes.
- [x] Check the caller and current owner on sender requests. Recover an interrupted create by the original identifier without overwriting another sender or creating a second copy. Keep the separate team manager intact. Fictional owner isolation and lost-response recovery passed. Set defaults outside order creation.
- [x] Hold a missing or changed selection on resume and return to the window. Check same-ID edits, changed defaults, deletion, a failed request and late replies. Preserve artwork and require an explicit correction and a new estimate. A confirmed deletion still required an explicit choice after the record returned. Default-only changes remained usable.
- [x] Check order-linked design samples and checkout previews against the saved selection. Block a stale review or changed PDF. Recheck late changes before acknowledging approval. Preserve the original official proof and the 30-minute limit. Checked PDF coordinates, repeated preview IDs, nested-only drafts, changed sender, recheck races and modified approval files.
- [x] Keep payment and submission tied to the verified account. Simulate late changes before approval, capture and printer handoff. Require confirmed payment before any simulated release. No external calls. All 17 simulated payment-screen scenarios passed. One failed or changed sender check during authorization requires read-only recovery, even after the sender list returns.
- [x] Show a sender hold to the owner and staff. Block advancement, preserve the original proof and retain an eligible voluntary cancellation. Verify the unchanged control. Local pending-order and printer checks held the changed return address.
- [x] Run focused and regression tests, changed-file lint, application and test type checks, offline build and available UI checks. Record unverified surfaces in the history and roadmap. 123 focused and 1,360 overall passed, plus three checkout exercises. Both type checks, lint and offline build passed. Existing Supabase Edge warnings remain.
- [ ] Recheck the rendered order wizard and sender controls in the browser. Repeat the full Auth and storage flow on an authorized disposable stack.

**Recovery.** Preserve the original order and payment references. Stop an uncertain action and verify the existing record before any retry. Return to the selected sender, check the address, save the draft and review a fresh proof and price. Never replace a sender, submit, capture or release automatically.

### Local checks passed · Browser recheck pending · P0.0b / G3 / G4 · Preserve the selected product through editing and review

**December 29 Eastern · Revision 2026-12-29.2.** [Checks and limits](docs/development-history.md#current-design-and-price-checks). Retain a closed catalog and fictional tests. Verify the current sender next.

- [x] Trace the current homepage, template gallery, editor, save, preview, estimate, draft and proof routes. Reproduce the format change and a failed estimate followed by Review.
- [x] Distinguish old designs with no format from damaged or conflicting selections. Keep the original size, orientation and both sides through recovery, template changes and undo. Check delayed saves and account changes. Verified document history, delayed replies, copy conflicts and sign-out with React and simulated storage.
- [x] Reject invalid or conflicting formats before saving or rendering. Verify legacy artwork, preview dimensions, explicit choices, draft access, fresh approval and the separate printer checks. Verified six two-page PDFs, scoped saves, draft revisions, conflicts and simulated proof decisions.
- [x] Keep unverified artwork and new print products unavailable. Explain which designs can be opened, and make gallery details usable by keyboard. The component checks verified 14 examples, category counts and keyboard controls. Rendered phone checks remain open.
- [x] Bind one estimate to the current customer, quantity, design and options. Test pending, failed, stale, mismatched and successful replies on both tabs and through step navigation. Require a fresh server quote for approval. Reproduced the 409 bypass and an incomplete legacy resume. Both stayed blocked on retest.
- [x] Verify the larger postcard margins and address guides without applying the pilot-only text rules to other formats. Checked both sides and a one-pixel overlap. The pilot text measurements remain specific to the landscape 4 x 6.
- [x] Run focused and full checks, application and test types, changed-file lint, offline build and available browser checks. Record any unverified surface and the next local task. 166 focused and 1,351 total cases passed. The offline build generated 115 pages. The gallery exercise compiled. See the history for three sender lint warnings, Supabase Edge warnings and the browser limit.
- [ ] Verify the gallery, header, recovery and price controls on phone and desktop in the built-in browser when connected.

**Recovery.** Keep current draft content intact on missing data. Return to the affected step, confirm the selection, retrieve a new price and review the proof again. Never reuse a prior approval or authorize payment from an estimate.

### Local safeguards verified · Browser recheck pending · P0.0c / P0.0a / G1 / G2 · Protect saved recipients and exclusions during list changes

**December 28–29 Eastern · Revision 2026-12-29.1.** [Checks and limits](docs/development-history.md#saved-recipients-and-list-recovery). Keep orders, original contacts, exclusions and prior history intact. Use disposable local accounts and fictional rows. No database permission changes, hosted access, messages, payments, printer requests, trials or customer access.

- [x] Reproduce a false duplicate count, a metadata-only restore and bulk success with zero rows changed. Check the baseline version table, parent cascades and direct callers. A seeded historical row was invisible to both the owner and anonymous client in the isolated baseline.
- [x] Protect list deletion, record deletion, duplicate removal, restoration and batch edits through the manager, alternate helpers and direct requests. Keep isolated single-record edits, opt-outs and order uploads available. Never treat missing data as a usable backup.
- [x] Limit version reads to safe, verified information. Test an inactive list, no access, no readable versions, incomplete or conflicting evidence and protected history. Use existing policies only.
- [x] Exercise invalid credentials, stale confirmations, revision conflicts, protected rows, repeated requests, writes that would affect zero rows, new sign-ins and data retained in the isolated database.
- [x] Run 140 focused checks. Independently review alternate callers. Reproduce duplicate requests on blur and a stale edit on a withdrawn parent. Verify both legacy card components separately.
- [x] Recheck the parent before edits. Hold ambiguous changes until a fresh read, keep ordering unavailable during a save and explain whole-list use across pages. Verify stored records after withdrawal.
- [x] Cover the alternate background job path. Stop fabricated duplicate, update, export and email validation results. Check direct requests, queued work and earlier reports. Preserve order uploads and validation. Verified the initial cancellation race with a disposable database and protected partial records. A separate test reproduced a misleading cancellation option. The fix passed 38 focused checks, including the two partial rows. Both partial rows were also blocked on the fresh queue read in disposable PostgreSQL. Separate upload and checkout verification and cleanup passed.
- [x] Check the actual list manager at phone and desktop sizes. Retest account changes with an open dialog, delayed replies, Back and Forward. A rename and an exclusion each made one request. The sign-out removed the pending history in both tabs.
- [x] Correct the clipped table labels. Check five list widths and test all seven dialogs with simulated replies.
- [ ] **Deferred browser checks.** Repeat the final records table, keyboard and dialog checks when the built-in browser reconnects. The session restarted after two dialogs. Keep this browser result separate from the passing component checks.
- [x] Confirm application and test types, lint and the complete local suite. All 1,333 tests passed.
- [x] Verify the initial offline build. All 115 pages were generated.

**P0.0a / B7 · Alternate list creation path.** An older list builder could claim a count without receiving a single record and start an unverified save. Keep purchase, provider and standalone import paths closed. Reuse the same list checks.

- [x] Inspect the active page, five direct routes, legacy hook, service and provider client. Reproduce the invented count for an empty search, the valid-input estimate and the failed lookup presented as zero using a simulated failure.
- [x] Preserve local criteria checks without suggesting that a count, cost, saved list, usage or verification exists. Refuse supplier and storage operations before reading a customer, credential or recipient. Six focused tests passed. Validation of an empty search failed and valid criteria passed without an estimate. Direct calls and retries made zero requests.
- [x] Verify old callers, invalid inputs and retries. Recheck customer-supplied lists, ordinary order uploads, manual entry and the paused purchasing endpoints. All 119 order and list checks passed. The table correction passed seven focused checks.
- [x] Complete regression and build checks. Document evidence, holds and the next eligible task.

**Recovery.** Keep unsafe changes blocked. Before repeating a past edit, recheck the saved list and every affected recipient. Keep historical exceptions for staff review. A failed or incomplete recovery never authorizes another mailing.

### Completed · G1 / G2 / P0.0c · Keep mailing lists private across accounts and selections

**December 28 Eastern · Revision 2026-12-28.17 · Verified locally.** [Evidence and limits](docs/development-history.md#private-list-manager-sessions). Restrict the current manager to a verified login. Preserve separate account permissions, ordinary order uploads, exclusions, payment and printer controls. Use fictional local users only. Keep both list migrations rolled back and the pilot closed.

- [x] Reproduce stale lists and tags on a new login. Confirm that the previous query requested every list and included an extra row.
- [x] Isolate names, tags, records, open dialogs and pending requests. Check sign-out, sign-in as another user, history restoration, an interrupted login, a delayed reply and a same-account reload.
- [x] Bind first reads and refreshes to the visible list or the explicit all-records view. Show a hold for missing access, mixed results or failed reads. Test a fast selection change.
- [x] Verify the directory, nested tags, page counts, active lists, two separate sessions, stale edits and current exclusions in the disposable Auth and Postgres rehearsal. Reuse only baseline policies. Test interruptions separately with simulated replies. Keep the pending access corrections unapplied.
- [x] Verify the actual components in the built-in browser. Pass 136 focused tests including protected orders, application and test type checks, lint with no errors, and all 1,316 regression tests.
- [x] Complete the offline build.
- [x] Document the outcome and limits. Keep false duplicate removal, incomplete restoration and unsupported record edits under separate review.

**Recovery.** On a session change, discard the private view. Reload and verify the current login before fetching anything again. Never roll back or regenerate an order to repair its source list. Retain existing exclusions.


### Completed · P0.0c / P0.0a / G1 / G2 · Prevent false standalone list saves

**December 28 Eastern · Revision 2026-12-28.16 · Verified locally.** [Evidence and limits](docs/development-history.md#standalone-csv-and-list-controls). Preserve real order uploads, saved lists and supported edits. Use only fictional rows and local checks. Keep both list permission changes rolled back. Do not activate validation, charge for data or open customer access.

- [x] Compare the direct CSV route, inactive list dialogs and earlier list sourcing functions with the paused paths. Reproduce a partial import and false success with fictional rows.
- [x] Apply the existing standalone restriction before accepting CSV rows or changing counts. Check signed-out and signed-in requests, malformed uploads and interrupted writes.
- [x] Stop legacy import and sourcing functions from creating lists, predicting counts or reporting a successful empty result. Verify zero supplier requests and zero storage changes.
- [x] Remove misleading list actions, including the unsaved list tag controls. Keep saved tags visible and existing record tag selection separate. Check phone-width list identification and withhold unverified formatting, fill, replace and parse actions. Exercise each paused dialog with unique fictional values, preserve access to existing lists and keep order upload independent.
- [x] Verify the actual controls at desktop and phone widths, focused and full tests, type checks, changed-file lint and the local offline build. Record the remaining work.

**Evidence before the repair.** A simulated failure after 100 rows still returned success for the import. The attempted rows were marked valid without verification. A failed count triggered a request to set the list size to zero. The dormant Edit List dialog populated five fictitious contacts and reported success without a write. A separate legacy path accepted an estimated count with no data source and created an empty list in a test double.

**Next privacy check.** Two fictional sign-ins shared cached names and tags. A selected list also loaded a second list’s rows. Isolate each session and list selection. The separate duplicate-removal rehearsal found an unconfirmed removal and a backup without recipient rows. Keep bulk changes under review.

**Recovery.** Preserve existing lists. Ask staff to verify saved rows before retrying a historical import. Keep standalone imports closed pending permissions, retention, full save and retry evidence. Check real record editing separately.

### Completed · P0.8 / G2 · Show held mailings to the order owner and staff

**December 28 Eastern · Revision 2026-12-28.15 · Verified locally.** [Evidence and limits](docs/development-history.md#held-mailing-recovery-for-owners-and-staff). Used fictional orders only. Preserve the pilot closure, four-hour cutoff, original payment, private proof and all printer holds. No external calls, messages, database changes or real data.

- [x] Reproduce the mismatch between a blocked mailing and available customer or staff actions. Check unaffected orders as controls.
- [x] Use existing owner and staff access checks. Recheck submitted recipient evidence and recognize failed printer holds. Keep identities, payment references and supplier details out of the status.
- [x] Explain review and recovery on the order page. Hide inappropriate payment, proof retries and tracking. Keep the original private PDF and verified release of an unused authorization available.
- [x] Show authorized staff the reason and recovery steps. Check non-staff denial, stale evidence, lookup failures and conflicting records. Never retry or publish a message from a status check.
- [x] Verify focused routes and rendering, desktop and narrow views, application types, changed-file lint, the full regression suite and offline build. Record limits and the next priority.

**Local evidence.** With an exclusion in effect the old UI still offered payment or showed processing. The staff view selected one of two tied attempts. A partial approval could release a simulated hold. These cases now require review. Checked all nine customer and staff examples at 1,280 and 360 pixels. The interrupted lookup and refresh retained all holds. The isolated database confirmed no decision on partial approval and one simulated capture on the unchanged recovery path. Next, check standalone imports and dialogs.

**Recovery.** If status is uncertain, leave the original order and payment in place for staff. Verify the payment and printer receipt separately. No replacement, recharge or resend. Supplier evidence, live notifications and the deferred Kim rehearsal stay open.

### Completed · P0.1 / P0.3 / P0.5 / P0.7 / G2 · Catch last-minute mailing changes

**December 28 Eastern · Revision 2026-12-28.14 · Verified locally.** [Results and limits](docs/development-history.md#late-recipient-changes-before-payment-and-handoff). Checked the existing order handlers with a fictional 4 x 6, isolated payment and printer substitutes and the approved proof. Keep the Yellow Letter primary case on hold for supplier review. Preserve the closed pilot, production blocks and existing customer terms.

- [x] Trace the current customer, staff and retry paths. Reproduce an opt-out or changed recipient during payment confirmation or proof rendering. Confirm unchanged controls.
- [x] Recheck current eligibility after reading the checkout PDF and before recording a sample approval, creating or confirming a hold or inserting a new order. Preserve the 30-minute limit.
- [x] On proof retries, stop before rendering or publishing stale work. Keep existing files private and preserve cancellation.
- [x] Reject an excluded recipient, same-count replacement, changed unit, lost access, stale approval or changed payment identity before the affected operation. Preserve the original proof and authorization. Do not automatically refund, replace, retry or submit it.
- [x] Recheck the approved revision and current exclusions immediately before printer handoff. Simulate failures after approval and after capture. Verify holds across retries and one unchanged control.
- [x] Bring the older database recovery exercise up to date with the proof receipt and charge guard. Use isolated local PostgreSQL only. Verify interrupted authorization, insertion, linking, capture and rollback.
- [x] Check recovery after a lost capture reply. Keep the four-hour cutoff and supplier gate intact. Run focused, regression, type, lint and build checks. Document limitations and the next step.

**Before the fix.** With an opt-out inserted during the last checkout file read, one fictional hold was confirmed. An excluded record still allowed an official proof retry. Changes during proof rebuilding and the last payment read permitted simulated capture. The paid printer check missed a change at the end of the render and saw it on the next check. No real charge or supplier operation occurred.

**Result.** Late changes now hold the affected operation. The unchanged simulation recovered one capture and one handoff. The separate PostgreSQL exercise confirmed rollback and removal. Next, show the order owner and staff why the mailing needs review.

**Recovery.** Preserve evidence and reconcile the original payment and supplier status first. Require a new quote, proof and customer decision for any changed recipients. Route an uncertain or already submitted job to staff. Never auto-resend.

### Completed · P0.0c / P0.5 · Preserve the customer's mailing fields

**December 28 Eastern · Revision 2026-12-28.13 · Verified locally.** [Results and limits](docs/development-history.md#mailing-field-and-upload-recovery). Use the actual order upload, storage mapping, validation reload, recipient recheck and print-file code with fictional records. Keep unsupported printer conversions on hold. Preserve standalone import restrictions. No real mail, charges, hosted changes or trial.

- [x] Reproduce bad encoding, ambiguous headings, unlabeled Excel values and unselected fields returning on reload.
- [x] Check automatic column suggestions in every picker. Unrecognized or ambiguous text must stay available for explicit selection.
- [x] Reject ambiguous input in the preview and direct order upload. Verify leading zeros, punctuation, Unicode, quoted names, units and company selections.
- [x] Preserve unmapped source values separately. Keep them out of validation and fulfillment, including after restart. Stop on inconsistent saved mappings or duplicate positions. Check owner and exclusion safeguards.
- [x] Independently read the actual printer files. Verify exact headings, allowed fields, counts, sequence, consented content and checksums. Hold spreadsheet hazards, invalid encoding and lossy conversions.
- [x] Verify isolated local sign-in, three saved records, owner reload and cross-account denial with the application route and a disposable PostgreSQL database.
- [x] Exercise the real mapping step with two isolated logins. Reproduce lost choices on a rejected save. Preserve them on retry. Verify all three pickers, a formatted worksheet, sign-out, owner reload, customer isolation and the narrow layout.
- [x] Interrupt confirmation after publication. Retry the same upload without duplicating a list. Hold incomplete or changed attempts and reject a different account. Verify concurrent requests on disposable storage. Keep the open editor tied to its original login.
- [x] Verify 136 targeted tests, 1,306 suite tests, lint, application types and the 13 test files. Record local evidence and supplier limits.
- [x] Build offline and repeat the interrupted browser workflow on the final changes. Eight checks passed and the disposable database was removed.

**Follow-up.** Hold release and check the [late exclusion gap](docs/development-history.md#mailing-field-and-upload-recovery). An opt-out during the last PDF or payment check could let a fictional order proceed.

**Recovery.** Stop before validation or printing if mapping, identity, encoding or row order is uncertain. Preserve the original and require a corrected upload and fresh review. Do not change existing customer lists or supplier settings.

### Completed · P0.5 · Staff review of restored proof approvals

**December 28 Eastern · Revision 2026-12-28.12 · Verified locally.** [Results and limits](docs/development-history.md#staff-reconciliation-of-restored-proofs). Use the independent checkpoint and original combined proofs from the rollback exercise. Recognize a previously confirmed decision exactly once. Keep approval, payment and printer release disabled.

- [x] Require fresh fictional supplier evidence tied to the exact held job, revision, key, proof, original decision and checkpoint.
- [x] Require two distinct authorized fictional staff. Block incomplete, stale, conflicting or reused evidence and approvals.
- [x] Preserve the hold through interruptions. Resolve to the original decision without sending or consuming another approval.
- [x] Reopen in a fresh process, check competing reviewers and repeat restores, and verify a private, read-only recovery record.
- [x] Isolate the designer preview timeout and rerun with the same limit and all interaction checks.
- [x] Verify both fictional products, existing safeguards, focused and regression checks. Record limitations and select the next eligible local priority.

**Recovery.** Preserve both stores and require staff review. Never recreate missing supplier evidence or infer a successful decision from a local checkpoint.

**Follow-up.** Verify order uploads and exact printer mailing files under P0.0c and P0.5.

### Completed · P0.5 · Pre-approval backup rollback

**December 28 UTC · Revision 2026-12-28.11 · Verified locally.** [Results and limitations](docs/development-history.md#proof-approval-rollback-detection). Use only disposable fictional proof records. Preserve normal restart recovery. Keep the pilot, supplier connections, real decisions, spending and AccuZIP testing disabled.

- [x] Keep a job-specific checkpoint outside the application backup. Verify the current history before opening or consuming a decision.
- [x] Capture an intact pre-approval backup, consume one decision and restore all application events and seals. Verify that only the independent record still knows about the decision.
- [x] Block stale open sessions and repeated fresh processes before they can mint another approval. Require staff review without resetting the checkpoint.
- [x] Hold missing, stale, mismatched and damaged evidence. Pass 73 focused tests, preserve ordinary restart behavior and verify cleanup.
- [x] Pass all 1,289 tests, changed-file lint and application and test type checks. Document limits and next action.

**Recovery.** Hold both approval and release on inconsistent evidence. Preserve both stores for staff reconciliation. Do not automatically rebuild a checkpoint from restored files.

**Follow-up.** The staff recovery exercise verifies recognition of the original decision.

### Completed · P0.5 · Restart between combined proof comparison and approval

**December 28 UTC · Revision 2026-12-28.10 · Five local restarts verified.** [Results and limitations](docs/development-history.md#combined-proof-restart-recovery). Use new application processes and the same fictional Yellow Letter and 4 x 6 postcard inputs. Keep the pilot, external services, financial actions, real decisions and AccuZIP testing month disabled.

- [x] Persist the current revision, key history, scope and decision state in disposable local storage. Never restore a comparison ticket.
- [x] Verify a restart after comparison and after supersession before replacement bytes arrive. Hold stale revisions and reused keys even with identical PDFs.
- [x] Recheck every page before a fresh one-time simulated decision. Restart again and block repeated consumption or re-registration.
- [x] Hold rejected, missing, inconsistent or damaged evidence. Verify isolation, release restrictions and disposal.
- [x] Pass all 72 focused and 1,288 full-suite tests, lint and application and test type checks. Record evidence and remaining limitations.

**Recovery.** Require the original job history and a fresh lookup and comparison. Keep missing or ambiguous history on hold for staff. Do not reset the decision record.

**Follow-up.** The pre-approval rollback exercise checks independent evidence outside the restored files.

### Completed · P0.5 · Combined printer proof comparison

**December 28 UTC · Revision 2026-12-28.9 · Verified locally.** [Results and limits](docs/development-history.md#combined-printer-proof-comparison). Use the verified fictional lists and the original approved pieces. A single sample cannot validate combined output. Keep the pilot, production approvals, payments, trial and printer connections disabled.

- [x] Build separate combined letter and postcard PDFs and ordered manifests. Verify each recipient, side, page and mailing row independently.
- [x] Block missing, duplicate, switched, obscured and misordered pages even when counts or visible names match.
- [x] Supersede the old review immediately. Require a new key and full comparison before a single simulated approval for the corrected revision.
- [x] Verify rendered pages, stale and concurrent decisions, source changes and unchanged release restrictions.
- [x] Pass 71 focused tests and the separate visual comparison. Verify 31 faulty deliveries held and both final addresses failed when covered.
- [x] Pass changed-file lint, full application types, a separate test type check and all 1,287 tests on rerun. Record the initial designer timeout, recovery and limitations.

**Recovery.** Hold the whole set. Discard incomplete results. Rebuild from the original approved selection and compare every page of a fresh revision.

**Follow-up.** The active restart rehearsal verifies stale and consumed decision protection across processes.

### Completed · P0.5 · Personalized recipient verification

**December 28 UTC · Revision 2026-12-28.8 · Verified locally with fictional lists.** [Evidence](docs/development-history.md#personalized-recipient-verification). Use the approved fictional selection and frozen artwork. The existing preview checks one recipient. Never use it to certify a batch. No provider calls, payments, real lists, pilot, deployment or AccuZIP testing month.

- [x] Check the source, validated and frozen selections for missing, repeated, excluded and switched recipients before checkout and production rechecks.
- [x] Pin the customer, order, list, artwork and recipient references. Verify one complete output per approved reference, independent of evidence arrival order.
- [x] Compare both sides and the mailing address against independently merged expectations. Hold incomplete pages, changed fields and stale or ambiguous evidence.
- [x] Exercise Yellow Letters and 4 x 6 postcards with fictional lists. Verify privacy and unchanged production holds.
- [x] Verify all six pieces across 15 pages. Confirm 116 faulty cases held. Pass 63 focused tests after the street correction.
- [x] Pass all 1,286 tests in the full suite.
- [x] Pass lint on 11 changed source and test files, full type checking and the local build. Record results and limitations.

**Recovery.** Hold the entire mailing. Correct the list or artwork, obtain fresh approval and rebuild every piece. Keep supplier output and release unverified.

**Follow-up.** The combined printer proof exercise continues this verification.

### Completed · P0.5 · Server-side checkout review

**December 28 UTC · Revision 2026-12-28.7 · Verified locally.** [Results and limits](docs/development-history.md#server-checkout-approval). Prepared the server-only checkout review table and tested the migration only in disposable PostgreSQL. The regular local and hosted schemas remain unchanged. The pilot is closed. No real orders, trial, printer requests, deployment or financial actions.

- [x] Bind one active sample to its authenticated owner, saved draft revision and content, PDF bytes and page count, trusted price and fixed expiration.
- [x] Require a server receipt for that exact sample before a payment attempt, authorization or new order. Preserve existing-order recovery and separate official proof controls.
- [x] Keep the draft revision stable when moving to payment. Verify delayed responses and blank or stale receipts cannot enable Continue.
- [x] Test denial, replacement, retry and successful local flows with fictional orders. Verify owner isolation and table permissions in disposable PostgreSQL.
- [x] Exercise the owner and guest approval handlers with the migrated disposable database, private local PDFs and fictional account sessions.
- [x] Pass 39 focused checks, full application types, the local build and ordinary login at desktop and mobile widths. Verify reapproval after saving and after an interrupted or expired response. Confirm disposal.
- [x] Pass all 1,275 tests in a separate full run after a designer preview timeout. Lint passed with one existing warning. Record limits and recovery.

**Recovery.** Missing records, stale reviews and database failures must block checkout. Keep the pilot closed and reopen the saved draft for review. Discard only the disposable database.

**Follow-up.** [Personalized piece checks](docs/development-history.md#personalized-recipient-verification) cover the fictional mailing test.

### Completed · P0.5 · Expired and interrupted checkout previews

**December 28 UTC · Revision 2026-12-28.6 · Verified locally.** [Test results and limits](docs/development-history.md#checkout-preview-retry-and-review). Used the built YLS app, fictional customers, a private local bucket and simulated failures. No submission, payment, provider activity, deployment, pilot opening or trial.

- [x] Check the 30-minute cutoff and interrupted reads with the actual owner-checked handler and simulated time.
- [x] Reproduced early approval, retained expired approvals and stale retries. A full reload picked up the changed draft. A dropped connection repeated the generation POST.
- [x] Applied Rob's local correction. Check every rendered page and reload the owner's saved revision on Retry preview. Confirm the revision before enabling review and on the last confirmation.
- [x] Passed 29 focused checks including a three-page viewer, invalid responses, stale checks, a failed save and an account switch during retry. Full types passed. Lint reported one existing warning.
- [x] Reproduced a truncated response and an expired link. The replacement used a new ID and the changed saved draft. Reopening cleared the previous approval.
- [x] Found a transparent browser retry of an interrupted download. It could display a stale first page. Added a revision check before rendering. All 29 focused checks passed again.
- [x] Reproduced an enabled Continue during a manual save. Blocked it and verified that a failed save clears the old PDF without another read.
- [x] The final build rejected an interrupted read of a superseded PDF before display. The replacement used the newer version.
- [x] Tested the ordinary YLS login switch. Bravo could not open or retry Alpha's draft. Bravo's own retry showed revision 2 on a 390-pixel screen. Stopped before payment.
- [x] A missing draft stayed blocked. Restoration, timed expiry, both fresh confirmations and a conflicting manual save passed at 1280 pixels. Repeated isolation and recovery at 390 pixels.
- [x] The full suite passed 1,274 tests before the final display check. Verified disposal of two local accounts per run and six then eight PDFs.
- [x] Passed the final build, 29 focused tests, full type check and changed-file lint with one existing warning. Verified sign-out and removal of both accounts and nine PDFs in the final run.
- [x] Passed all 1,274 regression tests after the save-conflict correction. Checked the linked evidence and verified that the test listener stopped.

**Recovery.** Compare unsaved changes before reopening a conflicting draft. Keep approval blocked on any failed check. Use the fixture's stop command to verify disposal.

**Follow-up.** [Server checkout approval](docs/development-history.md#server-checkout-approval) covers this local check.

### Completed · P0.5 · Open preview privacy

**December 28 UTC · Revision 2026-12-28.5 · Verified locally.** [Original failure, correction and repeat tests](docs/development-history.md#open-preview-session-privacy). Used the private local bucket and two disposable customers per run. Pilot, real checkout, trial and provider activity stayed closed.

- [x] Both owners saw their distinct labels on the designer canvas, checkout summary and checkout PDF.
- [x] Browser Back and Forward did not restore the previous customer's previews while signed out or after either account switch.
- [x] Fresh PDF requests failed with 401 after sign-out and 404 under the other login in both directions.
- [x] Clear the entire editor and checkout provider on session change. Cancel pending preview and save work. Isolate browser recovery by verified owner.
- [x] Render checkout PDFs within YLS and preserve downloads, ownership, expiry and cleanup.
- [x] Check delayed responses, session restoration, token refresh, failed authorization and missed sign-out during a delayed check.
- [x] Passed 20 focused tests, changed-file lint, full type checking, the local build and 1,273 regression tests. Repeated the focused checks, lint for the affected file, types and build after the contrast-only change.
- [x] Repeat open-tab, Back, Forward and fresh-request tests in both directions. Verify removal of the new test data.
- [x] Rechecked the heading, both viewers, logout, opposite logins and browser navigation at 1280 and 390 pixels on the updated build.
- [x] Signed out, verified removal of both users, profiles and four PDFs per run, and stopped each local listener.

**Recovery.** Keep the pilot closed. Preserve individual owner checks, the 30-minute limit, private storage and the cleanup schedule.

**Next.** Test checkout preview retries after expiry and interrupted generation. Require the current owner's latest draft and a fresh review. Keep payment and submission disabled.

### Completed · P0.5 · Temporary preview link privacy

**December 28 UTC · Revision 2026-12-28.3 · Local fix verified.** [Failure, correction and evidence](docs/development-history.md#temporary-preview-privacy). No real data, supplier access, validation purchase, trial, order, payment, pilot opening or deployment.

- [x] Reproduced all eight unauthorized reads twice before the correction. Checkout eligibility was fictional. The ordinary checkout stayed closed.
- [x] Replaced both transferable links with signed-in reads scoped to the owner's preview. Designer downloads also use the protected link.
- [x] Rejected missing, expired, malformed and mismatched files. Tested 29:59.999, 30:00, later reads and a delayed download across the cutoff.
- [x] Repeated with two fresh customers. Four correct owner PDFs, four denials for the opposite account and four denials after sign-out. Temporary files and accounts were removed.
- [x] Passed 16 focused checks including cleanup and a separate full TypeScript check.
- [x] Linted every changed source and test file. No warnings or errors remained.
- [x] Built YLS locally. Verified 16 responses on port 3010 using real local sign-in cookies and the same four files.
- [x] All 1,271 tests passed. Local HTTP cookie tests and simulated rendering covered new requests. Previously opened tabs and saved copies remain separate.

**Recovery.** Keep the pilot closed. If a new check fails, withhold previews without reverting to transferable storage links. Preserve the private bucket, retention job and existing PDFs.

**Next.** Test open preview tabs during sign-out and account switching, including Back and Forward. Keep real checkout disabled.

### Completed · P0.5 · Customer proof isolation

**December 28 UTC · Revision 2026-12-28.1 · Local correction verified.** [Evidence and reproduction](docs/development-history.md#customer-proof-isolation). No printer, billing, trial, customer pilot or deployment.

- [x] Checked regular login, order history and both sides of each review proof. Owners received the correct bytes for all four PDFs.
- [x] Verified order detail and private storage path denial in both directions and after sign-out.
- [x] All eight copied-link checks passed after the local fix. Each owner received both original PDFs. Other accounts received 404 and guests received 401.
- [x] Both open viewers and their download links disappeared at sign-out. Switching accounts in both directions, Back and Forward did not restore the old proofs.
- [x] Verified cleanup of disposable accounts, orders and PDFs. The local test script passed lint.
- [x] Verified owner, order, exact file and revision in the route tests. Legacy order access and proof decision checks passed.
- [x] Passed 32 focused checks, changed-file lint, full types and the final application build.
- [x] All 1,270 tests passed separately from the build. One designer test timed out under load and passed alone and in the full rerun with the same timeout.
- [x] Repeated the regular login, page and file checks with new accounts. Both viewers worked at 390 pixels. Verified test cleanup.

**Recovery.** Keep the hosted bucket private. Hold any permission or deployment changes. Clean up only records created by this test.

**Next.** Check temporary designer and checkout preview access separately with fictional accounts before any customer use.

### Completed · P0.5 · Hosted proof privacy

**December 27 UTC · Revision 2026-12-27.8 · Verified.** [Hosted evidence and limits](docs/development-history.md#hosted-proof-privacy) · [Retention and recovery](docs/proof-storage-retention.md). Keep the pilot closed. No spending, trial, live fulfillment or deployment.

- [x] Verified the YLS Free project and saved aggregate fingerprints covering all 12 PDFs, both approved order references and other bucket settings. No linked dispatches.
- [x] Made only the proof bucket private. All three comparisons passed.
- [x] Two fictional files passed anonymous denial, signed download and expiry checks. Removed only those files and verified all three comparisons again.
- [x] Two more fictional files verified the temporary marker, overwrite denial and exact cleanup receipt. All originals still matched.
- [x] Tested 30 days plus an additional seven-day review, final locks, changed versions, drafts, 19 reference tables and interrupted cleanup. Only marked new files qualify.
- [x] Installed the approved daily Windows task. Verified a fresh scan, zero candidates and zero removals. 11 focused and 1,266 total tests, disposable SQL, lint, full types and the local build passed.
- [x] Recorded residual risks and the held Redstone status. No proof available as of 23:36 UTC.

**Recovery.** If an access check fails, keep the bucket private. Stop before any change to originals. Repair access with owner-scoped signed links. Never reopen public downloads as a fallback.

**Next.** Verify proof access through the YLS order page with two fictional accounts before deployment. Production rollout of the preview markers and the historical exposure assessment remain open. Await the original Redstone test proof without resubmitting or releasing the order.

### Waiting · P0.7 / B5 · Redstone fictional order

**December 27 UTC · Revision 2026-12-27.7 · One test accepted, awaiting a test proof.** See [connected evidence and limits](docs/development-history.md#first-connected-redstone-test). Keep the pilot closed.

- [x] Matched the local key and order URL. Rob authorized the [explicit Boolean test rule](dev-docs/redstone-requirements.md#first-connected-fictional-order) for this request. The account-level flag remains unobserved.
- [x] Verified the Free plan, temporary private bucket, restricted file types, blocked anonymous access and exact signed downloads. Removed both objects and verified bucket removal.
- [x] Sent `YLS-TEST-20261227-C1E74FDF74CB` once with the Boolean `api_test: true`. The HTTP 201 receipt matched the reference and confirmed a sandbox job.
- [x] The development portal showed Pending, blocked production, two pieces, one data file, one art file and zero proofs. No release or decision.
- [ ] Obtain a test-only proof for this exact held order. Verify the notification, revision, correction, updated proof and test decision when safe.

**Recovery.** Reconcile the original reference. Never retry or use the production release control to generate a proof. No live release, payments, spending, customer data, pilot access, trial, deployment or email.

**Next.** Confirm how Redstone supplies the first test proof while the hold remains in place. Keep production dispatch disabled.

### Completed · P0.0b / B2 / G1 · Isolated batch workers and checkpoint recovery

**December 27 UTC · Revision 2026-12-27.5 · Verified on one computer.** Rob has one computer. He approved two isolated workers and a separately restarted checkpoint container. Keep physical verification open. Use only disposable local resources and fictional orders. No spending, AccuZIP, external services, pilot or deployment.

- [x] Started two isolated staff clients, separate database sessions and a checkpoint service with two dedicated disposable volumes.
- [x] Confirmed one winner and zero partial claims. Only the original reviewer could recover the lost confirmation.
- [x] Replaced both workers and verified their files were gone. Loss of checkpoint access blocked a valid new request.
- [x] Restored pre-reservation database and acceptance records. The independent checkpoint required review across a second restart.
- [x] Verified cleanup, 16 SQL assertion files, 10 focused tests, 1,256 regression tests, TypeScript and lint. [Evidence and limits](docs/development-history.md#isolated-batch-workers-and-checkpoint-recovery).

**Recovery.** Stop only this exercise’s disposable resources. Do not recreate a missing checkpoint to continue. Keep the ordinary databases unchanged.

**Deferred.** Repeat the [recovery drill](docs/yls-batching.md#isolated-batch-workers-and-checkpoint-recovery) on physically separate computers with independent storage when available.

### Completed · P0.0b / B2 / G1 · Shared batch reservations

**December 27 UTC · Revision 2026-12-27.4 · All six phases verified locally.** Rob approved six phases with fictional orders in a disposable database only. No existing database changes, live dispatch, payments, supplier traffic, pilot access, trial or deployment.

- [x] 1. Verified the private schema, migration chain and 16 SQL assertion files in isolated PostgreSQL. Verified disposal.
- [x] 2. Verified complete assignments, exact retry and 100 forced database races with one winner each.
- [x] 3. Verified server-reviewed planner runs, 21 evidence changes and mutual exclusion with individual dispatch.
- [x] 4. Verified separate acceptance and checkpoint records, restore holds, interruption and a fresh second review.
- [x] 5. Checked all five staff views, desktop and mobile, transfer, dissolution, revocation, sign-out, Back and Forward.
- [x] 6. Verified restart, release blocks, removal, all 1,255 tests, lint, TypeScript and offline build. See [results and limits](docs/development-history.md#shared-batch-reservations) and [repeatable procedure](docs/yls-batching.md#shared-batch-reservations).

**Recovery.** Stop isolated workers and dispose only their new test container. Preserve existing databases and rollback-only permission changes. Keep uncertain assignments on hold.

**Next.** Seek separate approval for a two-computer recovery drill using disposable infrastructure, fictional orders and an independently stored checkpoint. Keep the pilot closed and the migration out of production.

### Completed · P0.0b / B2 / G1 · Batch history through regular login

**December 27 UTC · Revision 2026-12-27.3 · Local verification complete.** Used disposable local users and ordinary YLS login and logout. Pilot closed, AccuZIP inactive and no spending or supplier actions.

- [x] Extended the isolated regular-login test for batch recovery. The regular controls and credit checks stayed in place.
- [x] Verified seven events for both staff roles on the dashboard. All seven reads returned 401 after logout and 403 for a distinct non-staff account.
- [x] Verified dashboard navigation denials and separate timeline Back, Forward and Reload. Four confirmed Chrome restores across both staff roles showed zero stale details on return, first frame or later.
- [x] Verified all six disposable accounts and profiles removed and port 3010 free. Syntax, lint, full types, 37 focused and 1,235 full-suite tests passed. [Evidence and limits](docs/development-history.md#batch-history-through-regular-login) · [Repeat the checks](docs/yls-batching.md#batch-history-through-regular-login)

**Recovery.** Preserve existing sessions. Stop the runner and verify fixture removal. Treat any stale details as a failed test.

**Next.** Plan the shared reservation store and how to verify that competing staff requests cannot assign one order twice. Keep implementation and database changes subject to approval.

### Completed · P0.0b / B2 / G1 · Batch history after an account switch

**December 27 UTC · Revision 2026-12-27.2 · Local account-switch verification complete.** Used the seven-event batch rehearsal and distinct disposable staff and non-staff accounts in one browser per switch. Pilot closed. No provider traffic, spending, trial activation or deployment.

- [x] Mount the real batch history component and protected GET in the existing local cache exercise. Both pages showed all seven events.
- [x] Leave the page, sign out, confirm 401 and switch to a different signed-in user with 403 and no prior session. The built-in browser denied dashboard Back from admin and Forward from super admin.
- [x] Verified six Chrome restores of original staff documents across both roles and both directions on the separate test page. Zero stale details on return, first frame or later. Reload denied access.
- [x] Removed all 20 disposable accounts and profiles. Both test helpers passed syntax and lint checks. Full type checking, 37 focused tests and 1,235 suite tests passed. [Evidence and limits](docs/development-history.md#batch-history-after-an-account-switch) · [Repeat the checks](docs/yls-batching.md#batch-history-after-an-account-switch)

**Recovery.** Stop the runner and verify disposable profile removal. Treat any stale display as a failed check. Keep access closed until reviewed.

**Follow-up.** The regular YLS interface check is recorded in revision 2026-12-27.3 above.

### Completed · P0.0b / B2 / G1 · Batch reservation recovery timeline

**December 27 UTC · Revision 2026-12-27.1 · Local simulation verified.** Used the interrupted reservation exercise and disposable YLS accounts only. Pilot closed, no trial, spending, supplier access or releases.

- [x] Compared seven displayed events with the fictional interruption. Excluded personal data, credentials and approval records.
- [x] Verified staff-only reads, withheld states, repeated access checks and immediate concealment on the local logout signal.
- [x] Verified both roles on 3010. All five checks cleared within 5–8 ms of the first denial. Checked 390 and 1,280 pixel layouts. Removed all five disposable accounts and profiles.
- [x] Passed 37 focused tests, 1,235 full-suite tests, lint and both type checks. The offline rebuild generated 114 pages. The final browser file scan passed. [Evidence](docs/development-history.md#batch-reservation-recovery-timeline) · [Repeat the checks](docs/yls-batching.md#batch-reservation-recovery-timeline)

**Recovery.** Hide the entire history on uncertain access. Stop the test server and verify cleanup. Keep P0.4–P0.9 and manual release unchanged.

**Follow-up.** The local account-switch check is recorded in revision 2026-12-27.2 above.

### Completed · P0.0b / B2 / G1 · Interrupted batch confirmation

**December 26 UTC · Revision 2026-12-26.2 · Local simulation verified.** Used only the existing fictional batch, restored histories and test staff. P0.4–P0.9 and manual release remain in place. Pilot closed, trial inactive, no spending or provider activity.

- [x] Stopped a disposable worker after it recorded approval use. Verified its exit and reopened the still-held reservation.
- [x] Required a different reviewer, new evidence and a new approval tied to this interruption. Seven focused checks passed, including refusals and a second interruption.
- [x] Seven app processes verified the original hold, blocked access without the interruption record and confirmed a single recovery. All three duplicate attempts failed. Both original histories stayed byte-identical.
- [x] All 130 focused checks and 1,226 full-suite tests passed. Changed-file lint and both type checks passed. [Evidence](docs/development-history.md#interrupted-batch-confirmation) · [Repeat the exercise](docs/yls-batching.md#interrupted-batch-confirmation)

**Recovery.** Keep the hold if the worker exit or either history is uncertain, or if a second confirmation stops. Never reserve again.

**Follow-up.** Verify the read-only staff timeline and access removal.

### Completed · P0.0b / B2 / G1 · Batch reservation hold resolution

**December 26 UTC · Revision 2026-12-26.1 · Local simulation verified.** Fictional reviewers, reservations and evidence only. P0.4–P0.9 and manual release remain in place. Pilot closed and trial inactive. No spending, provider activity or production changes.

- [x] Required both original histories and checked the checkpoint, owner, operation, plan and order set before resolution.
- [x] Bound fresh evidence and a single-use approval to the specific hold and independent fictional reviewer. Rechecked before confirmation.
- [x] Ten focused resolution checks passed, including invalid evidence, unauthorized approvals, expiry, a competing decision and another rollback at the same position.
- [x] Five isolated app processes and two competing approval requests confirmed one original reservation. Preserved both histories, blocked duplicates and verified unrelated work remained available.
- [x] All 123 focused tests and 1,219 full-suite tests passed. Changed-file lint and both type checks passed. [Evidence](docs/development-history.md#batch-reservation-hold-resolution) · [Repeat the test](docs/yls-batching.md#batch-reservation-hold-resolution)

**Recovery.** Leave uncertain or interrupted decisions on hold. Preserve the original evidence and never create a replacement reservation.

**Follow-up.** Interrupt confirmation after approval consumption. Require a second reviewer, fresh evidence and a new approval. Block reuse of the first approval.

### Completed · P0.0b / B2 / G1 · Batch reservation rollback hold

**December 23 · Revision 2026-12-23.4 · Local simulation verified.** Fictional staff and orders only. P0.4–P0.9 and manual approval remain in place. Pilot closed and trial inactive. No provider, spending or release actions.

- [x] Bound the separate checkpoint to each acceptance and checked it before reads, retries and writes, including already open staff sessions.
- [x] Both restored directories matched the pre-save backups byte for byte. The checkpoint retained the original acceptance fingerprint.
- [x] Five fresh app processes returned the staff hold. No new assignment or confirmation. Returning newer copies did not clear the hold.
- [x] All 14 rollback tests passed. Staff race, app-only restore, lost confirmation and double restore passed in separate processes.
- [x] Passed 113 focused tests, all 1,209 full-suite tests, both type checks, changed-file lint and the Redstone credit rollback. [Evidence](docs/development-history.md#batch-reservation-rollback-hold) · [Repeat the test](docs/yls-batching.md#batch-reservation-rollback-hold)

**Recovery.** Preserve both histories and checkpoint evidence for authorized staff. No automatic clearance or new submission.

**Follow-up.** Staff resolution is tracked above.

### Completed · P0.0b / B2 / G1 · Batch reservation backup restore

**December 23 · Revision 2026-12-23.3 · Local simulation verified.** Used fictional staff and orders in temporary storage. P0.4–P0.9 checks remain in place. No pilot, paid activity, provider access, trial or release.

- [x] Kept a separate, complete acceptance record outside the application backup.
- [x] Restored the whole test directory. Its bytes matched the pre-save backup with zero application receipts and one surviving independent acceptance.
- [x] Fresh starts and stale sessions blocked duplicates. Both staff, retries and overlapping plans preserved the original owner and reference without writing on replay.
- [x] Ten restore checks passed, including missing, inconsistent and partial evidence. A refreshed session could still reserve unrelated orders.
- [x] Passed the staff race, lost response and Redstone credit restore checks.
- [x] All 99 focused and 1,195 full-suite tests passed. Changed-file lint and both type checks passed. [Evidence](docs/development-history.md#batch-reservation-backup-restore) · [Repeat the test](docs/yls-batching.md#batch-reservation-backup-restore)

**Recovery.** Stop for manual review if the separate record is missing, incomplete or inconsistent. Never recreate a reservation from an uncertain retry.

**Follow-up.** Restoring both records is tracked above.

### Completed · P0.0b / B2 / G1 · Lost batch confirmation

**December 23 · Revision 2026-12-23.2 · Local simulation verified.** Used the fictional planner, temporary register and isolated test processes. P0.4–P0.9 checks remain in place. No pilot, payments, provider access, trial or release.

- [x] Saved the operation ID before submission. Recovery required the original reviewer, request and plan.
- [x] All 12 reservation checks passed. Missing, altered, incomplete and unauthorized attempts produced no confirmation. Fresh duplicates stayed blocked.
- [x] The test app exited after the write and before sending headers. Verified one complete reservation before the first retry.
- [x] Two fresh app processes returned the same original reference and order IDs over HTTP. One owner, three excluded orders and unchanged files.
- [x] Staff race and Redstone restart passed. All 89 focused and 1,185 full-suite tests passed, along with lint and both type checks. [Evidence](docs/development-history.md#lost-batch-confirmation) · [Repeat the test](docs/yls-batching.md#lost-batch-confirmation)

**Recovery.** Stop for manual review when evidence is uncertain. A retry must never create a new reservation.

**Follow-up.** Backup restoration is tracked above.

### Completed · P0.0b / B2 / G1 · Competing staff reservations

**December 23 · Revision 2026-12-23.1 · Local simulation verified.** Used the Smart Batch Planner, fictional staff and one disposable shared record. The pilot, paid activity, trial and release stay closed.

- [x] Recheck P0.4–P0.9 in the simulator. Eight focused checks passed, including stale, unauthorized, overlapping and incomplete reservations.
- [x] Both isolated Next.js processes saw the same three available orders before writing. One reserved 1,420 Standard pieces. The other reported a conflict.
- [x] Both processes closed before restart. Both retries and an overlapping plan were blocked. Files stayed byte-identical. A separate 2,114-piece batch succeeded.
- [x] All 85 focused and 1,181 full-suite tests passed. Changed-file lint, both type checks and the Redstone credit restart regression passed. [Evidence and limits](docs/development-history.md#competing-staff-reservations) · [Repeat the test](docs/yls-batching.md#competing-staff-reservations)

**Recovery.** Stop on missing or inconsistent records. Retain the evidence for manual review. Never recreate a lost reservation by retrying automatically.

**Follow-up.** Lost responses are tracked above.

### Completed · P0.0b / B2 / G1 · Smart Batch Planner

**December 22 · Revision 2026-12-22.10 · Local simulation verified.** Completed the [saved plan](.codex/plans/feature-smart-batch-planner.md) for fictional YLS and Stripe state only. Manual review only. No QuickBooks, live actions, paid validation, pilot, deployment or trial.

- [x] Check P0.4–P0.9 readiness, hold conflicts and keep forecasts out of runs.
- [x] Compare compatible whole queues, independent costs, thresholds, stranded orders and deadlines against the current planner.
- [x] Recheck before staff selection, reject stale and duplicate choices and keep customer views separate.
- [x] Protected dashboard, 390 and 1280 widths, access loss, Reload and cleanup. All 77 focused tests passed.
- [x] Lint on all changed scripts, full types and separate test types passed. All 1,173 tests passed, including the designer preview at its normal timeout.
- [x] Offline build generated 114 pages with two existing Edge warnings. Selected private markers absent in 235 production browser scripts. Local links verified.

[Planner examples](docs/yls-batching.md#example-comparison) · [Verification and limitations](docs/development-history.md#smart-batch-planner)

**Follow-up.** Competing staff reservations are tracked above. Supplier evidence, historical replay and real reservations remain separate gates.

**Recovery.** Keep the existing planner as a comparator. Return to manual review on conflicts, missing costs or failed checks. No release authority.

### Completed · P0.0b / P0.4 / G1 · Redstone history through regular login

**December 22 · Revision 2026-12-22.9 · Browser verification complete.** Local YLS forms, disposable profiles and fictional Redstone entries only. No external actions, spending, trial, pilot or release.

- [x] Verified local YLS gateway 42440, unused 3010 and zero initial fixtures.
- [x] Use ordinary Sign In and Log out for admin and super_admin. Both verified staff, signed-out and non-staff sessions. All five checks changed from staff access to 401 then 403.
- [x] Dashboard redirected. Four original component restores showed zero stale entries on return, first frame or later. Both directions and roles passed.
- [x] Nine disposable accounts and profiles removed, zero remaining and port closed. Syntax, lint, types and 33 focused tests passed.
- [x] Isolated designer preview passed at the original timeout after one timeout in 1,145 tests. The full 1,173-test rerun passed.

[Browser evidence](docs/credit-history-revocation.md#redstone-history-through-regular-login) · [Development record](docs/development-history.md#redstone-history-through-regular-login)

**Next.** Smart Batch Planner local simulation. Hosted verification stays deferred.

**Recovery.** Leave existing sessions alone. Keep history concealed on uncertain access. Use the runner to remove only its disposable accounts.

### Completed · P0.0b / P0.4 / G1 · Redstone history after switching accounts

**December 22 · Revision 2026-12-22.8 · Local verification complete.** Disposable YLS accounts and fictional local history only. Keep the pilot and trial closed. No spending or external actions.

- [x] Confirm the local gateway, zero starting fixtures and actual Redstone selection. The original AccuZIP check remains the default.
- [x] Sign out each staff role, then verify a different non-staff user in the same browser. Both roles passed the 401 then 403 checks. Built-in browser navigation loaded fresh denials.
- [x] Verified dashboard redirects and five original Redstone cache restores across Back and Forward. Zero old details at return, on the first visible frame or later. All reloads denied.
- [x] Removed all ten disposable accounts and profiles. Verified zero remaining and port 3010 closed. All 33 focused and 1,145 total tests passed, along with syntax, lint, types and documentation links.

[Browser evidence](docs/credit-history-revocation.md#redstone-history-after-switching-accounts) · [Development record](docs/development-history.md#redstone-history-after-switching-accounts)

**Follow-up.** Revision .9 checks the regular local login and logout controls. Hosted access stays closed.

**Recovery.** If any history reappears, stop the exercise, preserve non-sensitive observations and withhold access. Remove only disposable fixtures through the runner.

### Completed · P0.0b / P0.4 / G1 · Read-only Redstone credit recovery timeline

**December 22 · Revision 2026-12-22.7 · Local verification complete.** Fictional local history and disposable local accounts only. No pilot, trial, provider access, spending, customer access or deployment.

- [x] Verify the displayed events and one credit against the local interruption exercise. Exclude private approval data and mutations.
- [x] Require local staff access on each read. Hide on sign-out, denial, stale responses, failed checks and navigation. All 33 focused tests passed, including the sign-out and Reload race.
- [x] Measure visible revocation and sign-out in the local browser. Both cleared within 300 ms. Verified layout, reload denial, account cleanup and unchanged customer charges.
- [x] All 1,145 tests passed. Lint, type checks and the offline build passed. The scan of 233 browser files found no selected simulation markers.

[Development evidence](docs/development-history.md#redstone-credit-recovery-timeline) · [Browser measurements](docs/credit-history-revocation.md#redstone-timeline-access) · [Staff view](docs/yls-batching.md#redstone-credit-recovery-timeline)

**Follow-up.** Revision .8 checks Redstone history after switching accounts. Hosted behavior remains unverified.

**Recovery.** Remove the timeline on uncertain access. Stop the isolated test server and verify removal of its disposable accounts. Keep disputed credits on hold.

### Completed · P0.0b / B2 / G1 · Interrupted Redstone credit confirmation

**December 22 · Revision 2026-12-22.6 · Local simulation complete.** Fictional YLS records only. Keep the pilot closed. No trial, spending, provider access, customer contact or deployment.

- [x] Observe a disposable process stop after consuming the first approval and before confirmation. Hold uncertain stops. Never reopen that approval.
- [x] Require an independent second reviewer, fresh case-specific supplier evidence and a new single-use approval. Block the first reviewer and old approval at each step.
- [x] Verify restarts, missing records, another interruption, invoice and credit replays, unchanged supplier entries and customer charges. All 45 focused tests passed, including 12 interruption cases.
- [x] All 1,136 tests passed. Verified both restart exercises, changed-file lint, project and rehearsal types and 50 local documentation links. Recorded limits and recovery steps.

[Evidence](docs/development-history.md#interrupted-redstone-credit-confirmation) · [Rehearsal](docs/yls-batching.md#interrupted-redstone-staff-decision)

**Recovery.** Preserve the original credit and both decisions. Keep uncertain or repeated interruptions on hold for staff.

**Follow-up.** Revision .7 adds the private Redstone timeline and access checks.

### Completed · P0.0b / B2 / G1 · Staff resolution of a Redstone credit hold

**December 22 · Revision 2026-12-22.5 · Local simulation complete.** Local fictional records only. Keep the pilot closed. No trial, spending, supplier calls, customer access or deployment.

- [x] Restore both pre-credit backups and trigger a hold. Return retained records without clearing it. Require fresh evidence and an independent staff decision.
- [x] Confirm one existing credit without changing supplier entries or customer charges. Deny stale, partial, altered and foreign evidence, unauthorized staff and reused decisions.
- [x] Test restarts, replay, approval expiry, loss of review records and another rollback. All 33 focused tests passed, including 12 staff resolution cases.
- [x] All 43 related checks and all 1,124 tests passed. Verified both restart exercises, lint, project and rehearsal types and 43 documentation links. Updated the roadmap, history and recovery instructions.

[Evidence](docs/development-history.md#redstone-staff-resolution) · [Rehearsal](docs/yls-batching.md#staff-resolution-of-a-redstone-hold)

**Recovery.** Preserve the checkpoint, staff decision and original evidence. Never post a replacement credit. Hold unresolved cases for review.

**Follow-up.** Revision .6 rehearses an interrupted decision and an independent second review.

### Completed · P0.0b / B2 / G1 · Redstone rollback of both credit records

**December 22 · Revision 2026-12-22.4 · Local simulation complete.** Disposable YLS rehearsal only. Keep the pilot closed. No supplier calls, trial, payments, orders or deployment.

- [x] Reproduce a replay after restoring both the app and the original unused permission from pre-credit backups. The prior implementation returned `recorded` twice.
- [x] Check independent evidence before reading or posting. Persist a staff hold for a rollback. Do not reset permission or change customer charges.
- [x] Verify cold starts, invoice-first and credit-first retries, returning files, damaged evidence, unauthorized access and the prior app-only restore. All 21 focused tests passed.
- [x] All 1,112 tests passed. Changed-file lint, project and rehearsal type checks, both restart exercises and 39 local link checks passed. Updated the roadmap and history.

[Evidence](docs/development-history.md#redstone-rollback-and-staff-hold) · [Rehearsal](docs/yls-batching.md#redstone-rollback-checkpoint)

**Follow-up.** Revision .5 covers staff resolution using fresh fictional supplier evidence.

### Completed · P0.0b / B2 / G1 · Redstone backup restore and ongoing Economy matching

**December 22 · Revision 2026-12-22.3 · Local simulations complete.** Keep the pilot closed. No spending, trial, messages, live orders, payments, refunds, release or deployment.

- [x] Back up the settled invoice before the late credit. Accept the credit once with independent evidence outside that backup.
- [x] Restore only the app. Prove both local adjustment files are absent. Read, replay the credit and invoice, restart and compare all balances and saved bytes.
- [x] Hold missing, partial, conflicting, foreign and unauthorized evidence. Preserve customer charges and accepted postage.
- [x] Replace the seven-day stop with a configurable check-in. Preserve early notices and day-six staff alerts. Continue matching without a reply.
- [x] Verify weekly reminders, duplicate prevention, later matches, cancellation, Priority, conflicts and payment expiry. Check the private dashboard and checkout.
- [x] Run a 100-card order through 21 days of silence and both weekly reminders. Add compatible fictional lists. Verify Standard and First Class targets, stopped reminders and proof and payment holds.
- [x] Verify 126 focused tests, changed-file lint, isolated test types, both project type checks and the offline build. Scan all 233 browser files for rehearsal markers.
- [x] Confirm all 1,104 tests passed, including all four new postcard scenarios. The build retained two existing Edge Runtime warnings.

[Evidence](docs/development-history.md#redstone-backup-restore-and-economy-reminders) · [Restore](docs/yls-batching.md#restore-before-the-redstone-credit) · [100 postcards](docs/yls-batching.md#one-hundred-postcards-without-a-reply)

**Recovery.** Preserve evidence and hold uncertain credits or payments. Use a new disposable case for each independent rehearsal.

**Follow-up.** Revision .4 covers restoration of both the app and its acceptance record.

### Completed · P0.0b / B2 / G1 · Redstone credit recovery and Economy decisions

**December 22 · Revision 2026-12-22.2 · Local simulation complete.** [Verification record](docs/development-history.md#late-redstone-credit-and-economy-decisions) · [Credit amounts](docs/yls-batching.md#late-credit-and-restart) · [Economy terms](docs/yls-batching.md#customer-terms-for-the-simulation). Keep the pilot closed. No provider access, spending, trial, customer access or deployment.

- [x] Preserve the original invoice, accepted postage, existing credit and three customer charges. Record a separate late credit against C's additional charge.
- [x] Stop and restart an isolated YLS Next.js test app. Check the saved credit before replay. Resend the original invoice and credit and verify no duplicate entry or charge change.
- [x] Implement Rob's seven-business-day Economy decision rule and configurable timing. Rehearse matching, notices, Priority consent, cancellation and profitable staff waivers.
- [x] Verify holiday and payment boundaries, repeat actions, nonresponse, private checkout and status previews. Never send notices or perform an actual release, charge or refund.
- [x] Test conflicting or incomplete evidence, access restrictions, incorrect amounts, order isolation and unchanged balances.
- [x] Pass 107 focused cases, 1,085 full tests, the separate PDF and two-restart runs, lint, types, desktop and mobile previews and the offline build. Record results and limitations.

**Follow-up.** Revision .3 tests restoring an older backup. Rob replaced the day-seven stop with continued matching and weekly reminders.

**Recovery.** Hold on missing or conflicting evidence. Keep the original records. Start any new rehearsal in a separate disposable directory.

### Completed · P0.0b / B2 / G1 · One combined fictional Redstone invoice

**December 22 · Revision 2026-12-22.1 · Local simulation complete.** [Allocation table](docs/yls-batching.md#combined-invoice-rehearsal) · [Verification record](docs/development-history.md#combined-redstone-invoice-simulation). Test-only exercise. Keep the pilot, external services, trial, payments, customer access and production closed.

- [x] Match a fictional combined Yellow Letter run to its current invoice, mailing statement, postal receipt and order breakdown.
- [x] Prove line and order totals balance to the cent. Check credit ownership, duplicates, corrections and conflicting records.
- [x] Reconcile contribution per order and in total. Detect a loss within a profitable group.
- [x] Verify simulated staff restrictions and customer isolation. Preserve the approved quote and proof, payment and release gates.
- [x] Check actual fictional PDF bytes, 85 focused cases, lint, test and application types and 1,056 regression cases. Record findings and limitations.

**Follow-up.** Rob approved the late credit and restart exercise on December 22. Persistent production accounting and actual supplier rules remain open.

**Recovery.** Withhold the entire allocation for incomplete or disputed evidence. Discard the local sample and repeat with complete matching evidence. No persistent records or payment actions.

### Completed · P0.0b / B2 / B3 / G1 · Fictional postage PDFs, batching and presort review

**December 21 · Revision 2026-12-21.17 · Local rehearsal complete.** [Evidence](docs/development-history.md#fictional-postage-pdfs-and-yls-batching) · [PDF exercise](docs/postage-reconciliation.md#read-fictional-pdfs) · [Batching](docs/yls-batching.md) · [Presort](docs/postage-estimate-review.md#automatic-presort-review). Keep the pilot closed. No real documents, supplier calls, trial, payments, public pricing changes or production actions.

- [x] Extract visible fields in fictional invoices, statements and receipts. Check versions, counts, exact money and matching.
- [x] Require manual review for unclear, partial, conflicting and unsupported evidence. Verify privacy and cancellation.
- [x] Model compatible YLS groups separately from supplier co-mingling. Test threshold boundaries, fees, deadlines and customer privacy.
- [x] Rehearse disclosures, prepayment totals, tracking, settings and the five-business-day Economy flag in private staff views.
- [x] Determine presort eligibility from final fictional pieces and independent job evidence. Block unverified discounts. Test stale, conflicting and foreign evidence, size, class and quantity boundaries.
- [x] Verify local desktop and mobile interactions, generated documents and 106 focused cases. Lint, isolated and application types, 1,048 tests and offline build passed. Two existing Edge Runtime warnings remain.
- [x] Document evidence, limits, outstanding decisions and recovery.

**Follow-up.** Rob approved the combined invoice exercise on December 22. Real templates, combined production support, presort requirements, printer timing, letter minimums, permanent settings and live release remain open.

**Recovery.** Discard the local selection on error or loss of access. Keep unclear documents and unqualified orders on hold. Never submit or collect money in this exercise.

### Completed · P0.0b / B2 / G1 · Private postage reconciliation

**December 21 · Revision 2026-12-21.16 · Local rehearsal complete.** [Results](docs/development-history.md#private-postage-reconciliation) and [sample instructions](docs/postage-reconciliation.md). No real files, external calls, spending, trial or pilot.

- [x] Validate local imports, reconcile counts and net postage, flag missing, stale, reused and conflicting evidence.
- [x] Require local staff access. Test both simulated staff roles, rejected reads, hidden sessions and late responses.
- [x] Inspect the rendered staff view at desktop and phone widths. Verify import, exceptions, recovery and GET-only access.
- [x] Pass 66 focused checks, lint, test and app types, all 1,008 tests and the offline build. Document safeguards and limitations.

**Recovery.** Discard the local batch on any failed check. Reopen only after fresh authorization.

**Recommended next check · B2.** Extract fictional PDF evidence locally. Test unreadable fields, revised totals and same-name resends before considering any real import. No payment or supplier approval is implied.

### Completed · P0.4 / G1 · Account switch through the regular YLS interface

**December 21 · Revision 2026-12-21.15 · Local verification complete.** [Results](docs/development-history.md#regular-login-and-postage-review)
Use the real sign-in dialog, header logout, browser cookies and regular dashboard. Only disposable accounts and fictional credit events. No live use, trial, spending or pilot.

- [x] Confirm local Supabase on 42440, zero matching disposable accounts, port 3010 free.
- [x] Verify the initial staff identity and six events. Logout returned three 401s. A separate ordinary user received three 403s.
- [x] Fix retained login fields found on reopening the same tab. Verify clearing on success, logout, dismissal and page exit.
- [x] Check original cached documents after each account switch. Both staff roles and both directions denied history on return and first frame.
- [x] Recheck the in-app Back route. Refreshing cached routes on logout removed the stale admin menu and restored the authorization redirect.
- [x] Exercise Back and Forward in a second tab. Separate fresh dashboard responses from actual cached restores. Check denied reads and first-frame evidence.
- [x] Verify both fixes, remove all disposable accounts and record [results and limits](docs/credit-history-revocation.md#regular-yls-login).
- [x] Reconcile supplier guidance in the roadmap and [history](docs/development-history.md#regular-login-and-postage-review). No customer pricing changes or provider tests.

**Recovery.** Stop if a real session is present. Use only local accounts created for this check. Hold access if verification fails.

**Coordinated local checks · P0.0b / P0.4–P0.6.** Rob approved fictional postage analysis during this verification. Keep it private, offline and separate from checkout.

- [x] Reconcile approved pieces by tenant, order and revision. Test held, missing, stale, conflicting, duplicate and replayed evidence.
- [x] Budget eligible postage ranges and the separate print floor. Test all thresholds, aliases, precision and exclusions.
- [x] Pass all 20 isolated and combined tests before examining invoice postage.
- [x] Review 48 historical invoice copies. Check the [conditional comparison](docs/postage-estimate-review.md) independently. Direct accuracy remains unverified without matched final statements and eligibility.
- [x] Pass 27 login and credit tests and 22 postage tests. Pass changed-file lint, both app type checks and isolated test types.
- [x] Connect the two private calculations and document outstanding evidence. Discard stale estimates on any change. All 991 tests and the offline build passed. The two existing Edge warnings remain.

**Next · P0.0b / B2.** Match a prebilling estimate, confirmed eligibility and actual mailed quantity to final net postage for one revision before adjusting budgets. No supplier request, live test, trial, customer price change or pilot approval is implied.

### Completed · P0.4 / P1.1 / P0.7–P0.9 · December 21 supplier clarifications

**December 21 · Revision 2026-12-21.14 · Local simulations verified.** [Evidence and limits](docs/development-history.md#december-21-supplier-simulations)
Use the supplier answers relayed by Rob. Keep simulation evidence separate from connected verification. No trial, supplier calls, payments, live approval, deployment or pilot.

- [x] Check [AccuZIP limits and monthly examples](docs/accuzip-integration.md#written-requirements-and-simulation-gaps). Hold exactly half, header counting and unverified costs.
- [x] Verify [PAF renewal](docs/paf-v1.md#renewal-rehearsal) with the same ID, a new 365-day term and no carryover. Check both screen sizes and linked scopes.
- [x] Verify [Redstone notifications and revisions](dev-docs/redstone-proof-review.md#fictional-notification-exercise). Hold uncertain receipts for reconciliation.
- [x] Pass 968 YLS tests with fictional data. No changes to the shared test baseline in Tessaras.
- [x] Update the requirements and record supplier questions. Pass changed-file lint, test and application type checks and the offline build.

**Recovery.** Keep unresolved costs, authority, files and receipts on hold. Never retry a supplier action on uncertain evidence.

**Follow-up.** See the regular local sign-in check above.

### Completed · P0.4 / B3 / B4 · Staff to non-staff account switch

**December 21 · Revision 2026-12-21.13 · Local account switch verified.** [Results](docs/development-history.md#credit-history-after-an-account-switch)
Use one paired browser with disposable users on local YLS and six fictional events. Keep the pilot, AccuZIP trial, supplier activity and spending off.

- [x] Confirm the local YLS stack and zero disposable accounts before starting.
- [x] Verify staff sign-out, a distinct signed-in non-staff identity and explicit staff-only denials on all three reads. Both original staff roles stayed intact.
- [x] Check four fresh dashboard requests in the built-in browser. The administrator check redirected all four without credit details.
- [x] Check [four original document restores](docs/credit-history-revocation.md#staff-to-non-staff-account-switch), first frames and later insertions. All stayed clean. Both reloads denied access.
- [x] Verify removal of all ten disposable accounts and profiles. The independent count returned zero and port 3010 was free.
- [x] Pass all 87 reconciliation tests, 13 entry checks and lint for both test files. Record the test limits.

**Recovery.** Keep credit history hidden if identity or access is uncertain. Stop the local runner and verify removal of only the generated users and profiles.

**Recommended next check.** Repeat the switch using the regular local YLS login and header sign-out in an isolated browser session. Verify that real browser session cookies cannot bring back the previous account’s history.

### Completed · P0.4 / B3 / B4 · Sign-out and browser history

**December 21 · Revision 2026-12-21.12 · Local sign-out verified.** [Results](docs/development-history.md#credit-history-after-sign-out)
Use disposable staff accounts and fictional credit history. No hosted access, pilot, trial, supplier traffic or spending.

- [x] Confirm six authorized events, sign out in a separate tab and verify the original staff role is unchanged. All four built-in browser traversals required fresh dashboard requests and withheld history.
- [x] Verify [four actual cached restores](docs/credit-history-revocation.md#sign-out-and-browser-history) including the first frame. Each returned 401 with no old details.
- [x] Check both roles, failed reads and late replies. Remove all six disposable accounts and profiles. Verify zero remaining test accounts.
- [x] Verify documentation links, 24 focused tests, 12 access checks, lint, types and the offline build.
- [x] Repeat the full suite with the original time limits. All 953 passed after the designer preview timed out and passed in isolation.

**Recovery.** Keep history hidden on any uncertainty. Stop the local runner and verify disposal of its own accounts.

**Follow-up.** See the account switch exercise above.

### Completed · P0.4 / B3 / B4 · Two-tab credit history revocation

**December 21 · Revision 2026-12-21.11 · Local exercise verified.** [Browser results](docs/credit-history-revocation.md#two-tab-exercise) and [development history](docs/development-history.md#two-tab-credit-history-revocation). One disposable YLS session per run, fictional history and the real local permission check. Keep the pilot, supplier traffic, trial and spending off.

- [x] Confirm both tabs can show all six events before changing access. Both active views cleared on role loss and denied Reload.
- [x] Revoke both staff roles with one tab hidden. The visible tab cleared without intervention. The hidden tab had already discarded the timeline.
- [x] Check eight returns without navigation, including the first frame and subsequent denial. Reload stayed blocked.
- [x] Pass 22 focused tests, six entry checks and runner lint. Remove all four test accounts and profiles. Verify the server stopped.

**Recovery.** Stop the isolated runner. Verify removal of only its disposable accounts. Keep unverified history hidden.

**Follow-up.** See the sign-out exercise above.

### Completed · P0.4 / B3 / B4 · Signed-in credit history revocation

**December 21 · Revision 2026-12-21.10 · Local browser and build verified.**
See [test procedure](docs/credit-history-revocation.md) and [results](docs/development-history.md#signed-in-credit-history-revocation).
The pilot, spending, AccuZIP trial, supplier traffic and deployment stay closed.

- [x] Reproduce the idle session failure. Keep the session signed in during the role change.
- [x] Check both disposable administrator roles, including phone width. Verify automatic removal, denied reload and removal of every test account and profile.
- [x] Pass 22 focused tests, 951 YLS tests, application and test types and changed-file lint.
- [x] Generate 114 pages offline and verify 28 local documentation links. Two existing Edge Runtime warnings remain.

**Recovery.** Keep history hidden whenever current permission cannot be confirmed. Never repeat a credit.

**Follow-up.** See the two-tab exercise above.

**Supplier evidence only.** [Printing, postage and approval requirements](docs/development-history.md#redstone-and-postage-evidence) remain separate from implementation. Resolve the P&L postage conflict with Rob before changing estimates. Preserve manual approvals.

### Completed · P0.4 / P1.7 · Delayed transfer receipts

**December 21 · Revision 2026-12-21.9 · Local rehearsal verified.** [Results](docs/development-history.md#delayed-transfer-receipts) · [Rehearsal and limits](docs/validation-recovery-approval.md#delayed-independent-transfer-receipts). The pilot, live billing and AccuZIP trial remain closed.

- [x] Authenticate the independent record and both staff decisions against the restored transaction.
- [x] Reject stale, altered, mismatched, partial and missing records. Permit only signed status requests.
- [x] Verify one original submission and settlement across restart and replay, with unchanged billing.
- [x] Passed 127 focused checks, application and test types, lint, the 114-page isolated build and 951 default tests. The joint rehearsal preserved one settlement through both replays.

**Recovery.** Keep uncertain results on hold. Preserve the original evidence and do not repeat a submission, release or charge.

**Transfer follow-up.** Rehearse a second interruption between verifying a delayed receipt and publishing the final recovery decision. Keep both workers on hold until fresh evidence confirms the original transaction.

### Completed · P0.4 / B3 / B4 · Staff credit recovery timeline

**December 21 · Revision 2026-12-21.8 · Local timelines verified.** Both staff dashboards show [fictional credit recovery](docs/development-history.md#staff-credit-recovery-timelines). Preserve the [Redstone findings](docs/development-history.md#redstone-invoice-and-approval-review) from revision .7. The pilot stays closed. No supplier access, spending, trial or deployment.

- [x] Show the first decision, observed interruption, fresh evidence and independent approval in order. Keep T2 separate from the completed review.
- [x] Check YLS administrator access before reading. Reject unauthorized requests and writes. Exclude private records and reusable approvals.
- [x] Verify YLS desktop, phone, keyboard navigation, loading, empty, incomplete and denied states. Confirm that viewing has no financial effect.
- [x] Passed 74 focused checks and all 922 YLS tests, types, changed-file lint and the 114-page offline build. Verified the Tessaras history checks, 28 browser checks and database results. Tessaras reported 3,465 passes and 119 skips across its full suite. See the limits in the development history.

**Recovery.** Keep incomplete or conflicting records on hold. Never reconstruct an approval from this display or repeat a credit.

**Follow-up completed.** See the [signed-in browser checks](docs/credit-history-revocation.md) in revision .10.

### Coordinated local checks · P0.7–P0.9 / B5 / B6

Rob also authorized local proof revision tests under the [Redstone requirements](dev-docs/redstone-proof-review.md). Use only fictional files, isolated decisions and simulated receipts. Preserve all manual holds and the separate payment sequence.

- [x] Compare every revision with the pinned customer proof and independent merge. Verify corrected, recurring and new issues with rendered examples.
- [x] Require trusted revision and complete file membership, exact job and tenant, independent digests, and current keys. Test duplicate and conflicting notifications.
- [x] Kept written and portal responses separate. Blocked stale, partial and uncertain approval. Recorded [checks and open supplier questions](docs/development-history.md#fictional-proof-revisions). No production release.

### P0.4 / B3 / B4 · Interrupted credit confirmation

**December 21 · Revision 2026-12-21.6 · Local rehearsal verified.** [Results and limits](docs/development-history.md#interrupted-credit-confirmation) · [Rehearsal](docs/accuzip-integration.md#interrupted-credit-confirmation). Synthetic staff, statements and temporary records only. No pilot, supplier access, trial, spending or deployment.

- [x] Stopped the first reviewer after consumption and verified the observed exit against the spent decision.
- [x] Required a separate reviewer, fresh evidence and a new case-specific approval in focused tests.
- [x] Verified 50 focused YLS checks and one winner in both approval races. Tessaras reported 152 checks with 21 interruption cases.
- [x] Verified 26 fresh app launches and 14 staff checks. Both histories retained the original credit, T2 hold, acceptance and balances.
- [x] Verified all 889 YLS tests, project and test types, lint and documentation links. Recorded the timeout, successful rerun and recovery limits.

**Recovery.** Preserve both decisions and the observed stop. Keep the hold on any discrepancy. Never apply a replacement credit.

**Follow-up completed.** See the [read-only history](docs/development-history.md#staff-credit-recovery-timelines) in revision .8.

### P0.4 / P1.7 · Interrupted recovery reconciliation

**December 21 · Revision 2026-12-21.5 · Local rehearsal verified.** [Results and limits](docs/validation-recovery-approval.md#interrupted-recovery-reconciliation). Only simulated staff, transfers and recovery material were used. The pilot, AccuZIP trial, live billing and deployments remain closed.

- [x] Require independent staff review and a fresh one-use release for each interrupted recovery.
- [x] Recover when neither worker started or independent records confirm the exact staged history. Keep uncertain launches on hold.
- [x] Replay without new claims, charges or duplicate settlements. Reject missing or changed evidence before and after launch.
- [x] Verify focused and default tests, types, lint, links and the isolated offline build.
- [x] Verify the joint recovery. The supervisor denied 18 attempts in 27 separate processes.

**Recovery.** Preserve the pending record and all original evidence. Never clear a used approval or repeat the transaction.

**Next proposed check.** Rehearse a delayed receipt after a possible worker launch. Keep the hold until staff can prove the original outcome.

### P0.4 / B3 / B4 · Staff resolution of the credit hold

**December 21 · Revision 2026-12-21.4 · Local rehearsal verified.** [Results and limits](docs/development-history.md#staff-resolution-of-the-credit-hold) · [Repeat instructions](docs/accuzip-integration.md#staff-resolution-of-a-credit-hold). Temporary records and fictional evidence only. The pilot stays closed. No supplier access, trial, spending, deployment or customer actions.

- [x] Compared the shared supplier evidence against the original credit, independent acceptance and both statement periods.
- [x] Required independent, case-specific staff approval. Rejected incomplete evidence, unauthorized or reused approvals and duplicate credits in focused tests.
- [x] Verified 22 app launches and eight staff checks. Both apps confirmed the same original credit, preserved customer balances and kept T2 held.
- [x] Verified 40 focused YLS tests, three competing-reviewer runs, 879 full-suite tests, types, lint and links. Tessaras reported 130 credit and rollover checks. Recorded recovery limits.

**Recovery.** Preserve the hold on any discrepancy. Keep the original credit and spent approval. Never reset a permission or release T2.

**Next proposed check.** Simulate a fresh, independent review of an interrupted confirmation. Require new evidence and a new approval. Keep the first decision unusable.

### P0.4 / B3 / B4 · Rollback of both application and credit acceptance

**December 21 · Revision 2026-12-21.3 · Local rollback verified.** [Results and limits](docs/development-history.md#combined-credit-rollback) · [Repeat instructions](docs/accuzip-integration.md#rollback-of-credit-acceptance). The pilot remains closed. No supplier access, trial, spending, customer actions or deployment.

- [x] YLS detected a genuine earlier permission using a separate credit record. All six new rollback cases and 24 regression checks passed.
- [x] Verified the durable staff review hold in both apps across ordinary retries and replay, including after current records returned. The fresh joint run passed across 18 processes.
- [x] Verified missing and inconsistent evidence, competing writers and the earlier application-only restore. Tessaras reported 99 passing credit and rollover checks.
- [x] Verified all 845 YLS tests, project and test types, changed-file lint and documentation links. Recorded the required staff review and limits. No staff release was exercised.

**Recovery.** Preserve all conflicting evidence for staff. No automatic release, credit or new permission.

**Follow-up.** See the staff resolution exercise above.

### P0.4 / P1.7 · Independent staff approval after machine loss

**December 21 · Revision 2026-12-21.1 · Local exercise verified.** The [joint rehearsal](docs/validation-recovery-approval.md#joint-rehearsal) used fictional transfers and temporary recovery stores. No trial, supplier contact, payment operation, pilot or deployment.

- [x] Require independent signed staff approval for every relocated YLS startup. Confirm an unauthorized launch cannot read or advance a job.
- [x] Check expiry, revocation, replay, substitutions and unchanged original-machine behavior with isolated tests.
- [x] Verify both workers after losing each simulated custodian in turn. All three pairs resumed with fresh independent approval. Missing approvals and insufficient custody held.
- [x] Check YLS types, lint and default suite. All 839 tests passed, including the seven supplier credit restore checks.
- [x] Verify the isolated local build. All 114 pages generated. See [checks and limits](docs/validation-recovery-approval.md).

**Recovery.** Keep the original transfer and evidence intact. Never clear a consumed approval to retry a failed start. Require a new case after independent reconciliation.

**Next.** Rehearse independent reconciliation of a pending recovery after a crash. Preserve the prior hold until the outcome is proven.

### P0.4 / B3 / B4 · Restore before the supplier credit

**December 21 · Revision 2026-12-21.2 · Local restore verified.** [Results and limits](docs/development-history.md#restore-before-the-supplier-credit) · [Repeat instructions](docs/accuzip-integration.md#restore-before-the-january-credit). No supplier contact, trial, spending, customer access or deployment.

- [x] Verified the separate YLS acceptance and interruption checks. All seven new restore cases and 17 earlier credit and rollover cases passed.
- [x] Backed up both apps before SIM-CN-001. Each recorded the credit once. Both restored backups lacked the credit and checkpoint while preserving independent acceptance.
- [x] Retried both ordinary credit operations and replayed after another restart. No posting or file changes. Expenses stayed at $5, T2 stayed held and customer adjustments stayed at $0.
- [x] Verified the joint restore in 12 processes, two concurrent YLS retries, 24 focused YLS checks, 85 Tessaras checks, YLS types and lint. The broader YLS suite is shared with the independent recovery approval exercise.

**Recovery.** Preserve the original acceptance and keep the hold. Reconcile incomplete evidence before any new action.

**Follow-up.** See the combined rollback exercise above.

### P0.4 / B3 / B4 · Supplier credit against January’s duplicate

**December 20 · Revision 2026-12-20.4 · Local exercise complete.** [Results and limits](docs/development-history.md#january-supplier-credit) · [Credit and repeat instructions](docs/accuzip-integration.md#supplier-credit-for-the-january-duplicate). No trial, supplier request, payment, pilot access or deployment.

- [x] Agreed on SIM-CN-001 with Tessaras. Both statements and the $1 credit match byte for byte across repositories.
- [x] Both calculations matched only the excluded January line. Five expenses totaled $5, T2 stayed on hold and the modeled customer adjustment was zero.
- [x] Verified eight isolated Next.js processes, one saved credit per app and no replay changes. Both calculations rejected all 20 invalid cases in the joint runner.
- [x] Verified 17 YLS and 66 Tessaras credit and rollover checks. All 803 YLS tests passed on rerun. YLS project and test types, changed-file lint and evidence links passed.

**Recovery.** On a mismatch, preserve the original receipts and credit evidence. Keep the job held. Reconcile the evidence before any new decision.

**Follow-up.** See the pre-credit restore exercise above.

### P0.4 / B3 / B4 · January duplicate receipt and restart

**December 20 · Revision 2026-12-20.3 · Local rehearsal complete.** [Results and limits](docs/development-history.md#january-receipt-rollover) · [Statement and restart instructions](docs/accuzip-integration.md#receipt-carried-into-january). Keep the pilot, trial, spending, supplier access and deployment disabled.

- [x] Compared identical December and January statements with Tessaras. SIM-003 remained assigned to YLS under the December correction.
- [x] Restarted isolated YLS after closing December. January counted $2 in new expenses and excluded $1 already recorded.
- [x] Restarted YLS for replay. Confirmed unchanged totals and negative checks for stale, missing and altered evidence.
- [x] Confirmed the same results after both Tessaras restarts. Each replay preserved the ledger and checkpoints byte for byte. Five distinct receipts totaled $5. T2 remains held.
- [x] Verified eight YLS and 32 Tessaras rollover checks, the joint runner, YLS types and changed-file lint. All 791 YLS tests passed on rerun with unchanged time limits.

**Recovery.** Stop on missing or conflicting evidence. Recover the original close without reissuing a supplier request or payment.

**Follow-up.** See the January credit exercise above.

### P0.4 / B3 / B4 · Joint month-end reconciliation

**December 20 · Revision 2026-12-20.2 · Local rehearsal complete.** [Results and limits](docs/development-history.md#joint-month-end-reconciliation) · [Fictional statement and repeat instructions](docs/accuzip-integration.md#joint-month-end-reconciliation). No customer access, trial, supplier request, spending or live changes.

- [x] Confirmed both files match byte for byte. Counted the previously recorded YLS expense once.
- [x] Both calculations held the two claims to SIM-003. The statement retained $1 pending, including on replay.
- [x] A fictional correction assigned SIM-003 to YLS. Tessaras kept T2 blocked. Both calculations returned $2 YLS, $1 Tessaras and $0 pending.
- [x] Verified 22 Tessaras month-end checks including restart, the joint comparison, all 769 YLS tests, types and lint. The historical attempts remain open.

**Recovery.** On missing, stale or conflicting evidence keep the original cases on hold. No resubmission or money movement.

**Follow-up.** See the January duplicate receipt rehearsal above.

### P0.4 / B3 / B4 · Staff reconciliation dashboard

**December 20 · Revision 2026-12-20.1 · Local dashboard checks complete.** [Combined results and limits](docs/development-history.md#staff-reconciliation-dashboard). Fictional supplier statements only. No supplier requests, trial, financial actions, pilot enrollment, production updates or changes to historical evidence.

- [x] Match the original receipt, job, owner, address count and amount against independent statement lines. Reject duplicate, missing and ineligible evidence.
- [x] Require local staff authorization for every request. Record cost decisions and holds once with a persistent audit history.
- [x] Verify the desktop and phone dashboard, search, filters, evidence and confirmation, including blocked states.
- [x] Test competing reviewers, stale data, restart and no duplicate effects. Tessaras also confirmed unresolved duplicate holds across workspaces.
- [x] YLS passed 730 tests, the build, type checks and lint. Tessaras passed 22 database checks and eight Chromium dashboard journeys. Recorded limitations and next step.

**Follow-up.** See the joint month-end rehearsal above.

**Recovery.** Reload the original review record after any uncertainty. Keep unmatched costs on hold. Do not submit another job, initiate any charge or remove prior evidence.

### P0.4 / B3 / B4 · Single-use billing reservations

**December 19 · Revision 2026-12-19.5 · Local implementation and verification complete.** [Combined results and limits](docs/development-history.md#single-use-billing-reservations). Keep provider requests, spending, trial, pilot access and deployment disabled.

- [x] Agree on common fictional reservation cases with the Tessaras main chat. Keep each app's budget and customer terms independent.
- [x] Bind the approved YLS order, owner, list, selection and estimate to one durable claim before any simulated handoff. Share B3 / B4 limits across CASS and NCOALink.
- [x] Exercise competing workers, changed inputs, partial results, lost responses, late evidence, duplicate events, restart and budget limits.
- [x] Verify both implementations against the shared cases and review each project's local test results.
- [x] Check types, lint and regressions. Update the roadmap, integration notes and development history with remaining risks.

**Follow-up.** See the active staff reconciliation dashboard entry above for the fictional statement exercise.

**Recovery.** Hold the existing reservation when the outcome is unknown. Reconcile only the original attempt. Never retry a supplier operation to obtain evidence.

### P0.4 / B3 / B4 · AccuZIP billing boundaries

**December 19 · Revision 2026-12-19.4 · Local checks complete.** [Combined results](docs/development-history.md#accuzip-billing-boundaries). Real spending authority remains zero. Keep the pilot, trial, standalone validation and supplier access closed.

- [x] Compare the nine private supplier bands with Tessaras for both endpoints and integer cents.
- [x] Check both actual calculators against the evidence across the full range, including all tier edges and overflow.
- [x] Verify YLS header counting, customer charges, fresh batch limits, reservations, reuse, download timing and uncertainty.
- [x] Compare both local download simulations across 234 fictional scenarios. Hold equality and unverified JSON eligibility.
- [x] Confirm Tessaras pricing, allowance, database and boundary results with its main chat.
- [x] Run YLS regressions and record the combined evidence and outstanding supplier terms.

**Follow-up.** The local single-use reservation work above is approved. Keep real charges, trial activation and the three historical jobs on hold.

**Recovery.** Stop on any pricing mismatch. No retries, uploads or inferred fees. The pilot rate limits stay in force independently of the supplier schedule.

### P1.1 / P0.4 · Shared PAF service · Local simulation

**December 19 · Revision 2026-12-19.3 · Phases 1–6 verified locally.** Rob approved YLS hosting and this fictional rehearsal only. No trial, spending, mail, customer access or deployment.

- [x] 1. Agreed on v1 and the fictional driver protocol with Tessaras. [Shared cases](tests/paf/fixtures.json).
- [x] 2. Five PostgreSQL groups and the first joint run passed. Confirmed one successful operator claim and scoped decisions.
- [x] 3. Checked the fictional staff dashboard on desktop and phone. Confirmed assignment, review holds, search, API denial and disabled production access.
- [x] 4. YLS simulations passed authorization, interrupted receipt, revocation across restart and B3/B4 checks independently of PAF status.
- [x] 5. Exercised both the Tessaras wire adapter and its workspace workflow through the driver. The five joint groups passed again after checkpoint changes.
- [x] 6. Verified recovery and privacy across 18 shared cases. Final suites passed 624 YLS tests and 2,358 Tessaras tests. Both builds passed with existing warnings. See [combined evidence](docs/development-history.md#shared-paf-local-rehearsal).

**Next decision.** Rob reviews the [local results and supplier gates](docs/paf-v1.md#before-any-connected-work). Keep the exchange disconnected. Reconcile provisional supplier terms and prices before considering a separate connected test.

**Recovery.** Stop the simulation on a mismatch. Leave uncertain work on hold. Keep all production and supplier paths disabled.

### Deferred · Historical payment and validation reconciliation

**December 18 · Revision 2026-12-18.2 · P0.1–P0.4 / P0.8 · Read-only review complete.** [Evidence and limits](docs/development-history.md#historical-payment-and-validation-reconciliation). Keep the pilot closed. No charges, trial, supplier requests, replays or changes to historical records.

- [x] Verified the nine local references, missing checkout and approval evidence, refund records and dispatch limits.
- [x] Refreshed exactly nine prior Stripe test references. Six captures matched. The August hold expired without capture. One test hold remained open.
- [x] Checked both YLS batches, the separate provider test, four reuses, portal history, pending invoices, receipts, YLS QuickBooks, Gmail and Drive.
- [ ] P0.1 / P0.8 · After December 19 at 10:56:38 p.m. EST, confirm the remaining test hold expired. A new read needs authorization.
- [ ] P0.1 / P0.8 · Keep one unverified owner link and the likely simulation separate. Require original evidence or an approved historical disposition.
- [ ] P0.4 / B3 / B4 · Match all three potential AccuZIP jobs to the correct account, download and statement. Retain the $3 estimate. No paid access or free testing month.

**Independent work.** Local PAF approval changes no reconciliation or spending decision.

**Next action.** Obtain the December AccuZIP activity and billing evidence for all three attempts. No outreach is authorized. Keep the [review procedure](docs/order-incident-response.md#historical-test-payments) in force.

**Recovery.** Keep incomplete matches in review. Never recreate an order, upload, download or payment to test a missing receipt.

### Legacy spreadsheet imports

**December 18 · Revision 2026-12-18.1 · P0.0c / P0.4 / G1 · Verified locally.** Standalone spreadsheet imports are paused. The separate order upload path and existing permissions remain unchanged.

- [x] Verified local YLS database metadata in a read-only transaction. Lists use `created_by`. Records reference `mailing_list_id`. Neither table has `user_id`.
- [x] Both legacy endpoints, direct job submissions and already queued work rejected unverified imports in focused tests.
- [x] Verified the separate order uploader, partial writes and owner-only reload. Passed 18 focused tests, 595 total tests, both type checks and lint.
- [x] The local build generated 112 pages. Five local API checks passed. The Supabase Edge warning remains open for hosting.
- [x] Recorded [verification and conditions for reopening](docs/development-history.md#standalone-spreadsheet-imports). Keep both list changes rolled back.

**Separate supplier follow-up.** B1 / B2 / B5 / B6 · Compare the supplier reply with the [open checks](dev-docs/redstone-requirements.md#outstanding-supplier-evidence) when available. The December 18 inbox review found only an automatic reply to the ten-question follow-up. Do not resend. Keep the pilot closed.

**Recovery.** Keep standalone imports closed. Reconcile suspect historical completions against saved rows before any retry. Do not replay jobs.

### Separate fictional Check Letter proof

**December 17 · Revision 2026-12-17.6 · P0.5 / P0.9 · Local proof verified.** Keep the primary Yellow Letter and secondary postcard regressions intact. No customer access, orders, vendor contact, financial operations, printing or deployment.

- [x] Verified one 8.5 × 11-inch fictional sheet, bottom perforation guide, windowed #10 and equal fictional Yellow Letter retail prices. Left the fold to Redstone.
- [x] Verified all four window lines and the void markings. Detected shifted positions and obscured street text independently.
- [x] [Local checks](docs/development-history.md#check-letter-window-review) passed on desktop and phone. All 592 tests, both type checks and scoped lint passed.
- [ ] B1 / B2 / B5 · Confirm the [Check Letter specifications](dev-docs/redstone-requirements.md#check-letter), marked #10 template, movement tolerances, perforation, equipment, physical insertion, actual costs, merged proof and written release.

**Pending supplier evidence.** Compare a product-specific marked template and inserted sample with the fictional proof when available. No outreach is authorized.

**Recovery.** Hold the proof if any required field fails or the template is unknown. Retain the original and replacement separately. Require manual review.

### Primary fictional Yellow Letter order

**December 17 · Revision 2026-12-17.5 · P0.5 / P0.9 · Local Yellow Letter folding instructions verified.** Keep the pilot closed, production approval manual and Kim’s rehearsal deferred.

- [x] Checked [both paper options and fold sequence](dev-docs/redstone-requirements.md#yellow-letter-quarter-fold). Start at 8.5 × 11 inches in portrait. Fold vertically to 4.25 × 11 inches, then horizontally to a nominal 4.25 × 5.5 inches.
- [x] [Fold checks](docs/development-history.md#yellow-letter-fold-sequence) passed 25 focused and 588 total tests, both type checks, ESLint and the 10-file review. Envelope preferences and holds remain unchanged.

- [x] Made the [Yellow Letter](tests/orders/README.md) the default fictional order. Verified the two-page local content proof and the instruction to fold in half twice.
- [x] Tested A6 by default, both size preferences, confirmed stockouts, unknown stock, required sizes and separate layout review.
- [x] Verified the ivory invitation label and both fallback notes in the local test checkout on desktop and phone.
- [x] Ran all six 4 x 6 checkout regressions. Verified the empty catalog and blocked printer release.
- [x] [Local verification](docs/development-history.md#yellow-letter-and-ivory-invitation-preview) passed 61 focused checks, 587 total tests, both type checks, ESLint, browser checks and the 16-file review.

### Unverified supplier requirements

- [ ] B1 / B5 · Verify supplier SKUs, actual dimensions, ivory stock, availability evidence, sizes, printable boundaries, address position, flap limits and barcode clearance.
- [ ] B1 / B2 / B5 · Confirm Redstone’s actual folding procedure, both paper stocks and physical fit in A6 and A7. Verify matching options, insertion, pricing, minimums, setup fees and postage. Obtain a matched letter and envelope proof.
- [ ] B5 / B6 · Confirm the production hold, exact proof revision, manual written release and lost-receipt recovery. Keep the matching postcard notification request open.

**Prior follow-up.** Compare Redstone’s reply and marked templates against the [open supplier checks](dev-docs/redstone-requirements.md#outstanding-supplier-evidence). Rob already sent the follow-up. Do not resend.

**Recovery.** Hold the order. Preserve the original size preference, artwork and last stock evidence. Recheck the actual envelope layout before any substitution. Never infer availability or carry approval forward.

### Prior local pilot controls

**December 17 · Revision 2026-12-17.3 · P0.4 / P0.8 / P0.9c · Local implementation verified.** Staff handoff and supplier evidence remain open. Keep the pilot closed. Do not activate the free month, spend money, send alerts, submit orders or approve production.

- [x] B3 / B4 · [Local policy](dev-docs/pilot-policy.md) includes validation with mailing. Separate fees, credits, standalone checks and paid calls stay off. Verified reuse and estimates including the header.
- [x] B4 · Simulated one new check per draft, five batches and $20 total. Verified repeat requests, conflicts, uncertainty and recovery. No spending authority.
- [x] B9 · Assigned Kim locally. Verified restricted access, holds, acknowledgment, escalation and incident notes with fictional accounts. No live delivery or account changes.
- [ ] B9 · Rob deferred Kim’s [handoff drill](docs/order-incident-response.md#backup-drill). Verify staffed hours and delivery before any pilot. Real delivery requires separate authorization.
- [x] G4 / G6 · [Verification](docs/development-history.md#local-validation-policy-and-backup-coverage) passed 79 focused and 577 total tests, both type checks, browser checks, local build and scope review. ESLint had four existing warnings and no errors. Verify the Edge warning before hosting.
- [x] P0.4 / G1 · Verified the older importer’s field mismatch against the local database. See [legacy spreadsheet imports](#legacy-spreadsheet-imports).

### Prior local shadow checks

- [x] P0.9c · Generated six fictional proofs and compared both pages with the approved artwork, mailing list and expected merge.
- [x] P0.9c / G1 · Tested administrator access with simulated accounts, stale revisions, concurrent reviews, history, missing receipts and the emergency stop.
- [x] P0.9c / P0.8 · Verified queues, recommendations, manual decisions, incident deadlines, holds, corrections and alert previews without sending anything.
- [x] P0.9c / G4 · Checked synchronized proof controls, keyboard operation, phone layout, empty states and failures in the built-in browser with fictional data.
- [x] P0.3 / P0.4 / P0.7 · Closed unverified checkout, paid validation and staff printer retries. Preserved simulated recovery and eligible reuse.
- [x] G6 · [Verification](docs/development-history.md#local-review-checks) passed 76 focused and 552 full-suite tests, ESLint, both type checks, PDF checks, the local build and scope review. The designer timeout passed on rerun. Verify the Edge warning before hosting.
- [ ] B5 · Rob already sent the ten-question follow-up. Await the matching API notification example and supplier evidence. Do not send another email.

**Secondary postcard regression.** Retain the static 4 x 6 under [Rob's confirmed requirements](dev-docs/redstone-requirements.md). [P0.9a–c](dev-docs/redstone-proof-review.md#local-exercise) use fictional comparisons and simulated decisions. Keep the P&L postage, catalog closure and payment and dispatch safeguards. The customer approves the proof before capture. Confirm capture before proof preparation. Require a separate verified written approval before production. No postcard term qualifies the letter.

- [x] P0.5 / B1 / B5 · Separated owner decisions, supplier replies, API evidence and local behavior. Recorded Rob's sent follow-up and [outstanding supplier evidence](dev-docs/redstone-requirements.md#outstanding-supplier-evidence).
- [x] P0.5 / P0.6 · Verify one sender, a separate address list and reserved mailing areas. Bind 4/1 and 4/4 to verified artwork, quote, package, notes and simulated request.
- [x] P0.0c / P0.4 / G2 · Reproduce unit-number inconsistencies. Verify exclusions, duplicate checks and changes of unit with fictional records.
- [x] P0.7 / P0.8 · Match the original package before retry or recovery. Exercise changed and uncertain submissions without provider access.
- [x] P0.9a · Compare fictional two-sided PDFs with independent merge evidence. Verify critical differences and all five grades.
- [x] P0.9b · Simulate proof receipt, approval, correction and recovery. Block unverified associations, stale decisions and duplicate communications.
- [x] P0.9 / G6 · Verified payment sequence, guards, both print options, recovery and scoped changes. [Evidence](docs/development-history.md#verification-on-december-17) includes ESLint, both type checks, 515 passing tests, the separate PDF run and local build.
- [ ] B2–B6 · Match December validation attempts against the supplier log and statement. Keep [nine historical payment records](docs/development-history.md#historical-payment-and-validation-reconciliation) out of fulfillment. Confirm costs, approval, recovery, coverage and the merged proof before a pilot.
- [ ] P0.9c / B9 · Confirm the supplier hold, identity checks, authorized data, private tenant storage, audit retention, alert delivery and backup coverage before real shadow review.
- [ ] P0.9d–e · Obtain authorization and independent manual examples for accuracy measurement. Require separate explicit approval before automation.

**Postcard follow-up.** When Redstone responds, compare the merged 4 x 6 proof with its matching API notification. Verify revision identity, hold and recovery before any supplier test. Rob retains approval decisions.

**Recovery.** Hold the original job. Preserve source files, list, payment record, request identity, revisions and communications. Reconcile any uncertain action before retry. Keep the catalog empty and both real delivery paths blocked.

### Previous local evidence

- [x] P0.5 / P0.9 · Recheck both pages of Redstone's guide and the two-sided sample. Compare trim axes, bleed, safe area and reserved spaces.
- [x] P0.5 · Reproduced large letters printing past their boxes. The designer and checkout now check the height of printed text on both faces.
- [x] P0.5 · A changed PDF with a matching stored checksum stopped simulated approval and printer release. Interrupted approval still recovered with one simulated capture.
- [x] G6 · Verified the [sample and preflight panel](docs/development-history.md#postcard-text-and-proof-verification), 32 focused tests, lint, TypeScript, 483 suite tests, 110 build pages and 11 files. The Edge warning remains.
- [ ] P0.9 · Compare Redstone's merged proof and written answers when available. Keep the pilot closed.

- [x] P0.4 / B3 · Reproduced early certification and downloads. Simulated unfinished jobs wait or time out. Explicit failures stop the request.
- [x] P0.4 / B4 · Compared all 501,498 quantity pairs. Tested unused checks, reuse, failures and refunds separately. The [fee review](docs/development-history.md#validation-fee-review-and-batch-recovery) predates Rob’s local decision to include validation.
- [x] P0.4 / P0.8 · Verified the two missing local receipts. A rollback drill checked incorrect ownership, different batches, skipped checks, reuse and resolution.
- [ ] B3 / B4 · Reconcile actual charges, statements and receipts. Confirm margin floor, usage limits and shared reservations before paid use. The header counts. No spending or trial activation approved.
- [x] P0.4 / G6 · Verified callers, 23 focused checks, lint, TypeScript, 481 full-suite tests on rerun, 110 build pages and scoped review. See [the preview timing issue and remaining limits](docs/development-history.md#validation-review-checks-and-limits).

- [x] P0.5 / P0.9 · Sent one authorized review request to Redstone. Verified the saved Standard signature, sole recipient and identical two-page PDF in Sent.
- [x] P0.5 / P0.9 · Verified Redstone's December 15 forward contained the original PDF. It supplied no merged proof or answers.
- [x] P0.5 · Marquis accepted the submitted sample geometry and specified non-gloss 100# dull cover 4/1 for that sample. A merged proof and production acceptance remain open.
- [x] P0.4 · Reproduced tied address results at both history limits. All 13 focused tests passed with the existing row budget.
- [x] P0.8 · Verified ten shipment and delivery date cases in a local rollback drill. An existing dispatch warning suppresses a redundant timeline warning.
- [x] P0.8 · Missing and tied dispatches now trigger review. A corrected shipment clears the linked campaign warning. The [rollback drill](docs/development-history.md#address-reuse-and-shipment-review) left no stored changes.
- [x] G6 · Checked both validation paths and report consumers. ESLint, full TypeScript, three test files and all 472 tests passed. The build generated 110 pages with the existing Edge warning. Verified the local database and scoped changes. See [current evidence and recovery](docs/development-history.md#address-reuse-and-shipment-review).

- [x] G6 · Verify the local API health and payment schema on 42440. The prior build still had 17 files referencing 62440. Rebuild before relying on browser results.
- [x] P0.3 / G4 · Cancellations before and after a proof, failed orders and conflicting payment records now direct customers to the correct review step.
- [x] P0.7 / G4 · Withhold shipment claims when the assignment, order, timing or tracking disagree. Checked 61 orders in two authenticated accounts. Removed the temporary stack.
- [x] G3 / G4 · Used only the built-in Codex browser. Checked phone and desktop views, keyboard selection, contrast, empty and mapped states. See [local verification](docs/development-history.md#customer-recovery-and-browser-verification).
- [x] G6 · Both local production builds generated 110 pages. The last 222 browser files had 17 references to 42440 and none to 62440. The Edge warning remains.
- [x] G4 · Reproduced 643 pixels of content on a 375-pixel order history page. Rebuilt and verified the signed-in page at both widths. Only the table scrolls horizontally.

- [x] P0.1 / G6 · Confirm the 41 installed migrations. Record list policies and triggers before installation.
- [x] G6 · Only 20261215190229 was installed. Confirmed both list changes remain absent. Policies, grants, triggers, RLS and record counts matched.
- [x] G6 · Verify the installed schema and regenerate database types. Three charge fields were added. Preserved all application aliases.
- [x] P0.0c · Hide incomplete lists. Two signed-in users and a fresh session verified ownership and all 501 XLSX rows across six pages on a disposable copy of the schema.
- [x] P0.5 / P0.9 · Compare the Redstone template with earlier PDF proofs. Verify crop marks, bleed, copy, mailing areas and sheet size. Block stale approvals.
- [x] P0.1–P0.3 / P0.8 · Test interrupted checkout against the installed schema. Rollback left no synthetic rows. Twelve rounds of conflicting requests passed on the isolated copy.
- [x] G3 / G4 · Verified the actual preflight panel and sample table at 375 and 1280 pixels with synthetic data.
- [x] G6 · Full TypeScript, five test files and all 468 tests passed. Lint found two existing warnings and no errors. Verified the build, unchanged permission checks and scoped diff. See [evidence and recovery](docs/development-history.md#customer-recovery-and-browser-verification).

### Previous local payment checks

- [x] P0.1 / P0.8 · Compare nine references with the previous test account. Six test captures, one cancellation, one open test hold and one missing reference. No further Stripe access authorized.
- [x] P0.1–P0.3 · All nine local records failed payment and print checks without a provider request. Keep the verified YellowLetterShop configuration active.
- [x] P0.1–P0.3 · Simulated approval, release, refund, event recovery and printing checks now reject missing or conflicting charge evidence.
- [x] P0.1–P0.3 · Store the original charge and deadline together. The isolated rehearsal passed all 44 migrations and 15 SQL assertions. Verified rollback of the last three migrations.
- [x] G6 · All 456 tests, the full application type check, six test file type checks and changed-file lint passed.
- [x] G6 · The local build generated 110 pages. The Edge warning remains. Checked 234 browser files and the 18 changed files. No Stripe server key pattern found.

### Earlier Phase 0 checks and open items

- [x] P0.1 · [Both app keys verified](docs/development-history.md#yellowlettershop-test-connection). The server matched YellowLetterShop. The browser key retrieved the same test SetupIntent. Stripe confirmed cancellation.
- [x] G1–G2 / G6 · [Empty database rehearsal](docs/development-history.md#isolated-database-rehearsal) passed all 43 migrations and 14 SQL assertion files. Both proposed protections rolled back. Stored policies remain unchanged.
- [x] P0.0c / G2 · Verify required mappings and saved counts before publishing. Check two users and failed batches. The simulated reload and [local 501-row test](docs/development-history.md#upload-visibility-and-payment-deadlines) passed.
- [x] P0.8 · The [incident drill](docs/development-history.md#upload-visibility-and-payment-deadlines) caught conflicting hold deadlines. Verify approval internally before contacting anyone. The local transaction rolled back.
- [x] G6 · 28 focused tests and all 454 tests passed. Full application and changed-test type checks passed. ESLint reported eight existing warnings and zero errors.
- [x] G6 · The local rebuild generated 110 pages. Reviewed the changes and checked 234 browser files. The new publishable key appeared once. No old publishable key or checked server key appeared. The Edge warning remains.
- [x] G4 / G6 · Verified the signed-in API on the disposable stack. Both saved local YLS URLs now use the approved 42440 port. Next reached local authentication and the installed payment schema. The CLI configuration still uses 62440.

- [x] P0.0c / G2 · Reproduce and correct loss of leading zeros in formatted XLSX cells. Check preview, save requests and recipient mapping. Verify two synthetic rows in a separate local rollback test.
- [x] P0.0c / G2 · Check invalid worksheets, failed and partial saves, ZIP+4, text, blanks and units. [All 450 tests, lint and both type checks passed](docs/development-history.md#excel-address-import).
- [x] P0.0c / G6 · The local production build passed after the Excel reader change. All four rendered sample rows matched the expected values.
- [x] P0.0c / G4 · Desktop and phone component checks passed in the native browser. A separate API check verified saved upload reload after a fresh sign-in. The complete browser journey remains open.

- [x] P0.1–P0.3 / P0.8 · Confirm Rob’s YellowLetterShop account ending in `ijLY`. Check the nine distinct references in Stripe test mode. None matched.
- [x] P0.1–P0.3 / P0.8 · Check only the five unknown-mode references in live mode with Rob’s approval. None matched. The separate local server key check found an account mismatch.
- [x] P0.1–P0.3 / P0.8 · The linked expired authorization explains the canceled hold discrepancy. See the [remaining exceptions](docs/development-history.md#stripe-test-findings) before any separately authorized action.

- [x] P0.0b · Use the 250-piece postcard minimum in the form, estimates and checkout. All four postcard sizes and both letter formats passed the focused tests.
- [x] P0.0c / G1–G2 · Verify campaign link labels, saved list boundaries and opt-out protection. Both SQL tests passed in one local transaction. Confirmed rollback.
- [x] P0.0c · The [501-row signed-in upload](docs/development-history.md#local-payment-installation-and-printer-template) reloaded in a new session. Earlier rollback drills checked list access and exclusions.
- [ ] G1–G2 · Both list changes remain rolled back. Keep separate list-manager creation and editing unavailable. Confirm permissions, retention and deletion policy before the remaining role and hosted checks.
- [x] P0.1–P0.3 · Verify local payment matching and recovery. Block changed charges and unresolved holds. Require proof approval and confirmed capture before print.
- [x] P0.4 · Verify validation reuse, stale data and interrupted receipts. Fresh single-address requests remain blocked.
- [x] P0.5–P0.7 · Check synthetic package, print instructions, file integrity, lost replies and staff recovery. No supplier acceptance inferred.
- [x] P0.8 · Run the local exception drill and record Rob's response times. The report sends no alerts.
- [ ] P0.8 · Reconcile historical cases, confirm backup coverage and verify real alert delivery and recovery before a pilot.
- [x] P0.9 / G3–G6 · Verify both preview test files together in each order. All 445 tests, the full type check and changed-file lint passed. See [local evidence and recovery steps](docs/development-history.md#phase-0-order-readiness).
- [x] G6 · The final local production build generated 110 pages. Supabase Realtime still warns about a Node API in Edge.
- [ ] G4–G7 · Verify the complete signed-in journey, hosting, capacity, Edge behavior, restore and operational recovery before release.
- [ ] Obtain supplier evidence, owner policies and separate authorization for each external rehearsal. Verify acceptance and delivery before any release decision.

### Prior local qualification

**Local simulations passed · Supplier and launch checks open.** The owner selected 4×6 for local testing. Keep the catalog closed. See the [test record](docs/development-history.md#postcard-4x6-local-qualification) and [roadmap decisions](ylsbrain/knowledge/roadmap.md#decision-register).

**P0.9 / P0.0b · December 15 · Local price checks passed.** See [pricing evidence and recovery](docs/development-history.md#catalog-and-checkout-prices). Hosted rates and product approvals remain open.

- [x] Reproduce two price reads for one quote. Check the selected variant when a size has multiple finishes.
- [x] Use one set of active rates per check. Skip unavailable blank-design choices. Reject missing or invalid prices.
- [x] Verify that price and product changes require a new approval before payment. Keep the catalog closed.
- [x] Run focused tests, changed-file lint, full type checks, the test suite and build. All 400 tests passed. The local build generated 110 pages.
- [x] Reconcile postcard postage at 199, 200, 249 and 250 pieces in the mailing form and on the server.

**P0.9 / B1, B2, B5 · December 15 · Local costs and mailing layout**

- [x] Verify the owner’s non-gloss decision, exact P&L inputs and published tiers.
- [x] Compare supplier PDF boxes and address placement. Exclude other sizes and duplicate proofs.
- [x] The owner reviewed and sent the supplier request. A later December 15 reply included the templates and stock description.
- [x] Check local print, postage and contribution calculations at tier boundaries. Leave customer billing unchanged.
- [x] Protect the centered delivery address, sender, postage and barcode in the local candidate. Check both PDF faces.
- [x] Run local regressions and record [evidence, exceptions and recovery](docs/development-history.md#postcard-costs-and-mailing-layout). All 398 tests, type checks, changed-file lint and build passed.

**P0.9 / G4 · Interrupted submission and proof review · Verified locally.** See [recovery evidence](docs/development-history.md#interrupted-submission-and-proof-review).

- [x] Verify the running YLS Docker project and API/database ports (42440/42441).
- [x] Reproduce a lost submission reply. Test recovery from the original draft without a second payment or order.
- [x] Match the signed-in owner, draft, payment attempt and order. Stop on conflicting evidence.
- [x] Verify a synthetic 4×6 proof, reload and recovery in the browser. Keep providers disabled.
- [x] Run regression checks and record the limits and recovery steps. Leave B1, B2 and supplier acceptance open.

**Qualification and remaining decisions**

- [x] Check local rates and vendor configuration. Keep product approval separate from local qualification.
- [x] Verify the two-sided 6-inch wide, 4-inch high PDF, trim, bleed, static content and reserved mailing space.
- [x] Exercise manual, upload, saved list, exclusions, quote, approval, rejection, retry and refund. Verify outgoing data offline.
- [x] Run regression tests, lint, type checks and build. Record limitations, recovery and next review.
- [ ] Confirm the supplier order codes, merged artwork, quantity limits, costs and remaining payment rules. The owner chose non-gloss and P&L postage.
- [ ] Rehearse the complete signed-in journey through payment after product and rate approval. Test a lost reply during actual browser submission. The local browser checks began with a simulated hold. The network interruption used isolated tests.
- [ ] Get separate approval before printer contact, spending or any external rehearsal. Verify a matching accepted job, customer notices and recovery before release.

**Supplier follow-up.** [Rob's requirements and supplier evidence](dev-docs/redstone-requirements.md) supersede the December 15 working assumptions. Keep B1, B2, B5, the customer rehearsal and release open. Preserve previous holds.

### Prior P0.1–P0.3 evidence and continuing holds

- [x] Check local order and payment totals. Identify missing payment and printer evidence without calling a provider.
- [x] Bind one payment attempt to each owner, draft and quote. Test duplicate requests, a failed insert and a lost capture reply with local substitutes.
- [x] Check artwork, price, recipients, exclusions and approval before authorization and capture. Stop when the proof, count or rights change.
- [x] Verify local refund reservations, balance limits and concurrent updates. Retain unresolved webhook receipts and test replay.
- [x] Recheck recipients after staging on the shared printer path. Test missing legacy evidence, changed recipients and repeated exclusion checks locally.
- [x] Verify canceled orders without proofs cannot capture. Exercise stale draft and proof recovery.
- [x] Record local checks and limits in development history. Keep the production and supplier checks open.
- [ ] Reconcile prior references before any retry. Stripe confirmed test mode for all five rows without a mode and three of four test-marked captures. Six local captures lack recorded printer acceptance.
- [ ] Prove the customer and staff recovery paths against the approved product. Include interrupted authorization, challenge, decline, expiry, disputes and partial refunds.
- [x] Record the owner’s decision to approve the proof before capture and confirm capture before printer release. Review validation fees and credits before any pilot.
- [x] Assign Rob Speciale as primary responder. Pause affected work immediately. Acknowledge urgent issues within 15 minutes and escalate unresolved issues at 30 minutes. Respond to routine delays within four business hours.
- [x] Close proof approval and new captures four hours before hold expiry. Verify the exact boundary and automatic dialog closure. Allow rejection of an eligible hold.
- [ ] Confirm backup coverage before opening the pilot. Test timely release, notifications, dispute resolution and fresh consent after changes.
- [ ] Verify the managed service setup, additional permission and list histories, and remaining G1–G7 checks before release.

**Prior payment follow-up.** Review the exceptions from `scripts/order-review.sql` with the owner. Match each to the original environment and provider evidence before changing anything. Keep unmatched items in review. Confirm B1, B2, B5 and B6 before approving customer orders.

**Recovery.** Pause checkout, handoff and all production decisions. Preserve proofs, attempts, original list, payment evidence and decision history. Reconcile each reference with the supplier. Never retry an uncertain order, approval or denial. Require a new quote, proof and consent for changed customer content.

**Limits.** Rob approved five live reads, local test key replacement, one empty test SetupIntent with cancellation and nine previous-account test reads. These checks are complete. Use local simulations for further development. No further account access, provider writes, spending, printer contact, production changes or release without approval. The owner authorized one local commit of the four development documents. Keep code changes uncommitted. Any further Git action requires separate approval. No Tessaras changes.

### Remaining work in roadmap order

1. **P0.0b–c and G1–G4.** Confirm actual rates and print support. Check account isolation, imports, list history and saved designs. The default now waits for the first approved format.
2. **P0.4–P0.7 and remaining P0.3.** Verify batch and reuse costs, private proof delivery, final production files, exclusions on every retry, actual supplier acceptance and recovery. Verify that deleted or reimported data cannot undo exclusions.
3. **P0.8–P0.9 and G5–G7.** Confirm backup coverage. Test alert delivery, recovery and a complete pilot before release.

Retain the [six original checks](ylsbrain/knowledge/roadmap.md#original-open-checks). B3 excludes new single-address checks. Keep genuine batches, eligible reuse and verified one-piece orders in the regression suite. Batch access, fees and limits remain open.
