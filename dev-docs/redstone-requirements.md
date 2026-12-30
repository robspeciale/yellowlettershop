# Redstone artwork and mailing requirements

December 21, 2026 · [Phase 0, P0.0b and P0.5–P0.9](../ylsbrain/knowledge/roadmap.md#p01-through-p09) · [Proof controls](redstone-proof-review.md) · [Decisions B1, B2, B5, B6 and B7](../ylsbrain/knowledge/roadmap.md#decision-register)

## Order preparation confirmed by Rob

Yellow Letter Shop supplies artwork and a mailing list for every order. Include the return address once in the artwork. Redstone prints it as supplied. Redstone merges recipients from our list and adds postage, indicia and mailing barcodes. Leave room for the address and barcode, usually directly below the address. Rob resolved the earlier conflicting statements about the sender.

Rob selected the Yellow Letter as the [primary local fictional order](../tests/orders/README.md). The 4 x 6 remains the secondary checkout regression.
Use **Ivory invitation envelope**. Both sizes are windowless. Customers can customize both faces and the back flap.
Default to A6. A selected A6 or A7 expresses a preference. Redstone knows the A6 preference.
Substitute the other ivory size only after confirming the preferred size is out of stock and the other size is available.
Hold for unknown preferred stock, unavailable alternatives or a required size. Handle strict requests manually. Do not add a public must-have control.
Recheck artwork and reserve matching-code space on the actual envelope. Never carry approval between sizes.

Rob assigns folding, matching barcode generation, matching, insertion and mailing to Redstone.
Business options include half-fold, tri-fold, Z-fold and quarter-fold.
The designer needs no fold guides. Test the letter and postcard independently. Keep production approval manual.

Default to non-gloss 100# dull cover. Support 4/1 for full color on the front and one color on the back. Use 4/4 for full color on both sides. Keep the color selection in production instructions even though both modes cost the same. The internal 14 pt option does not prove stock equivalence. Price [printing](#postcard-pricing-evidence) and [postage](#postage-reconciliation) separately.

## Invitation envelope guidance

**B1 / P0.6 · Partial supplier guidance.** In his [December 21 reply](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a299f07561ba3c5), Marquis described a four-inch printable area for A6 and A7, referring to both directions. He described the vertical span from the top of the return address to the Intelligent Mail barcode. The inline example shows the return address at upper left, postage at upper right and a recipient block lower down with the barcode directly beneath it.

Use this as a placement reference only. The example has no scale, dimension lines or separate drawings for the two sizes. Do not convert pixels to inches, assume a four-inch square or infer edge margins. Keep addresses out of fixtures. Require separate marked A6/A7 templates, face and flap limits, bleed, safe margins, barcode clearances and merged proof checks before production. An envelope substitution still requires a fresh review.

## Yellow Letter quarter-fold

Rob specified this sequence for the isolated test. Start with an 8.5 × 11-inch portrait sheet.
Use canary-yellow notepad paper or white paper. These are internal paper options. No customer selector is required.
Measure the sheet itself. Exclude any extra PDF area for bleed or crop marks.

| Step | Bring these edges together | Crease direction | Nominal width × height |
| --- | --- | --- | --- |
| 1. Fold in half vertically | Left and right | Parallel to the 11-inch edge | 4.25 × 11 inches |
| 2. Fold in half horizontally | Top and bottom | Perpendicular to the first crease | 4.25 × 5.5 inches |

The finished size is nominal. Redstone’s procedure and physical fit in both ivory A6 and ivory A7 remain unverified.
Do not infer fit from these dimensions. Keep layout, matching, insertion and written release on hold for supplier evidence.
The [local tests](../tests/orders/README.md#fold-verification) check the intermediate size because reversing the steps gives the same final size.

## Check Letter

Rob approved a [separate local test](../tests/orders/README.md#separate-check-letter). Use an 8.5 × 11-inch letter with a perforated sample check at the bottom.
Use a windowed #10 envelope. Redstone determines the fold. Do not specify a fold, machine setup or window offset in an order.
Do not copy the Yellow Letter fold or invitation envelope settings.

Use the same retail price as the Yellow Letter for equivalent quantities and options.
The test accepts fictional comparison prices only. Without a Yellow Letter rate, the price remains unknown.
Equal retail prices do not establish equal printer costs or an approved quote.

The mock window must expose the exact phrase “Pay to the order of”, recipient name, street and full city, state and ZIP.
Check each line against the expected fictional position. Check the rendered pixels as well as the extracted text.
Fail review if a field is missing, obscured, duplicated, incorrect, misaligned or outside the opening.
Use only fictional data. Mark all samples VOID and NON-NEGOTIABLE. Exclude account data, MICR, amounts and signatures.
The mock opening, type positions and perforation line are illustrative. No local match grants approval.

Rob reports that Redstone can produce similar work. Product-specific capability, templates, equipment and tolerances remain unverified.

## Supplier evidence

[Marquis accepted the sample PDF](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a280c4d9c1e774d) for 4 x 6 trim with 4.25 x 6.25 artwork and crop marks on a 5 x 7 sheet. Keep required fixed text and the return address in the artwork. He specified non-gloss 100# dull cover 4/1 for this sample because only one side had color. Preserve the P&L postage assumptions until Rob approves any change. A merged production proof remains unverified.

The [marked template](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a27b08d91027558) shows exactly 4 x 6 inches after cutting. Use ⅛ inch bleed per edge and keep copy ¼ inch inside trim. Read the cut marks on both sides of **postcard 6x4 safe.pdf**. On the back, reserve 4 inches wide by 2 inches high, flush right and bottom. Use the full label even though the shading measures about 1.97 inches high. Reserve the measured 0.80 by 0.84 inch postage area 0.25 inch from the top and right trim. Keep YLS's extra clearance until a merged proof verifies placement. Test long streets, units, ZIP+4, endorsement, recipient sequence and the barcode.

[Marquis confirmed](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a27c24aad397f5f) ¼ inch bleed on each side for 5 x 7 artwork, giving 5.5 x 7.5 inches overall. Use page two of **postcard 6x11 safe.pdf** for the 6 x 11 address block.

That 6 x 11 guide reserves the lower-right 4 by 2 inches, with ⅛ inch bleed and ¼ inch copy clearance. It supersedes the conflicting 6x11 Template.pdf. A 5 x 7 carrier sheet for a 4 x 6 card differs from a finished 5 x 7 card. Qualify each new format separately.

## Postcard pricing evidence

**B2 · December 21, 2026.** [Marquis quoted](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a299f07561ba3c5) the following USD per piece for 100# gloss or dull cover. Rob confirmed these are print costs only. Add postage separately, once. The four amounts match the private print inputs in [postcard-costs.ts](../lib/orders/postcard-costs.ts). [Marquis confirmed](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a29a6ea84b8f6ff) the same per-size price for 4/4, 4/1 and 1/1. Preserve the actual artwork and mode. Pricing alone does not enable new product options.

**Minimum order.** Marquis confirmed a $50 print-only minimum below 250 pieces because setup is unchanged. For 1–249 pieces use the greater of $50 and the print subtotal. From 250 use the print subtotal. Add postage once afterward. Recheck the final mailable count after exclusions. Both $50 for 200 and $33.75 for 250 printed 4 × 6 cards are intentional. Never add $50 as a surcharge. Confirm any grouping of separate jobs before pooling quantities.

| Finished size (inches) | December 21 print rate | Historical invoice evidence |
| --- | --- | --- |
| 4 × 6 | $0.135 | $0.135 for 100# dull 4/4 at [1,282](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a03f8691d053527), [4,633](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19fce32ea969b8d6) and [7,640](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a03f1ade54575f1) pieces. Same price for [8,816](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a0e9caaf534e1a6) and [11,382](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a154eb03c1aacd4) marked 4/4, and [3,623](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19dd04982e5189e2) and [3,749](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19d69af33300c1fc) marked dull cover. |
| 5 × 7 | $0.145 | [$0.135, 1,164 pieces](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a0f90bcb8377900), 100# dull 4/4. One-sided gloss cost $0.155 in [September 2025](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19963142bda1c403) and [March 2026](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19cfd661bea265ed). |
| 6 × 9 | $0.155 | [$0.135, 238 pieces](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a0f3f01bbbd6b8a), white 100# GL cover 4/4. |
| 6 × 11 | $0.170 | No matching invoice verified. |

- **One 4 × 6 product.** Rob confirmed that 4 × 6 and 4.25 × 6 refer to the same postcard. Include the [2,702-piece invoice labeled 4.25 × 6](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19ee1868c11adddb) at $0.135 for 100# dull 4/4 in the 4 × 6 history. Preserve the original label for audit. Map both to `postcard_4x6` for matching, pricing and reporting. Never create a separate product, rate or duplicate count. Keep the verified 4 × 6 trim and 4.25 × 6.25 artwork with bleed. An invoice alias cannot override file geometry.
- **Finishing and packages.** The quote added $0.01 per gloss side and [$0.03 for a Street View image](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/199bab8970a342fb). A [6 × 9 insert at $0.10](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19e89b092c29916f) and a [5 × 7 gloss card with an ivory A7 at $0.27](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19f851c617d949ad) involved different packages. Keep them separate from standalone rates.
- **Historical terms.** The [October 2025 quote](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/199bab6a214732b9) clarified the [September gloss wording](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1992b241a84a6937). Marquis [confirmed 100# stock](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/199bb266bb37658b). Do not stack the earlier gloss surcharge onto the new quote without confirmation. The [August 2025 minimum](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1989f84ffc4c3bde) of $150 below 500 is superseded for these postcards. The prior 238-piece invoice showed $32.13 for print. Preserve that record without applying historical exceptions to new orders.
- **Other costs.** All 12 invoices offset $42.50 data and prep with an equal credit. Some included $0.003 per piece for full-service handling. The [5 × 7 invoice](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a0f90bcb8377900) states cash, check or ACH pricing and a 3.5% addition for credit or debit cards. Confirm ongoing credits, applicable fees and payment terms. The [$25 packing quote](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19915802f7276f61) concerns ship-to-customer jobs. The separate $25 digital fee remains unresolved.
- **Development rule.** Keep 4/1 (color front, black back) and 4/4 (both sides color) separate. Do not apply $0.135 across sizes or infer discounts. Confirm any separate setup, volume and extra finishing charges. Reconcile fees and credits once before margin review and owner approval. This evidence does not authorize changing customer quotes or checkout.

## YLS batching and small orders

**Rob’s business rules · December 21 · B2 / P0.0b.** YLS may plan one compatible production order from several small orders or include a larger order. Group Standard with Standard and eligible First Class with First Class before submission. Keep specifications, actual size, stock, envelope, finishing, postage method and deadlines compatible. Never downgrade service. Redstone co-mingling is a separate potential Standard-only postage discount for letters and postcards. It does not remove printing minimums.

Use a default customer threshold of 250 pieces for letters and postcards. Forever stamps and isolated YLS Mail Tracking require individual processing and one $50 customer fee under 250, regardless of the number of restrictions. Other tracking may qualify if reporting stays private. At 250 or more there is no small-order fee. Recalculate and disclose the fee, reason, service and timing before payment. Keep this fee distinct from the supplier print floor.

**Rob’s revised December 22 decision.** For eligible small orders, free Economy keeps looking for compatible work until matched or the customer leaves Economy. Notify waiting customers on days 4–5 and alert Rob on day 6. Day 7 is a check-in. Authorized administrators may change the business-day interval to that first check-in. Explain at checkout, in order status and in that notice that matching continues indefinitely without a reply. Offer free continued waiting, an explicit $50 Priority upgrade or cancellation with a full refund. Keep the choices available in the dashboard. Remind the customer weekly while still waiting. Stop reminders on match or exit. Prevent duplicates and conflicting simultaneous decisions. Silence alone never causes a hold, fee, cancellation or refund. Waiting cannot extend payment authorization. Economy has no guaranteed mailing date.

Priority promises mailing within three business days after proof approval and confirmed payment, subject to verified production capacity and cutoffs before launch. For a late upgrade, show a feasible new deadline and exact fee before consent. Require confirmed payment once. A verified administrator may waive the fee and plan individual processing when the estimated contribution stays positive. Show the estimate and record the waiver. Keep the original proof deadline, authorization expiry, confirmed capture and separate manual supplier approvals in force. All actions and notices remain simulated.

Keep artwork, lists, proof decisions, payment, invoices, status and tracking separate per order. Use the earliest safe release cutoff and alert Rob to deadlines and losses. A guarantee cannot depend on a future match. Verify supplier support for combined production, list mapping, independent work across customers, letter minimum, qualification, calendar and lead time before live use. The [staff rehearsal](../docs/yls-batching.md) is local. Public disclosures, permanent settings, timing promises and live release need separate approval.

## Postage reconciliation

**B2 / P0.0b · December 21, 2026.** Use [Marquis's correction](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a29a6ea84b8f6ff) together with his [initial schedule](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a29a204bb1daf04). The correction supersedes $0.74. The earlier spreadsheet comparison confused out-the-door pricing with postage. Do not use customer totals as costs or add printing to them. Keep supplier printing, minimum adjustment, postage, other charges and customer prices separate.

| Postcard and service | Mailable pieces | Postage per piece | Maximum for estimating |
| --- | --- | --- | --- |
| 3.5 × 5 through 6 × 9, full-rate stamps | 1–199 | $0.65 | $0.65 |
| Same sizes, First Class non-presort | 200–499 | $0.65 | $0.65 |
| Same sizes, First Class presort | 500+ eligible | $0.453–$0.495 | $0.495 |
| Same sizes, Standard | 200+ eligible | $0.3958–$0.467 | $0.467 |
| 6 × 11, full-rate stamps or non-presort | When applicable | $0.82 | $0.82 |
| 6 × 11, letter-like presort | When eligible | $0.621–$0.707 | $0.707 |

Rob supplied letter postage caps of $0.47 Standard and $0.82 First Class. Confirm 6 × 11 Standard terms, class and presort thresholds separately. Do not inherit smaller-card rates or assume every job qualifies. If presort is uncertain, use a supported full-rate scenario for planning and flag review. No Standard rate was quoted below 200 pieces for smaller cards.

**Planning only.** Use the maximum of the applicable range for internal profitability, with the source, date and eligibility recorded. Never promise the exact bill. Preserve four decimal places through multiplication and round at the order level. The [legacy estimator](../lib/orders/postcard-costs.ts) and [service eligibility rules](../lib/orders/pricing.ts) use a 250-piece boundary. That print threshold cannot establish postage eligibility. Reconcile before publication. No application or customer pricing change is implied.

**Fictional checks.** Test 199/200, 249/250 and 499/500 after exclusions, both 4 × 6 labels, 6 × 9 versus 6 × 11 and unavailable classes. For eligible 4 × 6 First Class, 200 pieces cost $50 print plus $130 postage, or $180. At 250 pieces the total is $33.75 plus $162.50, or $196.25. At 500 qualifying presorted pieces budget $67.50 plus $247.50, or $315. These amounts exclude other charges.

### ZIP+4 distribution for estimates

**Local automatic review.** [Classify the approved fictional revision](../docs/postage-estimate-review.md#automatic-presort-review) as eligible, ineligible or requiring review. Rebuild the mailable count and verify separate preparation evidence for the exact tenant, order, job, revision, distribution, class, size and mailing date. Never infer eligibility from a caller flag, quantity, ZIP concentration, another customer or historical price. Hold incomplete lists. With uncertain eligibility, use only a supported same-class full-rate scenario and flag review. Otherwise hold. Budget the applicable maximum without a cushion. Verify the rules and evidence with Redstone before real use.

Marquis needs exact nine-digit ZIP Codes and the piece count at each code. Use the [AccuZIP validation requirements](../docs/accuzip-integration.md#postage-inputs) to derive counts from the approved final mailing. Validate that counts sum to mailable pieces. Recompute after corrections, list changes or exclusions. Keep unmatched pieces visible for review. A distribution alone cannot establish Redstone's charge. Confirm the required input format, job parameters and pricing response before any external handoff. Compare estimates with supplier quotes and invoices.

## Current API evidence

Reviewed the signed-in [Redstone API guide](https://redstonemail.com/apis/documentation) on December 17. The July R 631-1 PDF and August troubleshooting notes are historical. No request was sent during the December 17 review. See the [December 27 fictional order](#first-connected-fictional-order) for subsequent evidence.

| Documented capability | Remaining check |
|---|---|
| Sections 2–6 accept flat or wrapped orders. The field list is strict. Use a unique company-scoped ID, integer quantity, notes and direct file URLs. For Post Card supply height 4 and width 6. Both color codes are listed. | YLS requires data and artwork even where artwork is optional. Confirm private signed downloads, CSV fields, stamp versus permit, job notes, 4/1 and 4/4 costs, minimums and setup. |
| Sections 7–12 describe sandbox mode. Test credentials force test orders. A production credential with a missing or false test flag can create a real order. Test orders are stored. | Travis described the supported test workflow below. Confirm current isolation before any connected rehearsal. See the [testing switch](#december-22-testing-switch). |
| Create Order returns HTTP 201 with success, environment and the supplied external ID. The sandbox example adds a job ID, test flag and order URL. Redstone checks duplicate IDs before file download. | The production example lacks a supplier job number. No lookup or replay guarantee is specified for a lost reply. Keep one reservation and reconcile the exact files before any retry. |
| Sections 13–17 require Redstone to configure each HTTPS callback. Due dates, status and tracking are one-way. Proof delivery uses a form POST to the configured proof_url with Proofs[key], Proofs[urls], optional notes and optional data_print_file URLs. | Verify source authentication, exact array encoding, job and revision binding, proof record coverage, file expiry, retries, acknowledgments and retrieval of missed deliveries. The example lacks a trusted order and revision. Never infer them from filenames or arrival time. |
| Section 18 documents form POST to /apis/approveDenyProof with the current key and boolean accepted. Denial needs a reason, returns the job to Pre-Print and invalidates the old key. Approval is timestamped and advances production. Approved proofs cannot receive another decision. | Confirm that YLS has a mandatory hold before printing or mailing, that API approval counts as written approval, and how to verify current keys, supersession and uncertain decision receipts. No documented guarantee covers all of these. |

The API can deliver proofs and decisions without an email bridge. It does not establish an email attachment protocol or a reliable polling fallback. Keep manual supplier reconciliation available. A drafted correction always requires Rob's review and approval. Never send automatically.

### December 21 API reply

Rob relayed [Travis Terwilliger's response](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a29a2c3c1b533f9). His [second reply](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a29a7093312b909) confirms the sandbox default, costs and automation support.
The following describes supplier statements. See [connected evidence](#first-connected-fictional-order) for the narrower set verified so far.

| Topic | Supplier response | Remaining condition |
| --- | --- | --- |
| Test environment | Travis can provision a key for the existing job-board account. Sandbox is the default until YLS confirms production. Sandbox orders, statuses, proofs, changes and approvals are free without live fulfillment. API access itself is free. Campaign printing, postage and job options are billable. | Verify the current environment for the exact account key on every call. Production remains unauthorized. Never store a key in source, logs or examples. |
| Duplicate and lost submission | The unique YLS order number prevents duplicate orders. Lookup by that number is under review. | Retain the original reservation and files. A timeout or duplicate response never establishes the exact job and revision. Reconcile before considering any retry. |
| Notification | A form submission contains `job_id` for Redstone's job, `Proofs.key` for the approval request, `Proofs.urls` for the PDFs and `Proofs.notes`. | YLS order number inclusion remains open. Confirm authentication, exact encoding and one independent mapping to the current order, revision and complete files. |
| Correction | Programmatic rejection accepts correction notes, invalidates the old key and returns the order for correction. A new key and approval are required for the revised proof. | Verify the decision receipt and bind the new key to the current revision. Keep Rob's review of corrections. |
| Approval and release | Travis permits programmatic proof retrieval, approval and denial. Order release is supported. | Confirm the exact effect on portal release and payment authorization, the email requirement, holds and preproduction costs. Retain the manual release gate. |

The sample form notification contains Redstone's job ID and the current decision key. Treat the key as a secret, never as proof of sender identity. Travis is reviewing lookup after timeouts and inclusion of the YLS order number. His example does not verify a live delivery. Artwork examples and campaign costs go to the account representative.
Keep customer proof approval, confirmed capture, supplier proof acceptance,
supplier payment authority and order release separate. No live action follows from a callback.

### December 22 testing switch

[Travis reported](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a29ee0dc6873e10) that Testing was enabled for the YLS company at that time. He said test jobs are visible only to users of this account. **The same key can submit production orders if Redstone switches Testing off.** The December 21 assurance of free testing applies only to test operations. An old email, the portal hostname and a local test flag cannot establish current isolation.

Rob’s original preflight conditions are recorded below. He subsequently approved the [first connected fictional order](#first-connected-fictional-order) using the request-level test control.

1. Compare the existing local key privately with the key on the authenticated YLS development company profile. Record only the result. Never paste, log, record or display either credential.
2. Independently verify that Redstone currently enforces Testing for that key. Confirm the exact destination and test-only behavior before sending any request. Recheck before each action. No order or decision may serve as a probe.
3. Keep the YLS live handoff blocked. Use fictional material only. Where safe, verify one unique submission, status, proof retrieval, correction, revised proof and test approval. Check matching receipts, stale decisions and revision identity. Keep payment, production release, printing and mailing disabled.
4. Stop on a mismatch, unknown mode, ambiguous destination or missing receipt. Reconcile the original reference before considering a retry. See [verification status](../docs/development-history.md#redstone-test-preflight).

### December 27 account check

The signed-in YLS development profile key matched the existing local key. The [development guide](https://development.redstonemail.com/apis/documentation) lists `https://redstonemail.com/apis/createOrder` for orders. The YLS client resolves to that exact address and requests testing. It is a shared destination. Section 7 says a test credential forces a test order. A production credential also accepts a test request with `api_test` set to true. A missing or false request flag on a production credential can create a live order. A test response cannot establish the account restriction in advance.

The signed-in company profile and settings did not show the current Testing setting. The guide did not identify a read-only mode check. The [December 22 reply](#december-22-testing-switch) remains historical evidence. Request a way to verify the account setting without creating a job. Never include the key in correspondence.

The guide shows a separate development host for proof decisions. Do not derive its address from the order host or assume the same isolation. Before each connected step, confirm the applicable test-only behavior, fictional file access and callback routing.

### First connected fictional order

Rob approved using the [documented Boolean test setting](#december-27-account-check), the matched key and the confirmed create-order address. This changed the earlier requirement to observe the account switch for this specific test. The switch itself is still unobserved. Keep the application’s live handoff disabled. Never omit the Boolean, accept a string, follow a redirect or retry on an uncertain result.

The single fictional 4 x 6 request used two non-deliverable records and the previously accepted sample with 4/1 and 100# dull cover in the instructions. The transmitted JSON contained `api_test: true`. Redstone returned HTTP 201, success, the exact YLS reference, a supplier job identifier, `environment: sandbox` and `data.api_test: true`. The development board showed an API Test order with two pieces. The detail page showed Pending and explicitly barred production. One data file and one art file appeared. The Proof tab showed zero files.

Use [the original test](../docs/development-history.md#first-connected-redstone-test) for follow-up. Do not create another order or release this one to obtain a proof. Confirm how Redstone can generate a test-only proof while the hold remains in place. Verify delivery, current revision, rejection with notes, corrected proof, approval receipt and the separate decision destination before relying on automation. No actual rates, payment behavior, dispatch, production or mailing were tested.

## Locally tested scope

Only a fictional landscape card exercises simulated pricing, payment and dispatch. The Yellow Letter stops at a local content proof and manual review.
Derive the postcard print option from supported visible back artwork before quote approval. A neutral back uses a black sender and 4/1. Keep colored backs in 4/4. The historical supplier designation applies to that specific sample. Never recolor an approved file to change its cost. The two simulations use distinct artwork. Keep all supplier mappings provisional until verified. See [evidence and limits](../docs/development-history.md#redstone-proof-preparation-and-comparison).

<a id="next-email-to-marquis"></a>

## Outstanding supplier evidence

**Check Letter.** Verify the exact #10 window template and permitted movement, printable boundaries, bottom perforation, paper and supplier job options.
Obtain a product-specific non-negotiable merged proof. Verify the actual folded and inserted result, matching, postage and barcode clearances with Redstone.
Confirm costs, minimums, setup, equipment compatibility, proof hold, revision identity and written release separately. No outreach is authorized.

**Yellow Letter and both ivory sizes.** Verify supplier product codes, actual dimensions, stock names, availability and the method for confirming stockouts.
Obtain marked boundaries, address placement, flap restrictions and barcode clearance for each size.
Verify the [required folding sequence](#yellow-letter-quarter-fold), both paper stocks and actual fit for each envelope with Redstone.
Confirm matching options, barcode placement, insertion, rates, postage, minimums and fees.
Verify a matched letter and envelope proof, revision identity, enforced hold and written release. The local template cannot establish any of these.
These are tracking items. They do not authorize another email.

**Partial response.** Rob sent the [December 17 questions](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a28269fa5c38d74) and the [December 21 follow-up to Marquis and Travis](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a299e0f80331606). [Marquis replied](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a299f07561ba3c5) on items 1 and 4. [Travis answered in part](#december-21-api-reply). Rob subsequently authorized only the [conditional test rehearsal](#december-22-testing-switch). No production activation is authorized.

1. Marquis will have graphics prepare marked A6/A7 templates. [Placement guidance](#invitation-envelope-guidance) remains provisional until received and checked.
2. [The first test order was accepted](#first-connected-fictional-order). Verify test-only proof generation without a release. Request a read-only account mode check. Recheck isolation for each action.
3. Confirm how to look up a timed-out submission using our order number before considering a retry.
4. [Rates, color parity and print minimum confirmed](#postcard-pricing-evidence). Verify additional fees, volume discounts and unresolved [postage terms](#postage-reconciliation).
5. The email footer requires written proof approval by email. Obtain an explicit exception before substituting an API decision. Confirm supplier payment authorization, website order approval and production effects. If separate, identify the order approval operation and receipt.
6. Verify replacement keys, approval receipts and the mandatory hold through corrections. Obtain a fictional or redacted notification that matches the order, revision and sample artwork/proof pairs. See [proof evidence and checks](redstone-proof-review.md#supplier-approval-and-revision-checks).

**Outstanding supplier request · Matching API notification example.** Obtain the actual example form payload for the same fictional 4 x 6 merged proof and proof record. Ask for safe placeholders for secrets, private links and acceptance keys. Match the notification to the order, file, revision and current decision. Confirm how to recognize retries, a replaced proof and an uncertain receipt. A generic guide example cannot verify this association. Keep the request open with the existing follow-up.

**Separate list licensing dependency · B7 / P2.3.** On December 21 Rob relayed that Matt Birch had escalated Melissa's unanswered compliance request. His hoped-for end-of-day update supplied no terms or approval. Keep the single-mailing restriction and hold real licensed-data use pending written disclosure, single-use definition, retention, deletion and processor terms. Do not treat a printer approval as data-use permission.

## December 2026 holiday availability

Marquis reported limited administrative staffing on December 24 and 31. Offices close December 25, 2026 and January 1, 2027. Normal operations resume December 28 and January 4 respectively. Account for possible review delays. These dates do not establish press schedules or change approval deadlines.

## Release controls

Customer approves the exact proof → capture payment → confirm capture → submit for proof preparation only → verify the latest Redstone proof → authorize production in writing. Rob requires that final approval before printing or mailing. Supplier acceptance of a file does not grant production approval. Keep all production submissions disabled until Redstone verifies the hold and Rob separately authorizes the action. A note in the payload cannot enforce a hold. Recheck payment, exclusions, approval validity, cancellation and all holds before both handoff and production. Hold uncertain submissions and decisions for review. Reconcile the original reference before any retry.
