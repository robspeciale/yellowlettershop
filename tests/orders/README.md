# Local order rehearsal

**P0.5 / P0.9 · Revision 2026-12-17.6 · Fictional data only**

Rob selected the Yellow Letter as the primary local sample because it is the best seller.
Use one fictional recipient and one windowless ivory invitation envelope.
These are local business requirements. No supplier setting, stock, price or release has been verified by this exercise.

## Rehearse private previews in the browser

Use a free port 3010, the installed dependencies and a local Next build with the cached Inter font subsets. Use Node 22.13 or later. Keep development servers stopped while rebuilding. The runner uses a dedicated loopback address, a child process with fictional settings, and in-memory accounts. It needs no Docker stack, provider keys, public URLs or email. If the existing cache is unavailable, leave the browser check pending.

```powershell
npm.cmd run test:single -- "Fictional preview browser service"
node tests/orders/preview-loopback-run.mjs --check-fonts
node tests/orders/preview-loopback-run.mjs --build
node tests/orders/preview-loopback-run.mjs --serve
```

1. Verify the printed origin is `http://127.0.0.37:3010`. Open `/__preview/start`. Stop if the browser reports an existing session. Use only the two example identities and disposable form value on the menu. Never save them in a password manager.
2. Choose the first designer. Use the normal sign-in form. Inspect both sides of the sample and change the recipient. In a second tab on the same origin open `/__preview/menu` and the same customer's checkout. Before viewing the second page, confirm the design and terms controls stay locked. Check both pages. Any confirmation is confined to a fictional memory record.
3. Use the header to sign out in another tab. Return to each open preview. Check that no prior name, address, PDF canvas or dialog remains. Sign in with the second example. Use Back and Forward on the first customer's routes. Verify withheld access and check that both previews work for the second account. Repeat on a narrow viewport. Never enter card details.
4. Search by address and then by a value that does not match either recipient. Confirm that the sample loses the old address. The local server permits only the four public homepage font definitions and the normal application assets alongside the simulated routes.
5. Inspect the browser console and type `report` into the server terminal for request counts. Review expected conflicts and denied requests. Sign out, visit `/__preview/end`, close only the exercise tabs and type `stop`. Confirm the server closed. Before any normal work rebuild with the intended local configuration.

The launcher reads environment files to identify settings to override. It does not print or reuse account values. It uses cached font files and offline npm settings. Run the build in a network-restricted development shell. The local request handler and browser policy apply only to the running rehearsal. If shell isolation prevents the in-app browser from reaching the server, use an approved loopback-only launch of the same runner. Do not change firewall settings or bind to other network interfaces.

This exercise uses the real pages, authentication UI, session library, PDF renderer and checkout PDF read handler. Sign-in responses, profile records, address checks, recipients, draft data, sample artwork, PDF generation, approval and card lists are simulations. It cannot verify live authentication, production storage, address deliverability, postage, supplier proof acceptance or payment. Never run the rehearsal as a deployed service.

## Verify the checkout owner

Start with synthetic accounts and an offline payment double. The fixtures run in fresh processes. Skip all provider dashboards and local credentials.

```powershell
node -r ./tests/setup/register.js tests/orders/draft-visit.fixture.tsx
node -r ./tests/setup/register.js tests/orders/checkout-owner.fixture.ts
node -r ./tests/setup/register.js tests/payments/payment-route.fixture.ts
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts approve
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts upload
```

1. Delay the login event. Change the account while a draft saves, a response body loads, the customer chooses a card or a confirmation challenge runs. Reject a changed viewer, wrong payment reference and missing confirmation. Never forward an interrupted response into the next step.
2. Keep the login fixed and change only the linked billing customer during lookup, setup or the final review. Repeat with the wrong customer, payment mode and card. Check the server before each new operation. Keep a mismatched original intent on hold on every retry. Reuse the same ID only when its receipt and current approval agree. A new submission must match the card returned by the payment service. Recover an already linked order from its original evidence.
3. Interrupt before an operation, then separately after a mock result. Preserve completed references. Require reconciliation when completion is uncertain. Leave capture, printer release and all external calls disabled.
4. Lose a saved-card refresh or omit the new card. Require a fresh list and an exact match before selecting it. A retry must fetch the list without another setup request.
5. Run the standalone PostgreSQL checkout recovery and concurrency rehearsals below only in disposable clusters with the stated prerequisites. Keep the two list permission migrations rolled back and all pending schema changes off the regular databases.

## Verify a designer recipient

Use synthetic rows only. The optional text checks use the project's PDF.js dependency in a fresh Node 22.13 or newer process. They read only the generated PDF from memory.

```powershell
npm.cmd run test:single -- "Private designer sample|Private validation result review|Designer print preview"
node -r ./tests/setup/register.js tests/designer/sample-recipient.fixture.ts --check-text
node -r ./tests/setup/register.js tests/orders/validation-review.fixture.ts --check-text
```

1. Start with an active owned mailing list. Check a later page, a second account, inactive and licensed sources, partial results, exclusions and a list that changes during the read. Keep personal search terms out of query strings. Return only display fields and a reference.
2. For a linked mailing, check the reviewed source, validated job, exclusions, selected deliverable, owner, sender and saved revision. Reject a mismatch or pending checkout. Never fall back to an unrelated list. Only the simulated validation fixture can supply the test receipt.
3. Render both pages from current server values. Verify the name and street, then retry with private artwork. Check the proof ID, owner, sender, reference, exact bytes and original 30-minute deadline on reopen. Alter or remove the evidence and change a source after upload or during download. No PDF may be returned while the selection is invalid.
4. In the mounted picker change orders, search while a response is pending, retry an incomplete response and return focus after a change. Keep the list selector available after a hold. Verify an explicit new selection is required and that stale results cannot replace it or leave an old proof visible.

A designer sample demonstrates layout. It cannot substitute for the separately reviewed checkout PDF. Reopen the current mailing if a selection changes. Do not start new validation, change storage permissions or remove prior files to run this test.

## Verify the checkout reservation

Use fictional inputs only. The database drills need PostgreSQL 17 on PATH. Each creates its own temporary cluster. The competing-session test uses loopback. The standalone test uses no network listener.

```powershell
npm.cmd run test:single -- "Pending checkout snapshot"
node tests/orders/checkout-concurrency.mjs
.\tests\orders\checkout-recovery.ps1 -Standalone
```

1. Verify the reviewed owner, draft and exact revision, sample ID, PDF digest, approval time, expiry, price and quote. A new reservation must identify the current approved sample. No payment reference or approval token can substitute for those checks.
2. Exercise both write orders and a rollback in each direction. Confirm actual database blocking. A winning edit prevents a stale reservation. A winning reservation blocks a late save and a replacement sample. A repeated insert retains the original attempt.
3. Interrupt draft closure after association, then interrupt its acknowledgment. The pending references must survive either gap. Retry submission for the original order. Verify only the exact submitted revision clears the references. Verify a read leaves recovery untouched.
4. Test a legacy order with no stored sample reference inside a savepoint. Recover only with the original, complete evidence. Reject a changed sample, edited draft or foreign owner. Repeated recovery must preserve one order, association and payment. Roll back this branch.
5. Restart the isolated databases. Check all eleven concurrent outcomes. The separate route rehearsal must roll back its fixture and show seven empty tables. Neither test authorizes a financial action.

The migration is a local proposal. Keep an unresolved attempt on hold and preserve its evidence. Review the original provider record before making a new attempt. A missing migration blocks fresh checkout. Do not infer a receipt for an older row or run this SQL against an existing database. These references cover revision-changing saves through the application. The current draft digest and access checks are still required.

## Verify interrupted draft saves

Use a temporary fictional customer and a simulated owner-scoped database transport. Keep payment, printer and validation services disconnected.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 tests/orders/draft-save.test.ts tests/orders/draft-visit.test.ts tests/designer/design-routes.test.ts tests/orders/preview-session.test.ts
.\tests\orders\checkout-recovery.ps1 -Standalone
```

- Queue two edits before the first save completes. Drop the response after commit. Verify one insert, an exact read and one update to that ID. Reload the order from the original link. Confirm the second edit.
- Lose a request before commit, then interrupt its lookup. Keep the draft in view and block automatic writes. An explicit retry must check the original ID first. If it is absent, reuse that ID. Preserve an earlier confirmed update when the next response is lost.
- Reorder JSON object keys and then change a step, row, order or revision. Only an exact copy with the correct ID and a new revision can reconcile an uncertain update. Reject a competing edit, stale clock, expired draft, submitted order or checkout hold. Sign out during recovery.
- Switch to a saved order before the first one-second save. Interrupt the original insert or its reply and its lookup. Return to the first order, select Save draft, then reload. Keep the second link untouched until the user returns. A checkout reservation must withhold editable state even before its first provider reference.
- Use the Back button and Open Designer while another edit is pending. Verify one navigation at most, with no lost later edits. Never leave after an unconfirmed save. Keep customer details out of the URL and browser history.

The address can identify a pending save. It does not guarantee that an interrupted request reached the database. After a reload, only committed edits are recoverable.

## Verify saved status and recipient privacy

The validation fixture replaces Auth and the database transport. Only fictional names and addresses enter these checks. A rate mode in a fixture selects a code path. No paid API, trial or supplier is used.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 tests/orders/validation-review.test.ts tests/orders/wizard-validation.test.ts tests/orders/upload-list-route.test.ts tests/orders/preview-session.test.ts tests/designer/recipient-route.test.ts
```

