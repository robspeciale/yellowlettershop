# Software requirements for a future expansion

[Research index](README.md) · [Specifications](production-specifications.md) · [Question IDs](supplier-questions.md) · [Proposed sequence](expansion-roadmap.md)

**Decision rule.** Sell the customer a goal and an exact approved print configuration. Templates can share a configuration. A new template does not grant new paper, ink, artwork, postal or supplier capabilities. These are design recommendations for Y1–Y6 after relevant [P0 and release checks](../../ylsbrain/knowledge/roadmap.md#delivery-sequence). No implementation, schema change or launch authorization is implied.

## Present boundaries

| Verified in the project | Consequence |
|---|---|
| [Designer sizes](../../components/designer/mail-spec.ts) include 4 × 6, 6 × 9, 6 × 11 and letter, at 100 design units/inch and 300 print DPI. [Designer types](../../types/designer.ts) and [presets](../../components/designer/designer-templates.ts) cover more than the candidate renderer. | Build actual 5 × 7 geometry. Only landscape 4 × 6 has this module's address reserves. Never scale them to another size. |
| [4 × 6 constraints](../../lib/orders/postcard-4x6.ts) permit plain text and simple shapes with limited typography. [Print mode](../../lib/orders/postcard-print.ts) depends on back artwork. [Production products](../../lib/orders/production-check.ts) is empty. | Text-only offer first. Photo, handwriting fonts, QR, rotated panels, variable art, uploads and new stocks need specific acceptance evidence. Keep the white postal side and actual color instructions. |
| [Redstone mapping](../../lib/fulfillment/redstone-core.ts) covers four card sizes and letters with one insert. Snap Pack and Self Mailer are type names without an implemented format mapping. [Dispatch package](../../lib/fulfillment/dispatch-package.ts) is constrained to verified inputs. | No safe automatic route for a kit, fold, route file, custom envelope or multi-recipient variable artwork today. Do not pass unsupported requests in loose notes or assume Will Call means shipment. |
| [Checkout](../../lib/orders/trusted-checkout.ts) rejects scheduled, split and recurring campaigns. [Campaign service](../../lib/campaigns/enhanced-campaign-service.ts) does not establish a live execution path. | Offer customer-initiated copies after P0. Treat each follow-up as a separately reviewed order. |
| [Combined comparison](../../lib/fulfillment/combined-proof.ts) supports fictional letter and 4 × 6 cases. [December 28 results](../../docs/development-history.md#combined-printer-proof-comparison) document 9 letter pages and 6 postcard pages for three recipients per exercise. | Reuse the evidence model. Real supplier layouts, callbacks, matching, mixed components and production approval remain open. |

## Customer path

1. **Browse** · Put Letters, Postcards and Services in Shop. Add “Find a template” by goal, industry, occasion and stage. Feature Investor follow-up, Book a service and Invite to an event. Keep unavailable formats out of checkout. A future interest list needs explicit consent.
2. **Compare** · Show finished size, what is in the envelope, which faces print, the buyer's required data, an accessible preview, timing and an example total for the entered quantity. Explain what validation covers. Avoid an extra fee for included work.
3. **Choose** · Offer only compatible stock, finish, color, envelope preference, class, payment method for postage, deadline and tracking options. Explain stock substitution and renewed approval. Keep the buyer's mailing class fixed. Suppress combinations without approved terms.
4. **Design** · Use a versioned original template, a supported blank layout or approved upload. Show actual front, back, flap and enclosure previews as applicable. Protect postage, barcode, address, match, window, glue, crease and cut areas from editing. Let customers review the finished state without choosing machine folds.
5. **Prepare data** · Addressed mail uses an owned list, manual record or permitted saved selection. Deduplicate, validate, apply exclusions and show final counts and reasons. Separate the delivery address from the property being discussed. Do not repurpose the mailing street as a property field. Stop on unknown rights or data loss.
6. **Review and buy** · Recalculate before approval. Show the delivered-to-printer quantity, item amount, service, included work, shipping where relevant, applicable fee and total. State the wait and cutoff. Require a new approval on material changes. Track proof, payment, supplier preparation, approval, mailing and exceptions separately.
7. **Repeat** · Copy a historical snapshot into a new draft. Recheck availability, rights, offer expiry, suppression, postal service and current prices. Exclude respondents or declined contacts when instructed and documented. Never reuse payment, a supplier key or old consent as a new order.

## Configuration and list contracts

| Record | Minimum data and checks |
|---|---|
| Product revision | Supplier and plant, fulfillment mode, explicit job codes and units, flat and finished geometry, tolerances, stock/caliper, coating, ink per side, fold/perf/seal, component roles and count, allowed postal methods, minimum and maximum. Reject ambiguous matches. |
| Template revision | Original asset rights, brand owner, compatible product revision, named fields, permitted substitutions, typography, safe zones, real previews, accessibility text and approval history. Preserve past order snapshots after retirement. |
| Mailing and artwork | Keep recipient row ID, sender, delivery address, optional validated property reference and campaign code separate. Current export covers first/last name, two address lines, city, state, ZIP and company. Hold changed characters or truncation. Require T6 for extra fields. |
| Route campaign | Separate dated ZIP and route selection, residential/mixed coverage, count source, route changes, entry location, facing slips and deposit evidence. Do not invent personal rows. Reject a route when mandatory exclusions cannot be respected. |
| Ship or digital | Prepared shipment needs destination, quantity, weight, contents and tracking. Unaddressed print needs quantity and a shipping destination only for delivery. Digital requires permitted export, secure delivery and zero printer submissions. |
| Quote | Immutable retail revision, supplier estimate revision, currency, final quantity, eligibility evidence, fees, tax treatment, delivery window, expiry and approval fingerprint tied to artwork and list. Never expose supplier costs to buyers. |

## Smart Batch Planner

The [group key](../../lib/orders/batch-planner.ts) uses product, envelope, print mode, format, stock, finishing, class and method. [Simulation policy](../../docs/yls-batching.md#planning-rules) controls timing and eligibility. The [planner](../../lib/orders/smart-batch.ts) limits local rehearsal to 1,000 orders and compares selected approaches above six ready orders. [Costing](../../lib/orders/smart-cost.ts) handles fictional 4 × 6 dull or gloss only. Never label a partial comparison optimal.

- **Confirmed print terms** · [Rob confirmed](supplier-questions.md#commercial-evidence) that Redstone can combine orders with identical production specifications despite different artwork and mailing lists. Sum the eligible pieces after exclusions for printing minimums and volume discounts. Apply the print minimum once per run. Allow $0 in additional setup or artwork fees per design.
- **Good candidate** · Start with static 4 × 6 orders and overlapping release windows. Preserve each order’s artwork, list, proof, approvals, charges, tracking and credits. Verify that separation with Travis (T7) before live use.
- **Potentially compatible** · Group repeat letters, 5 × 7 and 6 × 9 cards separately by specification. Check plant, envelope, feed sequence, insert, mask, fold, seal and matching requirements. Track artwork revisions per order. Extend cost support first. Keep 5 × 7 base and volume rates pending Marquis’s reply (M1).
- **Separate by default** · Forever stamps, isolated tracking, route coverage, response permits, custom cuts, mixed kits and fixed dates without slack. A scheduled order must never wait for a match.
- Compare standalone and combined costs. Include validation, payment, YLS labor, support, postage and adjustments. Verify discount calculations and postage eligibility separately (M2). Show “Needs review” for unknown required inputs. Compare net dollars and orders meeting deadlines. Count customer fees once and keep customer prices separate from supplier discounts.
- Test 199/200, 249/250, 499/500 and volume tiers after exclusions. The first Economy check-in defaults to business day seven. Continued waiting is free. Cancellation or a paid upgrade requires a decision. Silence never authorizes payment. See [small-order terms](../../docs/yls-batching.md#customer-terms-for-the-simulation).

## Proof and integration acceptance

| Stage | Requirement and negative test |
|---|---|
| Customer reference | Freeze exact content, list, field mapping, dimensions, side order, component versions and price. Independently construct expected text per recipient. Reject unresolved fields, illegal characters, overflow or current exclusions. |
| Supplier handoff | Verify an enforced supplier hold before transferring any files. Require a unique reserved order reference and test-only evidence where authorized. Validate supplier fields strictly. Use private expiring file access, record file digests and match receipts. A timeout or duplicate goes to reconciliation before any retry. |
| Received proof | Authenticate the notification. Match job, revision, current key, page map and complete file set to the original. Verify every row, side and insert, including repeated static art. A sample page or filename cannot prove correctness. |
| Comparison | Check page boxes, orientation, extracted values and rendered pixels. Compare authorized variable zones against independently expected data. Verify window exposure, expected postal additions and code destination. Never ignore an entire address zone or accept unknown marks. Keep differences visible to authorized staff. |
| Physical assembly | Require a real sample before qualification. Inspect folds, window drift, glare, color, bleed, cut, tab adhesion, tear, insertion sequence and final weight. A matching PDF cannot verify these. |
| Correction and recovery | A new revision invalidates all prior decisions for reuse. Preserve history. Compare the entire replacement. Hold duplicate, missing, stale, reordered, shifted, unreadable, cross-order or ambiguous files. Test restart, restored backup and conflicting staff actions. |
| Both release checks | Immediately before proof preparation and again before written approval, recheck current exclusions including saved lists, approval validity, cancellations, refunds, confirmed capture and holds. A late exclusion stops the order. Never silently change approved recipients. |
| Approval and release | Follow the [owner's sequence](../../ylsbrain/knowledge/roadmap.md#decision-register). Customer proof approval, capture, confirmed capture, proof preparation only, current supplier proof review, written email approval and separate portal approval. Retain manual stops until equivalence and effects are established. A visual match cannot trigger release. |

[Supplier evidence](../redstone-requirements.md#first-connected-fictional-order) establishes one test receipt and uploads. [Local proof controls](../redstone-proof-review.md) document simulations. No connected rehearsal, live action or deployment is authorized here.

## Administrative and measurement controls

- Let authorized staff inspect the current specification, quote, expected contribution, supplier version, test evidence, effective dates and expiry. Require explicit approval to activate a combination. Provide an immediate pause by product, plant or rate. A pause preserves paid jobs for reconciliation.
- Maintain a correction queue with reasons, redacted comparison, revision history, owner and deadlines. Keep least-privilege access and an audit trail. Separate viewing from release authority. Avoid raw recipient data, private URLs and secrets in logs.
- Distinguish postal scans, QR scans, calls, booked appointments, revenue, returns and opt-outs. Start with campaign codes recorded by the buyer. Later use opaque, expiring identifiers, verified destinations and tenant-scoped dashboards. Verify code readability on actual prints. No individual tracking by default.
- Before rollout check keyboard navigation, mobile previews, readable totals, missing-list, invalid-file, stockout, stale-quote, payment-interruption and correction states. Confirm no hidden option can be ordered directly. Retire a variant by disabling new quotes and retaining historical evidence.
