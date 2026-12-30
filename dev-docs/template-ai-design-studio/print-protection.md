# Proof access and print protection

[Studio review](README.md) · [Decisions](decisions-and-open-questions.md) · Planning only · December 28, 2026

**Customer rule.** No unrestricted print-ready PDF before payment. Digital downloads are deferred. A paid mailing does not yet grant a separate export right. The proposed first release has no customer-facing clean export at any stage. Customers must still see, approve or reject an accurate proof before capture.

## Three paths to cover

| Customer path | Verified in code | Proposed treatment |
|---|---|---|
| Designer | [Preview dialog](../../components/designer/preview-modal.tsx) fetches PDF bytes and offers Download PDF. [Preview API](../../app/api/design/preview/route.ts) returns dimensions and 300 DPI metadata. [Renderer](../../app/api/design/preview/_render/pdf-renderer.ts) supports bleed and crop marks. | Deliver a marked review rendition only. Keep the PDF viewer where practical. A browser overlay or hidden download link leaves the underlying bytes available. |
| Checkout | [Sample route](../../app/api/orders/proof/route.ts) renders the trusted draft and registers a sample. [Temporary delivery](../../lib/orders/temporary-preview.ts) checks ownership and expiry. [Review record](../../lib/orders/checkout-review.ts) binds document, price, pages and exact PDF. | Label first-recipient samples explicitly. A sample cannot validate every recipient. Keep owner, page coverage, time and price checks. |
| Submitted order | [Proof generation](../../lib/orders/generate-proof.ts) runs during payment authorization, before capture. [Owner route](../../app/api/orders/[orderId]/proof/route.ts) serves the revision. [Order review](../../components/orders/order-proof.tsx) supports download. | Protect current and historical views, repeat access and email links. Payment authorization is a temporary hold. Keep review and correction available without releasing the original. |

These are code findings. They establish routes to PDF bytes. They do not establish that every PDF is printable by another vendor or that any customer misused it.

## Proposed approval record

1. Freeze the private original, product and artwork versions, asset references, sender, recipient scope and quote. Give the original an immutable file fingerprint. Keep private production files inaccessible to the customer, including through direct storage access.
2. Generate the customer view on the server from that exact revision. Use marked, flattened review pages without embedded clean files, removable layers, original attachments or press marks for export. Preserve position, page count, legibility, zoom and visible content. Offer accessible review text without sharing a production file.
3. Bind both file fingerprints, transformation version, page and side mapping, proof purpose, owner, draft or order, approval state and time. Verify that the comparison accounts for only the intentional review treatment. Any missing or changed content stops approval.
4. Record which protected revision the customer actually reviewed. Recheck both files and the binding before approval, capture and printer preparation. A re-render that changes content, list, quote or assets invalidates the earlier review. Reissue the correct proof and require fresh approval.
5. Send only the verified production material to the authorized fulfillment process. Keep customer approval, actual capture, supplier proof preparation, internal proof comparison, written approval and portal release distinct. No automated release.

**Critical compatibility issue.** [Checkout](../../lib/orders/checkout-review.ts) checks the PDF fingerprint. For 4 × 6, [official generation](../../lib/orders/generate-proof.ts) and [current mailing](../../lib/orders/current-mailing.ts) expect the checkout and official original to match. The [approval route](../../app/api/orders/[orderId]/approve/route.ts) checks the current revision. [Dispatch](../../lib/fulfillment/dispatch-package.ts) requires the exact approved proof and quote. Changing one PDF breaks that chain. Preserve the original checks and add separate evidence for the review copy. Version the transition. Never reinterpret a historical approval as approval of different bytes.

## Release checks and recovery

- Inspect the actual files delivered through editor, checkout, order history, current order, direct links, browser cache and retries. Test signed-out access, another customer, changed account, expired links, payment hold, cancellation, refund and old revision.
- Independently compare visible text, positions, orientation, dimensions and page order against the private original. Check the smallest copy under the mark. Reject an obscured address, missing face or mismatched customer. Verify keyboard, zoom and screen reader access.
- Change one fingerprint, asset, page or quote at a time. Approval must fail. Verify that a marked copy cannot enter printer preparation. A failed transformation cannot fall back to a clean PDF.
- Preserve old files and receipts. Where no safe verified view exists, hold that action for staff review. A rollback may disable new previews or orders but cannot restore unrestricted unpaid access. Preserve existing rejection, support and payment recovery paths.
- Record limitations honestly. Users can capture visible content. The enforceable objective is withholding clean production files and protected assets.

Future regressions include [temporary previews](../../tests/orders/temporary-preview.test.ts), [checkout evidence](../../tests/orders/checkout-review.fixture.ts), [postcard proofs](../../tests/orders/postcard-proof.fixture.ts), [owner access](../../tests/orders/customer-proof.test.ts), [approval](../../tests/orders/order-proof.test.ts) and [printer references](../../tests/fulfillment/proof-reference.test.ts). Coordinate with P0.5 and G3 before any shared edit. This document changes no access or order behavior.