1. Read a completed job and the current list again after checking exclusions. Expect reconciled totals. For unfinished jobs, expect only an instruction to review the original job. Reject expired, reordered, incomplete, suppressed, foreign and superseded jobs. Leave the original job and receipt untouched on errors.
2. Open an old full report link with a fictional signed-in owner. Expect 410 and directions to the draft. The response must be identical for every job and read no rows. Review rejected addresses separately in the order. No accepted recipient, provider diagnostic, email address or phone number belongs in the status or report response.
3. Compare accepted order recipients, corrected delivery details and the complete rejected subset. Change the saved source or the current exclusion during review. Check a delayed response and a failed read. Never start a new job from a lookup.
4. Try another viewer and a signed-out request on both list entry routes. Expect private, uncached errors and no data access. In the wizard, simulate an account change while a read or save is pending.
5. Keep a blocked review alongside an older completed ID. Test the same and a different job. The quote, payment reservation and stored order check must stop before any new provider operation.

These are local route and component checks. Confirm database policy, actual customer access, retention and supplier behavior separately.

## Verify order link and interrupted checkout recovery

Use the private component fixture and the network-disabled 4 x 6 checkout. They use fictional owners, lists, proof decisions and payment evidence. Leave all real customer and supplier systems closed.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 tests/orders/draft-visit.test.ts tests/orders/checkout-owner.test.ts tests/orders/submission.test.ts tests/orders/checkout-attempt.test.ts tests/orders/checkout-link.test.ts
& .\tests\orders\checkout-recovery.ps1 -Standalone
```

- Change the search parameters on the mounted order page. Check simulated Back and Forward, separate saved drafts, the legacy spelling, an empty or repeated ID, a conflicting reply, a submitted order and an old response that arrives last. Hide the former order while waiting. A changed account must close the private session.
- Save a new order twice while the first request waits. The second save must target the confirmed ID and revision, preserve newer edits and leave the wizard mounted. Start a switch during the autosave delay and require the original save to finish. Switch away before confirmation. The reply must never overwrite the new destination. On a conflict, keep unsaved changes available on return.
- Interrupt the intent, authorization, challenge, submission and lost-receipt lookup, including a URL change before the page renders. Keep the original payment locked for lookup. A completed submission must recover the submitted order without opening it over the new draft or sending another payment request. Check a lost order link using the actual draft route.
- Change the owner, order reference, draft reference, quote, amount, charge and deadline one at a time. An absent order with unresolved payment evidence must return a private error without editable draft data. A matching order can return only its ID. A draft with no payment evidence remains editable. Restore the attempt alone to before the payment. A surviving order for the same account and draft must prevent a replacement checkout.
- Use only `-Standalone` for this offline SQL exercise. The PostgreSQL 17 fixture creates a disposable cluster with no listener, runs the two fictional scenarios and rolls back. Confirm the original order blocked another attempt. Check that all seven tables are empty after restart and the disposable cluster was removed.
- Native browser cache behavior, physical devices, hosted database behavior and the actual payment processor still need separate verification.

## Verify wizard validation recovery

Run this check with the fictional transport. The component fixture uses the actual wizard, private session, address step and rejection panel in JSDOM. Checkout uses simulated cards and interruptions.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 tests/orders/wizard-validation.test.ts tests/orders/wizard-state.test.ts tests/orders/checkout-owner.test.ts tests/orders/validation-review.test.ts
```

- Confirm the same account, mapped data, list version, job ID, counts, validation mode and timestamp. Reject a future result and the exact 24-hour boundary. Check stale legacy IDs and a saved preference that previously skipped validation. Zero deliverable recipients must still allow issue review.
- Interrupt the summary and issue reads after the upload. Save while waiting and after failure, then reopen. The held receipt can only request a review. Check that one upload suffices. Do not infer a successful job from a missing response. Clear pending evidence when changing list or mapping.
- Check 21 fictional rejections across two pages, original positions and apartments, a wrong page, wrong job, wrong recipient and reordered reply. Continue must wait during a read. Close the panel or change accounts, then deliver a delayed reply. It must not restore any details.
- Expire the mailing evidence during an intent and again after a simulated hold starts. The former must return to validation. The latter must keep the original payment locked for lookup. Neither may submit an order. Verify the preview itself had time remaining.
- Native browser sign-in, layout, assistive technology and network behavior still require separate observation. Keep the trial and customer pilot closed.

## Verify saved validation results

Run the actual local route with the test transport and the fictional job fixtures. The review endpoint accepts a POST body so an address list does not appear in the URL. It only reads existing evidence.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 tests/orders/validation-review.test.ts tests/orders/validation-exclusions.test.ts tests/orders/validation-route.test.ts
```

- Start with a valid manual selection. Verify one summary without recipients and a separate list of rejected addresses. A warning on an accepted row must not include that row. A rejected address with no message still belongs in the issue list. Do not return raw diagnostics, contact data or owner IDs.
- Use 41 fictional rejected rows. Check pages with 20, 20 and one record. Revisit page two, then change the final apartment and request page one. Reject stale or incomplete evidence. Keep the original row numbers.
- Check the authenticated owner, optional viewer, mapping, original selection, validation mode, exact 24-hour cutoff, prior single-address evidence, unresolved receipts and current exclusions. Repeat with reordered stored object keys, a revoked list and an interrupted read. Only a successful current check may return details.
- Require private, no-store responses. Expect no external request or database write, including after a retry. A verified response alone grants no permission to buy data, pay for validation or mail.

## Verify mailing exclusions

Use only the fictional lists, database responses and simulated validation in these tests.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 tests/orders/validation-exclusions.test.ts tests/orders/validation-route.test.ts tests/orders/recipient-check.test.ts
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts upload
```

- Start with manual, uploaded and saved selections. A prior opt-out, returned letter, uncertain status, changed address with the same ID or another ID at the same destination must stop the check. Keep distinct apartment numbers separate. Test a record on an archived list after 500 earlier rows.
- Inspect the local Supabase client’s request. Every page must request only the current owner and contain the expected parent. Hold a missing row, repeated row, inconsistent total, failed second page or unexpected owner. The recipient’s street, ZIP and contact details must stay out of the query string and error.
- Reuse a recent result only if the original and standardized destinations pass. Add an opt-out or interrupt the exclusion read during completion of a new or recovered check. The result must be withheld. Preserve the original receipt and do not resubmit.
- Exercise the same exclusions on the way to checkout and during a retry. Use synthetic records only. A page scan is not a transaction across concurrent changes. Repeat the current eligibility check before any later use.

## Verify QR proof content

Use the installed Node runtime and Poppler. This exercise stays in memory and never opens a destination. Work with the fictional editor and the two private proof handlers.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 tests/designer/qr-layout.test.ts tests/designer/image-review.test.ts tests/designer/pdf-renderer.test.ts
node tests/designer/qr-raster.mjs
node tests/designer/table-raster.mjs
```

- Read the displayed SVG pixels before and after editing, including a locked control, reloading saved values and preserving line breaks. Blank text, unresolved fields, high density and faint colors must remove the earlier symbol. Inspect focus, keyboard editing, small screens, color controls and the print warning again in a native browser.
- Read back both sides of a rasterized 6 x 9 proof at 300 dpi with known positions. Check four rotations, a wide frame, a tall frame, literal line endings, accents, a fictional URL and a merged name. Break a finder, format copy and border in the controls. The small reader covers byte mode, level M and versions 1–3. It does not correct errors or find a code on an arbitrary page.
- Check the full square and four blank modules per side. Reject overflow, a later cover, a rotated stroke extending into the border, a stamp or reserved mailing area. Confirm a layer underneath or on the other side does not obscure a code. An invalid preview must create no stored file, approval or receipt.
- Independently compare the printer files against printed controls and scans before approving any QR product. The contrast and three-pixel minimum per module are local review rules only. The 4 x 6 print restriction and customer holds stay in place.

## Verify upload revisions

Use installed Node and PostgreSQL 17 tools at the repository root. The database test creates a separate cluster on a loopback port. It verifies the cluster identity, data directory and version before writing fixtures, then removes only its temporary cluster. Do not supply a connection string or run the migration on an existing stack.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 "tests/lib/orders/*upload*.test.ts" "tests/orders/upload*.test.ts" tests/orders/list-visibility.test.ts tests/orders/validation-route.test.ts
node tests/orders/pending-uploads.mjs
```

- Change one of 501 fictional recipients without changing the number of active records. Try the ZIP, apartment, an extra field, a repeated position and an exclusion. Neither list picker nor validation should accept a pending upload. A restored active flag paired with a pending marker must also hold. Preserve a partial write. Only the original empty, unchanged list can be discarded after a failed first insert.
- Interrupt the reply after publication. Retry the same file and mapping. Confirm one list and one set of records. Replace the file while saving, change the answer, switch teams and cancel during parsing. Confirm the editor never advances on the earlier reply. A fresh selection has its own attempt, so check saved lists after closing the editor.
- Race list activation against an address edit and against membership suspension in PostgreSQL. Restart between an interrupted save and a corrected one. Expect the old version to stay blocked, one corrected winner and no loss of subsequent edits. Compare grants and policy state in the disposable model. Test the full installed policies, membership and PostgREST behavior separately before rollout.
- Run `node tests/migrations/yls-runner.mjs` with its simulated history. Check that both the shared reservation file and the new upload revision file remain deferred. The normal profile selection stays first. This local inventory must never enable hosted updates.

## Verify complete proof tables

From the YLS repository root, run the fictional tests and the local raster comparison. Use installed dependencies and a local installation of Poppler. No customer or printer files are required.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 "tests/designer/table*.test.ts" tests/designer/text-layout.test.ts tests/designer/image-review.test.ts tests/designer/pdf-renderer.test.ts
node tests/designer/table-raster.mjs
```

- Try a short first row followed by two cells in the second row. A missing cell, missing field, extra value, unreadable glyph or oversized replacement must withhold the entire file. A deliberate empty string remains a valid cell. Check both sides and both preview routes. No stored file or approval sample should result from a rejected draft.
- Check equal columns, multiline values, header shading, text weight, and the partially transparent grid in the final PDF. Compare cells against their expected positions independently. Compare the faded header and body on a black backdrop at 400 dpi. A later covering layer must require correction even if text can still be extracted. Rotate clear tables toward the trim edge, postage and mailing areas. Preserve the separate static 4 x 6 product restriction.
- In the simulated editor, use Enter and a double-click. Check focus, Escape, literal text, keyboard edits, history, locked content and a reopened document. Return focus to a cell with Escape. Delete and arrow keys there must leave a different selected layer unchanged. For a damaged source, restore an earlier complete version or replace the table before retrying.
- Repeat on desktop and phone with the selected browser, assistive technology and approved print samples before release. Local file checks cannot establish physical print or scanner behavior.

## Verify shared request limits

Use fictional accounts and isolated services from the repository root. Keep the YLS database disconnected. The last command requires the locally installed PostgreSQL 17 tools. It starts its own disposable cluster and checks its removal.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 "tests/lib/rate-limit/*.test.ts" "tests/orders/validation-budget.test.ts"
node tests/lib/rate-limit/shared-counter.mjs
```

- Run four independent writers behind a PostgreSQL lock. Check counts one through four, exactly two admitted requests, separate owners and operations, and persistence after restart. Recheck the new window with a different identity. A lost counter reply still consumes a request.
- Use the local request fixture to withhold transfer on invalid identity, missing settings, an interrupted count, timeout or a malformed result. A correct retry within the limit saves one file. Full quota must return 429 without using the body. Do not expose counters, account references or provider details.
- Run two fresh ledger races with independent worker processes. First compete for the last 400 simulated cents, then the last job slot. Only the original claim may proceed after interruption. Settlement and another race must leave one acceptance. Inspect any uncertain claim before further action.
- Local admission and budget checks do not authorize hosted permissions or actual validation. Keep transfer routes closed. Use separate evidence for deployment, cross-host coordination, approved limits, expiry policy and sustained traffic.

## Verify text and personalization in proofs

Use the local fictional cases from the YLS repository root. Node 22.13 or later is required for the PDF.js comparison. The two raster checks also require an existing local `pdftoppm` installation. No recipient list, supplier file, service credentials or network access are needed.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 tests/designer/text-layout.test.ts tests/designer/preflight-rules.test.ts tests/designer/pdf-renderer.test.ts tests/designer/image-review.test.ts tests/designer/preview-modal.test.ts tests/orders/preview-session.test.ts
node tests/designer/font-bounds.mjs
node tests/designer/text-layout-raster.mjs
node tests/fulfillment/personalized-pages.mjs
```

- Verify all three alignments, rotation around the frame center, literal paragraph breaks, empty lines, formatting and overhanging characters. Compare 2,592 visible glyphs across the twelve PDF faces with the saved local allowances. If the viewer changes, inspect any failure before changing the allowances.
- Preview both sides of the fictional Yellow Letter. Check a long merged name, an unavailable field, an accented name and an unsupported character. A missing property field must never take the mailing street. Recheck the template text and field choice separately. The default letter still explicitly uses the mailing address.
- Check the simulated React editor and the multiline inspector. Keep literal fields editable. Require a fresh merge for print. Inspect ten rendered pages using Poppler, including the rotated and transparent samples. For the 6 x 9 and 6 x 11 backs, compare a clear label with the same label turned into the address block.
- Reject invalid previews before writing a PDF, registering a sample or allowing approval. Check that only the known repair instructions reach the customer. Check both marked and unmarked static 4 x 6 byte controls. Preserve the existing approval, product and publication checks.
- Before release, repeat on the chosen browser, with the actual fonts and approved supplier controls. Local surrogate metrics cannot establish printer output or recipient-by-recipient production approval.

## Verify private image placement

Use the fictional directory, upload service and two accounts supplied by the child process. Run in the YLS root with installed dependencies, Node 22.13 or later and no provider sessions.

```powershell
node -r ./tests/setup/register.js tests/designer/picker-session.fixture.ts
node -r ./tests/setup/register.js tests/designer/private-editor.fixture.ts
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 tests/designer/image-placement.test.ts tests/designer/dnd.test.ts tests/designer/design-recovery.test.ts
node tests/designer/private-raster.mjs
```

- The normal page displays a hold. Only the isolated React fixture mounts the transfer service. Try selecting, replacing and dropping an image at the edge of a mailing area. Check the full rotated footprint. Verify that a rejected background never starts a transfer.
- Undo and redo a placement, reload the saved design and change sides during a read. Check the saved request and the backup for the exact private reference. A filename from the file picker, temporary URL, image bytes and viewer credential must stay out of both. A transfer handle must fail after an attempted drop, cancellation or side change.
- Use a custom label. Interrupt an upload after the server accepts it. Reopen the designer and select the same file and name. Expect one stored original and one receipt. After recovery, another attempt under the same name must stop before a new upload. Fail the final placement check after the upload succeeds. Select the existing item and confirm there is no new upload. A different account must not see an old selection or display.
- Pause an image read, verification and upload separately. Save, Preview and Next must remain unavailable. Hold the read past the autosave timer. Save the updated document only after placement finishes. Interrupt Next during the save and check that another image cannot be selected.
- The fixture uses the real page with a simulated DOM, a specified board rectangle and local image decoding. Repeat with an authorized native browser before claiming pointer, keyboard or screen reader coverage. Keep the production path paused.

## Verify protected images in the editor

Use installed dependencies, Node 22.13 or later and fictional images only.

```powershell
node -r ./tests/setup/register.js tests/designer/private-editor.fixture.ts
node -r ./tests/setup/register.js tests/media/artwork-requests.fixture.ts
node tests/designer/private-raster.mjs
```

- The DOM fixture mounts the actual canvas, background, inspector and preflight. It supplies a simulated browser image element that decodes original bytes with the installed local image library. Repeated placements should share a single display URL. Reordering layers should retain it. Switching sides, hiding the tab, signing out or changing accounts must remove it. Reject an old reply, mismatched references, failed display or missing receipt, even when the file row is intact.
- The route fixture verifies the ordinary pause and an independently checked fictional set. Reject absent or mismatched accounts, duplicate, malformed and excessive references and unconfirmed originals. No permission is extended. Check the app with no connected reader separately.
- The private editor Mocha tests compare actual PDF bleed and trim boxes to the rendered background dimensions on both sides, both orientations and with and without crop marks. Check the mounted canvas at 100% zoom with a selected and unselected image. Retain inline crop checks, hold private cropping and preserve the 4 x 6 print restrictions.
- The separate Poppler check compares the two PDF source paths at 200 dpi. It requires locally available Poppler. Check real browser paint, mobile scaling, native history and physical output separately.

## Verify personal file transfers

Run the following from the YLS root using the installed dependencies and Node 22.13 or later. The two fixtures use separate processes, fictional accounts and memory-only services. No storage keys, hosted bucket or browser downloads are needed.

```powershell
node -r ./tests/setup/register.js tests/media/transfer-client.fixture.ts
node -r ./tests/setup/register.js tests/media/transfer-screen.fixture.ts
```

- Check the upload, directory and independent receipt counts. A repeat of an interrupted operation must use its original ID, retain later edits and leave one accepted original. Attempt concurrent saves, a delayed session lookup, cancellation, late replies, identical names with different bytes, a corrupt ticket and blocked storage. A confirmed decode rejection may clear only the new request.
- Check the exact PNG and JPEG bytes. Hold changes to length, MIME type, contents, permissions, viewer, timing or required response headers. A signed-in browser account cannot open another user's file by claiming its ID.
- Use the real library components in the DOM fixture. Check labels, disabled actions, duplicate clicks, lost upload replies, retry after remount, closing and expiring a preview, a new read for download, tab hiding, late responses and account changes. The download click is intercepted. The regular library screen test must still show the transfer hold.
- Repeat the media and private designer tests, app and test types, changed-file lint, full suite and offline build. Keep native file dialogs, browser lock behavior, browser history, hosted private storage, cross-device reconciliation and launch checks separate.

## Verify published private previews

Keep all real adapters disconnected. Use the local proof fixtures and the installed Node, Poppler and image libraries from the repository root.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 "tests/designer/private-*.test.ts" "tests/designer/image-*.test.ts" "tests/media/private-artwork.test.ts" "tests/media/artwork-*.test.ts" "tests/orders/preview-session.test.ts" "tests/designer/design-routes.test.ts" "tests/orders/temporary-preview.test.ts" "tests/orders/preview-retention.test.ts" "tests/orders/preview-records.test.ts"
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts approve
node tests/designer/private-raster.mjs
```

1. Only the test process supplies a simulated original store and an independent server record. Exercise both temporary preview routes. Reserve the exact protected source list and PDF before storage. Confirm once after the required checks. Preserve the original 30-minute limit on lost replies and retry.
2. Remove a pending or confirmed record, the object label or both. Leave the file in place and request it by its known ID. Repeat with an unavailable store. The private PDF itself still requires evidence. Existing plain previews continue through their normal checks.
3. Use a second fictional user, cookie navigation, a revoked original, a changed sender, a replacement checkout sample and an interrupted request. Check again after resetting the record adapter from a saved copy. No missing or conflicting evidence may return a protected file. Verify protected previews cannot authorize checkout.
4. Compare the full RGB output of the marked and reference PDF on both sides, with and without crop marks. The nonprinting indicator changes the stored PDF checksum. Compare pixels at 200 dpi and confirm the two sides still match. No file, identity or receipt is sent outside the rehearsal.

## Verify private proof images

Run from the repository root with the lockfile dependencies already present. Use a Node runtime supported by the installed PDF.js and image decoder. No service credentials, real artwork, supplier access or printer dispatch are needed.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 "tests/designer/private-*.test.ts" "tests/designer/image-*.test.ts" "tests/media/private-artwork.test.ts" "tests/media/artwork-*.test.ts" "tests/orders/preview-session.test.ts" "tests/designer/design-routes.test.ts"
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts approve
node -r ./tests/setup/register.js tests/media/artwork-db.mjs
node tests/designer/image-raster.mjs
```

1. Create a fictional JPEG or PNG in the isolated fixture. Save an ID and checksum for a foreground and background. Reopen the owner’s backup, retry a lost creation or edit receipt and compare both sides with a known inline source. The stored reference carries no private object path, filename, bytes or access token.
2. Simulate an absent store, changed viewer, malformed source, conflicting ID, replaced original or missing receipt. Attempt a cache hit with a different reference. Withdraw the first of two originals during the last read of the second. The proof must stop. Restore the exact source and repeat the complete render.
3. Change access during upload, final sender or quote verification and sample registration. Check the response and the actual count of simulated writes. No interrupted response may reveal a PDF handle. A completed temporary upload or unapproved row can outlast a lost response. Never treat such a row as proof approval or retry a charge.
4. The private preview child substitutes pricing and eligibility to reach image rendering. The separate checkout rehearsal uses the actual registration and review code with fictional data. No private storage adapter, real supplier qualification or live approval is enabled. The PostgreSQL exercise uses the disposable helper described under private artwork recovery. It checks the full directory snapshot for three IDs with independent restarts. The last command needs local Poppler and checks the reference image geometry independently.

## Verify private artwork recovery

Use the installed project and PostgreSQL 17 tools. The storage and current user are simulated. The regular app has no connected destination. Never point this exercise at an existing database or bucket.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 "tests/media/*.test.ts" "tests/designer/*.test.ts" "tests/orders/preview-*.test.ts"
node -r ./tests/setup/register.js tests/media/artwork-db.mjs
```

1. Reject a foreign owner, unverified destination, public or team record, unsupported content, excessive size, malformed request and mixed file identities. Check the ordinary file routes remain paused.
2. Interrupt the original write, directory insert and acceptance reply. Recreate the workers and repeat the exact operation. Confirm one original, one row and one acceptance. Preserve later name and label edits.
3. Force matching and conflicting uploads to interleave. Change account, eligibility, storage status and permit lifetime while a lookup is pending. Check the number of reads and writes.
4. Independently restart the disposable storage and directory clusters. Replace the directory with a new empty cluster while retaining the original and acceptance. Require review and zero new writes. Confirm all three temporary clusters are removed.

## Verify images and codes

Use only fictional artwork. The samples are generated locally. Use a machine with the locally installed Sharp binary for its platform. Poppler's `pdftoppm` must be available for the independent pixel check.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 "tests/designer/*.test.ts" "tests/media/*.test.ts" "tests/orders/order-proof.test.ts" "tests/orders/postcard-4x6.test.ts" "tests/orders/checkout-*.test.ts" "tests/orders/preview-*.test.ts" "tests/lib/orders/trusted-checkout.test.ts"
node tests/designer/image-raster.mjs
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 65000 "tests/setup/restore-directory.test.ts" "tests/fulfillment/combined-restart.test.ts" "tests/orders/smart-reservation*.test.ts"
```

- A damaged image, absent source, placeholder, external address, unresolved asset ID, missing QR field or QR that cannot fit must prevent storage of an incomplete PDF. Test each side. A hidden layer must stay hidden.
- Check both screens for specific advice on an artwork error. Do not show arbitrary server messages. Check that no PDF, price or approval survives an interrupted replacement.
- Check generated pages and independently sample both sides. Look for centered cover and contain, opacity, orientation, clipping and crop marks. The raster exercise requires no external file viewer or network.
- Use the rejection fixtures for the previous malformed PNG, bad checksum, invalid container, excess pixels, unsupported formats and an appended second image. Limit a visible source to 10 MiB, 8,192 pixels on an edge and 16 MiPixels. Limit a proof to 100 visible images or codes and 32 MiB and 32 MiPixels across distinct embedded source images. The code encoder has separate limits.
- Exercise the two restore paths. A busy Windows directory permits only a bounded retry on the same unchanged fixture. Refuse a changed source, a new destination, a completed move and a persistent error. Keep all approval and checkpoint assertions.
- Keep the real order gate closed. The checkout exercise substitutes its prerequisites so the real rendering and storage decision can be tested without qualifying a product.

## Verify personal file edits

Use the installed dependencies and a disposable PostgreSQL 17 cluster. Keep all files, accounts and requests fictional. No service URL, browser profile or application database is required.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --reporter dot --no-color --timeout 60000 "tests/media/*.test.ts" "tests/tags/*.test.ts" "tests/orders/list-filter*.test.ts" "tests/orders/list-directory.test.ts" "tests/designer/background-image-source.test.ts"
node -r ./tests/setup/register.js tests/media/library-db.mjs
node -r ./tests/setup/register.js tests/tags/persistence.mjs
```

1. Read 1,001 files with the installed SDK. Check both identities, owner and uploader, no team and private records only. Verify names, file counts and label counts. Return no raw metadata, path, public URL or file bytes. Incomplete counts or repeated pages must hold the file list.
2. Race two changes to one reviewed version. Exactly one can write. Keep every unrelated label, metadata field, file path and list association. Reject a different owner, stale receipt or changed tag. A comma belongs to its label. Two timestamps for the same instant cannot establish another edit.
3. Stop after a lost reply. Restart and read the record before attempting anything else. The stored revision is authoritative. A replay of the pre-edit version must not write. Require both isolated clusters to be removed.
4. With 25 fictional files, select records on two pages. Change one in another session. Drop stale selections. Test visibility changes with both dialogs. Preserve input only on the same reviewed records. Interrupt the second of three saves. Inspect the result without repeating the first two changes. Finish the third only by a new selection or an explicit action on the remaining file.
5. Check sign-out, different logins, hidden tabs, history events, delayed responses, no results and an unavailable label directory. Confirm the retired transfer handlers neither consume files nor connect to storage. The document simulation does not establish real browser history or storage isolation.

## Verify mailing list filters

Use only the local fictional service and isolated PostgreSQL 17 tools. No deployment, saved accounts, database URL or service credentials are needed. Run from the project root.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --reporter dot --no-color --timeout 15000 tests/orders/list-*.test.ts tests/orders/private-lists.test.ts tests/orders/campaign-evidence.test.ts tests/tags/*.test.ts tests/orders/customer-history.test.ts tests/orders/history-boundaries.test.ts tests/orders/dispatch-controls.test.ts
node -r ./tests/setup/register.js tests/orders/manager-tags.mjs
```

1. Check 1,001 active lists and personal links across separate queries. Confirm the active owner and the explicitly simulated shared viewer see their own assigned tags. Missing, conflicting or repeated links must leave lists visible and tag evidence unavailable. A valid empty page can establish that a list has no matching tags.
2. Refresh during a visibility change. Require both accounts to get their own results after restart. Preserve the original list and link identifiers. Verify removal of the temporary cluster. These SQL joins use a simulated transport and visibility model.
3. Check name, date, record counts, quick and advanced tags, selected list IDs, grouped rules, exact order, stable ties and repeatable sampling. Upper and lower counts include both endpoints. A blank or unsupported condition pauses the result. Start a search from page two and check focus.
4. Withdraw a list while a campaign or history dialog is open. Remove a tag during a rename. Restore the list or clear the filter. No private dialog or previous edit should reopen. Change the viewer while delaying either the link or record response, with and without a sign-out notification. Require no old data, no unrequested reads and zero writes in this screen exercise.
5. Keep real browser use and deployed permissions separate. When the isolated Docker service and cached images are available, run `node tests/orders/private-lists-db.mjs --verify` to check actual local Auth and PostgREST behavior. Never point these exercises at an existing database.

## Verify personal tags

Use fictional tags, asset names and associations only. The first command uses simulated SDK requests, authentication, responses and React documents. The second uses PostgreSQL 17 tools on this computer. It makes an isolated cluster with minimal test tables, verifies its identity on startup and restart and removes it on completion. Do not supply connection details.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --reporter dot --no-color --timeout 15000 tests/tags/*.test.ts tests/orders/list-visibility.test.ts tests/orders/customer-history.test.ts tests/orders/history-boundaries.test.ts tests/orders/dispatch-controls.test.ts
node -r ./tests/setup/register.js tests/tags/persistence.mjs
```

1. Check the viewer, owner, creator, exact counts and record shape across a second page. Repeat a file label and a page, interrupt the response, use a different viewer or introduce ambiguous names. A verified zero and an unavailable media count must remain distinct.
2. Check search, category and media use across pages, both layouts, an interrupted load and a lost write reply. Change tabs, original row and login separately. Resume an editor only for the same active account and unchanged original. A slow login check must time out without a late write.
3. In the disposable database require two waiting writers, one accepted creation and one accepted change on the original version. Restart after losing a write receipt. Preserve the list link and media metadata, and reject replays without affecting another account with the same label.
4. Verify the real browser, database API and access rules separately. This exercise cannot validate deployed row permissions. Never use the tests to change permissions or existing records.

## Verify staff accounts

Run these commands from the YLS root. The tests use fictional profiles and orders. Do not supply a database URL, access keys or an existing account. The Mocha checks use the installed SDK with an in-memory transport and React with a simulated document. The two database exercises require the local PostgreSQL 17 tools `initdb`, `pg_ctl` and `psql`. Each creates and removes its own loopback cluster under the temporary directory and checks its identity after every start.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --reporter dot --no-color --timeout 15000 tests/lib/admin/*.test.ts tests/orders/customer-history.test.ts tests/orders/history-boundaries.test.ts tests/orders/order-notice.test.ts tests/payments/authorization.test.ts tests/orders/dispatch-controls.test.ts
node -r ./tests/setup/register.js tests/lib/admin/credit-entries-db.mjs
node -r ./tests/setup/register.js tests/orders/order-notice-race.mjs
```

1. Check both staff roles, a rejected viewer, narrow and wide account lists, a late filter result, exact totals, the last page and literal name punctuation. Check the selected owner after following **View all orders** and after changing pages. A missing account, role loss or a sign-out must conceal private details.
2. Inspect the latest 50 personal credit entries and the total. Compare each signed amount with its recorded balance, including older rows. A partial or inconsistent history has no verified balance. A missing activity receipt or the 1,000-entry review limit pauses new adjustments. A legacy balance alone cannot establish historical approval.
3. Start two writers after the same $1 entry. Confirm both wait in PostgreSQL. Confirm exactly one $2 or $3 adjustment succeeds. Restart and replay both requests. Both must be rejected. A new review allows the remaining amount for a total of $6. Lose the reply to a $0.15 debit, restart again and check for $5.85, one debit and an unresolved activity receipt. Preserve the debit. Do not submit another entry to repair missing evidence.
4. Check a believable receipt against the refreshed account. A different note, credit, explanation, amount, status or account must keep the action unconfirmed. Simulated password recovery checks the generated result but cannot verify email delivery. The separate notice exercise checks concurrent claims and replay after the shared temporary database helper changed.

The database exercise uses a test adapter with a minimal schema. It does not verify PostgREST, hosted policies, actual permissions, physical recovery or external delivery. A browser simulation cannot establish actual rendering or Back and Forward cache behavior.

## Check staff order history

Use the YLS root with the project dependencies installed. The staff and customer tests use disposable in-memory responses. The local database check needs `initdb` and `postgres` from PostgreSQL 17 on the path. It uses an isolated cluster and no listening port. Do not point the checks at a regular database or use real data.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --reporter dot --no-color --timeout 15000 tests/fulfillment/production-evidence.test.ts tests/fulfillment/dispatch-recovery.test.ts tests/fulfillment/dispatch-package.test.ts tests/fulfillment/dispatch-core.test.ts tests/fulfillment/dispatch-attempt.test.ts tests/fulfillment/redstone-status-core.test.ts tests/lib/orders/customer-fulfillment.test.ts tests/lib/orders/order-summary.test.ts tests/email/fulfillment-templates.test.ts tests/lib/email/email.test.ts tests/orders/mailing-review.test.ts tests/orders/dispatch-controls.test.ts tests/orders/order-history.test.ts tests/orders/postcard-4x6.test.ts tests/orders/submission.test.ts tests/orders/checkout-owner.test.ts tests/orders/checkout-attempt.test.ts tests/payments/order-payment.test.ts tests/orders/paused-actions.test.ts tests/orders/history-boundaries.test.ts tests/orders/customer-history.test.ts tests/orders/customer-proof-session.test.ts tests/lib/admin/order-history.test.ts tests/lib/admin/order-detail-shape.test.ts tests/lib/admin/refund-review.test.ts tests/payments/refund-core.test.ts
node tests/orders/order-review-db.mjs
```

1. Verify both staff roles, a member, sign-out, an account change while data is in flight and a failed access recheck. Confirm that a missing profile, an unavailable amount, a draft, a partial response or an old audit event cannot certify a new payment or mailing. The order list labels the recorded filter separately from the checked status.
2. Inspect the service queries with the installed client and simulated transport. Require a stable order, exact available counts and the correct owner. Retrieve only the latest 20 orders for the account summary. Exclude raw metadata, proofs, addresses, audit notes and supplier receipts. Keep the payment reference on the authorized order detail only.
3. Compare the same fictional order in the list, detail and user record. Add a verified receipt, change the approver or payment and insert an old uncertain dispatch behind a safe staging failure. A 21st attempt makes the bounded view incomplete. Stop for staff review. Do not assume that the read limit is a supplier limit.
4. Use the simulated screens to check $217.50 captured and $20.50 refunded. Reject $197.01. A request for $12.34 sends 1,234 cents against 2,050 cents already refunded. Interrupt the result and restore the view. Do not retry. Test fresh operation references, pending receipts, conflicting reservations, the exact remaining balance and stale totals in the server tests. Verify a reservation arriving during the charge check also prevents handoff. Distinguish a confirmed failure or cancellation from a pending operation, lost reply, wrong operation reference or missing receipt. Only a matching success can refresh the balance automatically.
5. Verify a delayed session check cannot complete a change after the original screen closes. Simulate lost credit and note replies. Keep uncertain outcomes visible following navigation. Email delivery needs separate evidence even after a successful reset request.
6. Run the fictional SQL checks both with and without the charge column. Require the existing assertions, transaction rollback, an empty reopened database and cleanup of the disposable cluster. See the [incident instructions](../../docs/order-incident-response.md#staff-order-checks).

These are local checks. Repeat the session, role and navigation exercises with disposable signed-in browser accounts when available. Verify the integrated database, printer receipts and any financial provider independently under their own approvals.

## Check shipment evidence

Keep the pilot closed. Use the supplied fictional orders and the in-memory receipt reader only. These examples make no supplier, payment, notification or database requests.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --reporter dot --no-color --timeout 15000 tests/fulfillment/production-evidence.test.ts tests/fulfillment/dispatch-recovery.test.ts tests/fulfillment/dispatch-package.test.ts tests/fulfillment/dispatch-core.test.ts tests/fulfillment/dispatch-attempt.test.ts tests/fulfillment/redstone-status-core.test.ts tests/lib/orders/customer-fulfillment.test.ts tests/lib/orders/order-summary.test.ts tests/email/fulfillment-templates.test.ts tests/lib/email/email.test.ts tests/orders/mailing-review.test.ts tests/orders/dispatch-controls.test.ts tests/orders/order-history.test.ts tests/orders/postcard-4x6.test.ts tests/orders/submission.test.ts tests/orders/checkout-owner.test.ts tests/orders/checkout-attempt.test.ts tests/payments/order-payment.test.ts tests/orders/paused-actions.test.ts tests/orders/history-boundaries.test.ts tests/orders/customer-history.test.ts tests/orders/customer-proof-session.test.ts
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts approve
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts upload
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts reject-proof
```

1. With the real reader disconnected, expect a hold even for matching tracking and a stored release flag. Check the staff panel, owner list and order page. A retry returns the original order ID. Verify the order page before claiming a mailing.
2. In the fictional reader, match the owner, order, printer, attempt, job, revision, quantity, file digests and exact capture. Require separate written, portal, release and production receipts. Check the four-hour proof cutoff, incomplete captures, test settings, missing receipts, a superseded revision and ties.
3. Check a mailing without tracking, then tracking A, repeat A, corrected B, late A and late failure. A correction needs the previous pair and current independent reference. Check the order dates and tracking before exposing B. A missing or conflicting receipt must hold both views.
4. Interrupt after the dispatch write, during the correction, before and after the notice claim and during delivery. Withhold an uncertain notice. Resume only a verified incomplete step. Simulate competing staff and check one successful claim, no duplicate notice and zero submissions.
5. Inspect the isolated email templates. A card hold, capture, proof request and written production release are different events. The obsolete success URL must lead to private order history.
6. Request earlier pages until all 53 fictional orders appear once. Include tied and null dates, a new order, fractional seconds, a truncated response and a retry. Check the owner and position in the request using the installed Supabase client with an in-memory transport. Search by the displayed order number, with and without the #.
7. Change accounts while a page is pending. Hide private results on sign-out and restored navigation. A dashboard failure must show an unavailable count with a retry. Verify the same screens in a signed-in browser separately.
8. Try unsupported campaign history, sends, changes and cancellations. A generic event without a verified handler must never acknowledge that a change was made. Expect zero writes and no private payload in logs.

Injected failures are expected. Check the exit code and completion assertions. The simulation does not verify supplier behavior, delivery, configured roles or live database transactions.

## Check current senders

Use local fictional owners, cards, jobs, lists and payments only. Keep the pilot closed. These checks do not use a supplier, card network or live database.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 15000 tests/orders/wizard-cards.test.ts tests/orders/sender-selection.test.ts tests/orders/verify-sender.test.ts tests/orders/preview-session.test.ts tests/orders/preview-records.test.ts tests/orders/temporary-preview.test.ts tests/orders/checkout-owner.test.ts tests/orders/mailing-review.test.ts tests/orders/postcard-4x6.test.ts tests/designer/preview-modal.test.ts tests/designer/design-routes.test.ts
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts approve
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts upload
node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts reject-proof
```

1. Check owner and active sender on reads and writes. Interrupt a new card after storage. Repeat with the same attempt ID and recover only the matching record. A new default must not be assigned during recovery. After closing the form or reloading, look for the saved sender before starting another attempt.
2. Check the selected sender on resume and after focus returns. A default-only change keeps the approved content. A changed address or deletion requires a new choice, even if the old record returns. A delayed reply must not overwrite the latest choice. Confirm the artwork remains intact and old estimates and approvals cannot advance.
3. Inspect the generated fictional 4 x 6 back. Check the four return-address lines by position. Try a wrong account, different draft, altered PDF, sender change and expired receipt. After remounting Review, reject a repeated preview ID and a late approval reply. Require fresh page review. Keep the original official proof available to its owner.
4. Interrupt the simulated authorization and the order response. Verify account changes stop the sequence. A lost submission reply may recover through the original draft. Count one submission. A current sender is still required at capture and printer handoff. Keep holds visible to the owner and staff.
5. For a rendered recheck use the offline `catalog` example below. Open **Sender**. Try **Change sender**, **Remove sender**, then **Restore sender**. Confirm that only a deliberate click or keyboard selection restores the selection and that the changed address is shown. Check the empty state, focus, wrap and width before leaving. The example has no card creation or payment endpoint.

Verify the real authentication and storage path with an authorized disposable stack separately. Do not load real customer files, set a live key or send a test to a supplier for these checks.

## Check product and price recovery

Use synthetic inputs only. Keep the production catalog empty. The calculator example, gallery ideas and the two-sided test documents do not qualify a product.

1. Run the focused Mocha checks from the repository root with the installed packages.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 15000 "tests/designer/*.test.ts" tests/orders/wizard-state.test.ts tests/orders/preview-session.test.ts tests/orders/mailing-estimate.test.ts tests/orders/product-catalog.test.ts tests/orders/postcard-4x6.test.ts tests/lib/orders/proof-inputs.test.ts tests/lib/orders/trusted-checkout.test.ts tests/lib/orders/pricing.test.ts tests/lib/orders/pricing-breakdown.test.ts
```

2. Check the three isolated fixtures for the editor, design routes and estimate. The editor cases use a disposable DOM and a simulated clock. Cover two tabs, undo and redo, a changed draft, lost confirmations before and after a write, a retry after reload and mismatched receipts. Require a single link to the saved artwork. Never accept a retry that silently advances the design or changes the order. The route test uses a simulated Supabase transport and opens both pages of each generated PDF.
3. Run `node tests/designer/saved-artwork-db.mjs` with local PostgreSQL 17 binaries. It creates a temporary data directory under the session's temporary root, uses standalone backends without a listener, verifies the saved-design table definition, owner predicate, JSON revision and duplicate key across restarts, then removes its generated directory. It does not test Supabase RLS, Auth, the REST gateway or a hosted database.
4. Run the checkout simulation with `node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts approve`. Repeat with `upload` and `reject-proof`. These cases deliberately log interrupted requests. Check the process exit and assertions for final outcomes. The payment and printer are in-memory substitutes.
5. After the offline build, when port 3010 is free, run `node tests/orders/mailing-review-browser.mjs catalog` with a session scratch directory supported by webpack. Open the displayed loopback URL in the built-in browser. This is a local component bundle with no access to app credentials or external services. Type `stop` in its terminal at the end.

Check 320, 360, 768 and 1280 pixels. Inspect focus, text wrapping, horizontal overflow, errors and the request list. The gallery has 14 ideas, including five in Real Estate and two in New Listings. Try details, keyboard marking, the marked-only view, filters, an empty search and returning focus after Clear. Visit Start and check the purpose of each link. In Header check both selectors, the save status, orientation, service controls and keyboard focus. Recovery must distinguish an unresolved save from two different designs. In Estimate the first request returns 409. Both the campaign tab and Continue must remain unavailable. Retry with the same mailing, then recheck after a change. Stop at the fictional Review boundary. No provider, payment or approval should occur.

Keep product publication, shared access, independent backup durability, fresh supplier proof pairs, physical output and live printer behavior separate from these checks.

## Check saved recipients and history

Use only the fictional fixtures and disposable database. Keep both list permission changes rolled back. Never test against customer files.

1. Run `tests/orders/list-history.test.ts`, `private-lists.test.ts`, `standalone-list.test.ts`, `standalone-validation.test.ts` and `list-visibility.test.ts` with the project Mocha bootstrap. Include the current order upload, proof, recipient, validation and `tests/lib/jobs/` checks. Simulate two cancellations, a lost reply, a competing worker, an account change and a failure after processing starts. No recovery summary should expose a payload or offer to cancel an ambiguous job.
2. From the project root, run `node tests/orders/private-lists-db.mjs --verify` on local Docker. Require successful cleanup. Reopen the fictional account and confirm the same recipient IDs, list name and protected statuses. Check the queue with the original policies. A second account must see none of the first account’s rows. No pending result, error or partial progress can be overwritten. Confirm a single slot release after two cancellations and a retry. A saved version can be invisible under baseline policies. An empty reply must never imply a usable backup.
3. Follow [Check private list sessions](#check-private-list-sessions) below. Sign in as A. Check Rename, Cancel and Save name. History for Amber shows fictional versions 2 and 1 with 72 and 71 recorded entries. Apricot has no visible history and must show a verification warning. No dialog offers restoration. No displayed count changes the mailing quantity.
4. Open a second local test tab. In A, delay the next history response and open Amber history. Sign out from the second tab. Both views must close. On B, complete the delayed response. Check that Birch shows only 82 and 81 entries. Check Back and Forward in both signed-out and switched-account states. The two tabs use a local test channel and simulated authentication.
5. Inspect both pages of Amber. Order creation uses the whole eligible list. Confirm that no checkbox suggests a subset. Protected entries cannot be edited or reactivated. In all records, check the selected list name and full unit address before confirming an exclusion. Cancel must make no request. Signing out closes any dialog.
6. Exercise a changed parent or record, failure before save and loss of the reply after save. Verify that the old editor disappears, order creation is unavailable and leaving the field never sends a second change. Check the saved list before continuing. Rerun with an ordinary save and a successful exclusion. Check the list again after a new login in the isolated database.
7. Call the older criteria, list creation, usage and provider helpers with fictional input. Follow the order source path separately. Run `tests/orders/list-sourcing.test.ts` and the upload, saved-list, manual contact and validation tests. Confirm a missing count stays unknown. Empty criteria and a valid search must never generate a price or list size. Repeated legacy calls must stop without inspecting personal records, requesting access to a supplier or saving a list.

The local checks make no claim about team-wide permissions, permission changes during a write, supplier acceptance or production. Never use counts, labels or old job results as a replacement for a verified recovery of every recipient, exclusion and order reference.

## Check private list sessions

Use only fictional accounts. Run the component and database tests separately. The browser page uses the actual manager and session boundary with simulated authentication and table replies. It never connects to the database.

1. Run Mocha with `tests/orders/private-lists.test.ts`, `preview-session.test.ts` and `list-visibility.test.ts` and the project bootstrap. Include the order upload, recipient, validation and checkout tests. Expect one selected list, an explicit all-records view, and no automatic fallback on error. Verify aborted requests, incomplete counts, duplicate IDs, mixed lists, stale versions, protected records, the open dialog and late read or write responses.
2. With a current build, an empty loopback port 3010 and a temporary directory without an exclamation mark, run `node tests/orders/mailing-review-browser.mjs private-lists`. Visit `http://127.0.0.1:3010/`. Inspect the closed state and sign in as A. Check the two pages of Amber, then Apricot. Compare the recipient labels on a narrow phone. The second Amber row must remain excluded.
3. Leave and return. Sign out, then sign in as B in the same tab. Go Back twice and Forward twice. The lists page must show only B or a closed view. Delay a record request and switch accounts before finishing the reply. Confirm that the old account remains absent. Test signed-out navigation too. Type `stop` to end the local exercise. Check the console, unexpected requests and the server error count.
4. With the local images available, run `node tests/orders/private-lists-db.mjs --verify`. It starts disposable local Auth, PostgreSQL and PostgREST with no external network or host ports. It uses only relevant baseline schema fragments. Check the owner and unrelated account, anonymous access, hidden uploads, list tags, exact counts, two pages, rejected stale edits, exclusions and a fresh sign-in. Verify cleanup. Also run `node tests/orders/upload-session.mjs --verify` and `node tests/orders/upload-session.mjs --review-db` when the shared disposable database helper changes.

These tests provide no evidence that team access has been restricted. Do not apply a pending list policy, use a hosted project or send a message to complete them.

## Check standalone list controls

Use local fictional data only. Keep external credentials, real addresses and supplier requests out of this exercise.

1. Run Mocha with the project bootstrap and the files `tests/orders/standalone-validation.test.ts`, `list-sourcing.test.ts` and `standalone-list.test.ts`. Check synchronous, queued and CSV imports. Require 401 for a signed-out CSV request and 503 with private, non-cacheable content for a signed-in one. An import must never inspect or save rows. Require zero new jobs, estimates or validations.
2. Check `upload-list-route.test.ts`, `upload-recovery.test.ts`, `tests/lib/orders/upload-list-mapper.test.ts`, `recipient-check.test.ts`, `checkout-attempt.test.ts`, `validation-route.test.ts`, `pilot-validation.test.ts` and `mailing-validation.test.ts`. Verify that order uploads and qualifying fictional validation still work separately.
3. Use a local build with current CSS, a free loopback port 3010 and a temporary directory without an exclamation mark. Run `node tests/orders/mailing-review-browser.mjs standalone-list`. Open `http://127.0.0.1:3010/` in the built-in browser. The test renders the actual table, header, record tag selector and paused dialogs. It uses no customer login or database.
4. Check the visible list name at 320, 360, 768, 1,024 and 1,280 pixels. Select the list name with the keyboard. Verify the order link points to that list. Leave the link unopened. Select the existing example tag. This tests the callback only. Confirm no new tag can be invented.
5. Open all seven older dialogs through the test controls. The first six must show a pause message. Check **Escape** and **Go back**. The old Restore path must show that no history was verified and offer only **Done** and **Close**. Require zero fields, no save action, no invented contacts, no unexpected actions and no console errors. Stop the local process with `stop`. Require zero unexpected asset requests.

## Review a held mailing locally

Use fictional records in the YLS checkout only. There are no real sessions, payments, addresses, messages or printer requests in this exercise.

1. Run `node -r ./tests/setup/register.js tests/orders/mailing-review.fixture.ts` from the repository root. The fixture supplies an in-memory database and fictional authenticated identities to the customer and administrator routes. Simulated lookup failures are intentional.
2. Verify an unused, matching card hold may be released only after confirmation. A missing approval timestamp, changed amount, wrong quote, started decision or previous capture must hide this action. Run the `reject` and `reject-proof` cases below for the direct decision route. Require no payment interaction for a partial approval and a single simulated release for the unchanged case.
3. Check an exclusion, returned mail, expired or changed validation, a lost lookup, a failed print attempt, a tie and a wrong order. A recorded hold must survive refresh. Keep recipient details, original payment identifiers, printer packages and private errors out of the response. Verify denials for another owner, a revoked operator and a signed-out user. Inspect the unchanged and accepted controls.
4. For the rendered components, use an existing local build with CSS, a free loopback port 3010 and an ordinary temporary directory without an exclamation mark. Run `node tests/orders/mailing-review-browser.mjs`. Open `http://127.0.0.1:3010/` locally. The temporary page uses the real status badge, proof decision and staff fulfillment controls with synthetic responses. The authentication and network substitutes are specific to this exercise.
5. At desktop and phone widths, select all nine examples. Check that uncertain and captured orders under review have no payment or retry buttons. Open the unused hold dialog and select **Go back**. Do not confirm. The current proof control offers approval. The staff scenarios show only refresh actions. Check loading, lookup failure, exclusion, unverified recipients, printer review and the closed pilot. Check keyboard focus, overflow and console errors. Type `stop` in the local process and verify zero unexpected asset requests.

## Verify customer notices

Use fictional records only. Run `npm run test:single -- "Proof publication and order notices"`. The child processes replace the database, identity lookup, file storage and transport. No provider credentials or mailbox are needed.

1. Simulate an interrupted lookup and an upload with no reply. Accept only the original private PDF with the expected content type, PDF header and complete digest. Check changed content, a different order, payment or revision, two publications and a lost acknowledgment. The proof URL belongs to the signed-in owner.
2. Compare order confirmation, proof availability and captured payment separately. A new record starts pending with its event. Two competing requests may claim the same transition only once. Verify that delivery uncertainty never repeats the order, decision, customer charge or printer handoff.
3. Change the account, proof, deadline, decision, invoice amount and refund state during processing. Stop before sending if the evidence no longer agrees. A missing response leaves staff work. Never infer delivery from HTTP acceptance.
4. Run the [checkout rehearsal](#check-interrupted-checkout) and `node tests/orders/order-review-db.mjs` separately. Match the private [notice reasons](../../docs/order-incident-response.md#customer-notice-review) against both database layouts. Confirm no recipient, provider response or file path is printed. Check the transaction rollback and restart.

5. For a real database race, run `node -r ./tests/setup/register.js tests/orders/order-notice-race.mjs` with PostgreSQL 17 tools on the path. This dedicated test starts a private loopback cluster with a fresh identity, checks the exact data directory, and holds the order row until two independent database sessions wait on a lock. Require a single simulated transport entry for acceptance or a lost transport response. Expect none if the claim response was lost or the quantity changed. Restart, replay all four cases, then confirm cluster cleanup.

Change the file during a proof notice. The original reference must survive. The retry route must withhold readiness and the owner download must report the unavailable file. Simulate unresponsive email requests for both providers. Require an abort after the configured five-second interval, staff review of uncertainty and no retry.

The first checkout exercise serializes statements in one transaction. The separate race exercises actual PostgreSQL row contention using the application’s notice logic and a small SQL adapter. Neither test can prove provider delivery, verify an integrated API server, restore lost acceptance evidence or authorize a resend.

## Check interrupted checkout

For the two private SQL rehearsals, use `pwsh -NoProfile -File tests/orders/checkout-recovery.ps1 -Standalone`. Always include the switch. Omitting it targets the ordinary local database. Standalone mode requires matching PostgreSQL 17 tools on PATH. It creates a separate temporary cluster for each run with listeners disabled. It exercises the payment and review migrations with a small disposable schema. Database requests go through a local SQL adapter. Authentication, storage, pricing, payment and handoff use test substitutes.

- Lose the authorization reply, insert and link confirmations. Look up the existing order first. An explicit retry can restore only its original matching hold. Expect a changed or expired draft and a replacement approval to stay on hold.
- Interrupt the capture decision before recording customer approval. A repeat request must neither create an approval nor capture or release the hold. Restore the savepoint and simulate an acknowledged approval with a lost capture reply.
- Check both an ordinary retry and a separate reconciliation of a previously recorded capture. Reject a different PDF and any pending refund, including one requested during proof verification. Preserve the original dates, one decision, one simulated capture and one simulated handoff.
- Require rollback and zero remaining rows. Reopen each isolated cluster and verify seven empty tables before cleanup. No ordinary database or provider connection is needed.

Run `npm run test:single -- "Recovery of the original checkout"` for the separate route and screen cases. The simulated screen uses the actual account hook, digest, two-sided viewer and decision controls. The PDF.js engine is simulated. Check a changed digest, delayed and failed rendering, an extra page, a replacement file and both sides before approval. After an uncertain response, refresh status before another decision. A real browser, integrated Auth and Storage, service concurrency and provider receipts require separate evidence.

## Verify a late recipient change

Run `node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts upload` from the YLS root. This isolated route test uses fictional addresses and simulated payment, storage and printer responses. Repeat with `legacy-upload` for the earlier row format. Keep the Yellow Letter as the primary product rehearsal.

1. Change eligibility during a checkout sample upload and download. Require a hold before approval or payment. Repeat when creating a hold, confirming a hold and submitting an order.
2. Interrupt official proof generation. An opt-out, changed unit, lost charge link or conflicting hold during a retry must prevent publication. A private file staged before an interruption cannot be treated as published. Reuse only identical bytes.
3. Verify the original sample decision occurred inside its 30-minute window. A submitted order may recover its official proof after the sample expires. At the four-hour payment cutoff the retry must stop.
4. Introduce changes before saving the customer decision, after saving it and during the last original-charge lookup. Require zero new capture or handoff requests for each blocked action. Hold changed identities, same-count replacements, returned mail, changed sender, access loss, stale verification, new terms and conflicting payment evidence.
5. Lose the one authorized capture reply. A new exclusion must prevent handoff. With the unchanged control, recover the original result once. Recheck the paid printer package after rebuilding the proof and on a retry. Never infer a real payment or printer result from this exercise.

The [standalone checkout exercise](#check-interrupted-checkout) covers both capture paths. The older container alternative uses the explicit `-Disposable` switch with the installed PostgreSQL image. It runs only the ordinary retry. Never omit the mode switch.

## Verify order list recovery

Use only the built-in fictional rows. The local Docker Desktop exercise uses already installed images with pulls disabled. It creates a disposable PostgreSQL database, the upload tables and count trigger, PostgREST and two disposable Auth identities on an isolated network. No regular stack, customer list, address service, printer, payments or email are needed. This tests the authenticated YLS route and owner checks. It does not qualify hosted access policies or prove that all migrations run on a regular installation.

1. Run `node tests/orders/upload-session.mjs --verify`. Two concurrent saves share an upload attempt. One complete list must remain. Retry the same request after a new login. Verify zero lists and denied access for the second account. The test checks all three records again in a new process, including changed retrieval order and duplicate stored positions.
2. After a local build, check that loopback port 3010 is free. Run `node tests/orders/upload-session.mjs --local` in a terminal. Visit the printed loopback address. The exercise loads the real mapping step and save procedure, supplies fictional order state and keeps disposable login tokens on the local server. It accepts only the built-in examples. Always sign out before changing accounts.
3. Sign in as owner. Select **Ambiguous file** and check that confirmation is unavailable. Select **Three addresses** for CSV and **Excel addresses** for the worksheet. Verify the leading zero, units, accented and quoted text and the unassigned notes column. Check all three pickers. Clear All must disable saving. Auto-Map must restore only unambiguous choices.
4. In the Excel example, clear the optional Company selection. Confirm. The fixture simulates a failure before writing. Company must stay unselected. Restore Company with Auto-Map. Confirm again. The second interruption occurs after publication. Confirm the unchanged spreadsheet again. Expect one list and three records.
5. Sign out and use **Check access**. Sign in as the other customer and repeat. Expect a denial both times and zero lists under that customer. Sign out, reload the page, sign in as owner and check access again. Expect one list and all three names, companies, units and ZIPs verified. Sign out. Use `status` and `stop` in the terminal. Verify the eight results, a successful exit and cleanup.
6. Run `node tests/orders/upload-session.mjs --review-db` for a separate check of the disposable approval database. This uses only the approval fixture. Run the project tests, type checking, lint and build separately.

A retry reuses the selected file in the open editor. If the page closed or the file was reselected, check saved lists first. A different file selection is a new attempt. Hold an uncertain, inactive, conflicting or modified selection. Do not silently reactivate it, start validation or print. A restored or deleted database and arbitrary reuploads need separate reconciliation.

## Resolve a restored proof hold

From the YLS root with installed dependencies and Node 22.13 or later, run `node -r ./tests/setup/register.js tests/fulfillment/combined-restart.test.ts --review`. Use only the generated examples. This test creates temporary directories and removes its own records on exit.

1. Compare and approve one fictional Yellow Letter batch and one 4 x 6 postcard batch. Preserve both original supplier receipts outside the application backups. Restore each application to its pending decision.
2. Recheck the exact file, list, scope and independent checkpoint. Reject missing, ambiguous, stale and changed receipts. Expire a request at five minutes. Deny a second login by the same reviewer, a different tenant, a customer and revoked access.
3. Interrupt confirmation after two staff have used a review request. Start a new process. The used request and old evidence cannot resolve the hold.
4. Repeat both reviews with fresh observations and a new request. Interleave two confirmations. Only one can finish. Recognition records the original decision with no further approval.
5. Reopen, restore the same pre-approval backup again and verify the read-only history. Detach the last action and its separate claim in turn. Damage a record. Each discrepancy must block review. Restore the test files and verify one original approval per product and zero releases.

These simulated staff sessions and receipts do not establish real access, supplier status or cross-computer durability. Preserve both records on uncertainty and investigate manually. Never use this drill to repeat a supplier decision.

## Restore a pre-approval backup

P0.5 · Revision 2026-12-28.11. Run the fictional rollback simulation from the repository root.

```sh
node -r ./tests/setup/register.js tests/fulfillment/combined-restart.test.ts --rollback
```

Use the two original synthetic batches. Each gets three disposable directories for application history, checkpoints and backup copies. Save an open session and the last state immediately before the one permitted simulated decision. Verify that the checkpoint advances and that exactly one decision was consumed.

Restore all local events and seals. The old session must report a rollback when it tries to use its original comparison. Two subsequent processes must each detect the restored state before opening a new review. Expect a staff hold, zero restored local consumptions, one independent consumption per job and an unchanged checkpoint. A new history must never replace the old one.

The harness removes all its temporary copies. No actual YLS backup, customer data, supplier account or database is involved. The checkpoint survives this restore because it is outside the backup. A single computer cannot establish protection against loss or restoration of every copy.

## Restart a combined proof review

P0.5 · Revision 2026-12-28.10. From the repository root run the local simulation.

```sh
node -r ./tests/setup/register.js tests/fulfillment/combined-restart.test.ts
```

The test starts six separate Node processes. Each gets the same original fictional inputs for a Yellow Letter batch and a 4 x 6 postcard batch. Both keep their own temporary decision history. Every process must leave the pilot, paid validation, trial and production release disabled.

1. Register and compare revision 1. Stop before approval.
2. Confirm the earlier ticket fails. Recompare and register revision 2 before its PDF arrives.
3. Try to recover revision 1 with identical bytes. Reject revision 2 for an incomplete page manifest.
4. Block the rejected revision and compare revision 3. Stop before approval.
5. Check the revision, key, proof checksum and source. Compare all nine letter pages and six postcard pages again. Permit exactly one simulated approval per batch.
6. Attempt to reuse the tickets, re-register consumed revisions and reuse keys. Check missing, inconsistent and damaged records. Verify exactly one consumption per job and remove both disposable directories.

Use a new directory only for a new exercise. A resumed job with missing evidence must stay held. These records test process restarts on one computer. The [rollback exercise](#restore-a-pre-approval-backup) also checks the independent checkpoint.

## Compare a combined proof

P0.5 · Revision 2026-12-28.9. Run from the repository root using Node 22.13 or later for the PDF.js check.

```sh
node -r ./tests/setup/register.js tests/fulfillment/combined-proof.test.ts
node tests/fulfillment/combined-pages.mjs
```

The first command builds a nine-page Yellow Letter PDF and a six-page 4 x 6 postcard PDF in memory. Each uses three recipients. Check the ordered list, each front and back, and each simulated letter envelope face. The separate manifest must agree with the original approved recipients and each nonprinting test reference. The test holds 16 incorrect letter deliveries and 15 incorrect postcard deliveries. A missing final sheet followed by a covered earlier address must still fail. Each corrected PDF requires a new revision and a complete comparison before a single simulated approval.

The second command compares each page against its original text, positions, dimensions, image count and rendered pixels. It covers the last recipient's address in both combined files and checks that each visual comparison fails. Both commands use local fixtures and have no release authority.

## Verify all personalized pieces

P0.5 · Revision 2026-12-28.8. Run these separate exercises from the project root with Node 22.13 or later for PDF.js.

```sh
node -r ./tests/setup/register.js tests/fulfillment/personalized-mailing.test.ts
node tests/fulfillment/personalized-pages.mjs
```

The first check uses two fictional lists. Each has four rows, one undeliverable. Compare the independent approved text and mailing address with the designer output and a simulated CSV merge. Match by reference and check the row, exact files and revision. Delivery order can change. CSV row order cannot. Missing, repeated, unexpected, switched or outdated pieces hold the entire set.

The second check reads the text and rendered pixels on both sides of three Yellow Letters and three 4 x 6 postcards, plus three separate simulated envelope faces. A masked address must fail even when text extraction succeeds. These deterministic text fixtures do not certify physical insertion, supplier output or arbitrary designs. Neither exercise can release a job.

## Fold verification

Use the [internal folding instructions](../../dev-docs/redstone-requirements.md#yellow-letter-quarter-fold) for all four letter scenarios.
Read `instructions` in the local report. It lists canary-yellow notepad paper and white paper without choosing a default.

1. Check the starting sheet measures 8.5 × 11 inches in portrait orientation.
2. Fold vertically first. Bring the left and right edges together. Keep the crease parallel to the 11-inch edge.
3. Verify the intermediate sheet measures 4.25 × 11 inches.
4. Fold horizontally second. Bring the top and bottom edges together. Keep the second crease perpendicular to the first.
5. Check the nominal 4.25 × 5.5-inch result. Keep `envelopeFit` and `supplierProcedure` unverified.

The test checks instructions and geometry only. It cannot verify physical folding, envelope fit, stock availability or Redstone’s process.
Do not add fold guides or a customer paper selector. All stock, substitution and hold rules still apply.

## Run the primary case

From the repository root, run `node -r ./tests/setup/register.js tests/orders/checkout-flow.fixture.ts`.
The default case supplies fictional available A6 stock. The input with missing stock evidence always holds.
The fixture renders the actual Yellow Letter template in memory and checks the recipient and sender text in both PDF pages.
It checks the empty product catalog and closed printer gate. It does not create a quote, reserve payment or submit a job.

| Optional argument | Fictional evidence | Expected result |
| --- | --- | --- |
| None or `yellow-letter` | No preference, A6 available | Ivory A6 pending layout and supplier review |
| `a6-stockout` | A6 confirmed out, A7 available | Ivory A7 pending separate layout review |
| `a7-stockout` | A7 preferred and confirmed out, A6 available | Ivory A6 pending separate layout review |
| `unknown-stock` | A6 unknown, A7 available | No selection. Hold for stock confirmation. |

Run `npm run test:single -- "P0.9 primary fictional order|P0.9 Yellow Letter|Local checkout route integration"`.
Check both preferred sizes against all available, confirmed-out, unknown and missing combinations.
Treat a must-have size as a manual exception in every case. Never silently transfer envelope artwork or approvals between sizes.
The isolated child process loads the postcard price and service substitutes only for explicit regression cases.
Preserve `approve`, `saved`, `upload`, `legacy-upload`, `reuse`, `reject-proof` and `reject` for the 4 x 6.

## Local checkout preview

Use a free port 3010. Run `node tests/fulfillment/shadow-dashboard.preview.mjs` instead of the application server.
Open [the local checkout preview](http://127.0.0.1:3010/orders/new). The preview also opens at the server root.
The test shell uses fictional data and temporary state. It adds no public application route or customer size requirement control.

1. Check **Ivory invitation envelope** and the default A6 selection.
2. Check the note “If ivory A6 is out of stock, we’ll use ivory A7 so your order can move ahead.”
3. Select A7. Check the note “If ivory A7 is out of stock, we’ll use ivory A6 so your order can move ahead.”
4. Select A6 again using the keyboard. Check that the first note returns.
5. Verify both notes remain readable at phone width. Stock stays unverified. The order stays on hold.

## Separate Check Letter

This case uses the [Check Letter requirements](../../dev-docs/redstone-requirements.md#check-letter). It never replaces the default Yellow Letter or changes postcard checkout.
Use Node 22.13 or later for the offline PDF.js renderer. The regular Mocha tests use the existing test setup.

1. Run `npm run test:single -- "P0.9 separate fictional Check Letter"` to check the local rules and sample PDFs.
2. Run `node tests/orders/check-letter-proof.mjs` to render and inspect all three samples in memory.
3. On a free port 3010, run `node tests/fulfillment/shadow-dashboard.preview.mjs --check-letter` instead of the application.
4. Open the [isolated Check Letter preview](http://127.0.0.1:3010/orders/check-letter). Select each example on desktop and phone.
5. Inspect the full page, dashed bottom perforation, void markings, enlarged opening and four field results. Every example must keep production on hold.

| Example | Expected result |
| --- | --- |
| Aligned | All four lines visible at their expected positions. Local alignment passes. |
| Shifted | All four lines move right 18 PDF points. The text still fits, but the position check fails. |
| Obscured | The street remains extractable under a solid stripe. The rendered street fails. |

The test reads the saved PDF text and checks the rendered opening at 144 dpi against an independently typeset reference.
The preview shows the same pixels. The opening and dashed line use invented test coordinates. They are not supplier measurements.
All data and artwork are fictional. The sample carries no value. It contains no bank data, MICR line, payment amount or signature.
The preview writes only generated resources inside the ignored `.cache/yls-check-letter-preview` directory. It accepts no file uploads.
Keep Redstone’s fold, machine setup, exact template and actual window position open. Never copy the Yellow Letter fold or invitation envelope settings.

## Limits

Follow the [supplier checklist](../../dev-docs/redstone-requirements.md#outstanding-supplier-evidence).
The PDF proves only local content rendering. It cannot verify physical fit, stock, fold position, matching, production cost or printer acceptance.
The postcard remains the secondary regression for simulated checkout and proof review. Keep the pilot closed and production approval manual.
