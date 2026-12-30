# Existing designer assessment

[Studio review](README.md) · [Decisions](decisions-and-open-questions.md) · Planning only · December 28, 2026

**Keep the editor.** The missing link is a reliable way to open the exact published layout as an independent draft, preserve it through sign-in and prove what will print.

## Scope of this review

Read-only review of local YLS working files on December 28 Eastern. The starting Git revision was `957c4a9` on `codex/repair-customer-orders`. The working tree includes concurrent work, so that revision alone cannot reproduce this snapshot. The [master roadmap](../../ylsbrain/knowledge/roadmap.md) was at 2026-12-28.16. The [implementation notes](../implementation-status.md) supply context. Local source takes precedence for current behavior.

[Package manifest](../../package.json) and [test workflow](../../.github/workflows/test.yml) show Next.js 15, React 18, TypeScript, Supabase, Stripe and Mocha. No app, migration, supplier, hosted-policy or browser tests ran for this assessment. Linked tests identify regression coverage to inspect when authorized.

## Follow one selected design

| Step | Current evidence | Consequence for Studio |
|---|---|---|
| Browse | The [public gallery](../../app/templates/page.tsx) filters [static data](../../data/templates-data.ts). The [grid](../../components/templates/template-grid.tsx) shows Use Template without a selection handler. The [dashboard](../../app/dashboard/templates/page.tsx) uses mock templates. | One approved source should supply public previews and authorized copies. A displayed card is no evidence of a usable design. |
| Start an order | The [new order entry](../../app/orders/new/page.tsx) accepts a template ID but starts the gallery path with empty design data. [Customize](../../app/design/customize/page.tsx) recovers saved pages or requests a currently available [blank](../../lib/orders/product-catalog.ts). | Resolve a specific template version before editing. Missing references must give a useful choice and preserve the old draft. |
| Pick a preset | [Built-ins](../../components/designer/designer-templates.ts) map Real Estate Flyer and Yellow Letter to letter, Postcard Offer to 6 × 9. Unknown IDs can select the first preset. The [document hook](../../hooks/use-designer-document.ts) applies current orientation after building a portrait preset. | Preserve existing drafts. Require an explicit format, orientation and revision for new copies. Never relabel the 6 × 9 preset as a 4 × 6. |
| Edit | [DesignerDocument](../../types/designer.ts) holds front and back, backgrounds, text, images, graphics, QR, tables and postage. The [hook](../../hooks/use-designer-document.ts) maintains editing history. [Checks](../../components/designer/preflight/preflight-rules.ts) cover placeholders, empty text, safe areas, resolution and reserved zones. | Reuse the document, canvas, history and checks. Add field roles, permissions and constraints alongside them. Customer-editable locks alone cannot protect print regions. |
| Save | [Save API](../../app/api/design/save/route.ts) authenticates and persists customer design data. Element objects accept extra properties. Current updates scope by owner without an expected draft version in the request contract. | Validate generated elements strictly, normalize supported properties and require an expected revision for conflict-sensitive writes. |
| Restore | [Private account](../../components/auth/private-account.tsx) verifies identity. [Autosave](../../hooks/use-designer-autosave.ts) waits about three seconds. Recovery keys include owner and an order draft or standalone slot. | A separate [guest workspace](guest-design-workflow.md) must cover multiple drafts and flush before authentication. Do not appropriate an unowned legacy copy. |
| Approve | [Temporary preview](../../lib/orders/temporary-preview.ts) and [official proof](../../lib/orders/generate-proof.ts) serve different review stages. [Checkout review](../../lib/orders/checkout-review.ts) checks exact bytes. | Separate protected customer views from production files across every path. See [proof findings](print-protection.md). |

## Storage and access mismatch

The [template endpoint](../../app/api/templates/[templateId]/route.ts) references `mail_templates` and a subscription check. Local [generated types](../../types/supabase.ts) and [baseline](../../supabase/migrations/20260101000001_baseline_design_templates.sql) instead describe `design_templates.template_data` and private `saved_designs.design_data`. The [policy migration](../../supabase/migrations/20260613010000_fix_rls_pii.sql) scopes active template browsing to authenticated users.

Reconcile consumers, deployed schema and access before choosing persistence. Keep the transactional model. Publish a small public gallery view without exposing raw template rows or private user drafts. The [asset API](../../app/api/assets/route.ts) can return signed links. An [asset migration](../../supabase/migrations/20260616000500_assets_storage_bucket.sql) declares public reads. Verify actual policy before storing confidential assets. No assumption of hosted exposure.

## Product and proof boundaries

| Area | Current local boundary | Planning consequence |
|---|---|---|
| Formats | [Mail dimensions](../../components/designer/mail-spec.ts) cover 4 × 6, 6 × 9, 6 × 11 and letter. The [Redstone mapping](../../lib/fulfillment/redstone-core.ts) also recognizes 5 × 7. | 5 × 7 needs its own canvas, guide, protected areas and price confirmation. Never extrapolate from another size. |
| Output | [4 × 6 rules](../../lib/orders/postcard-4x6.ts) accept a narrower set of elements than the editor. [Production checks](../../lib/orders/production-check.ts) block recipient fields on 4 × 6 and multi-record artwork. | Use static business copy for the internal card exercise. Preserve the difference between an editor sample and verified per-recipient output. |
| Availability | [Catalog](../../app/api/orders/catalog/route.ts) requires approved product, active rate and printer. The reviewed approved-product list is empty. | Use an isolated fictional fixture only after approval. Never populate the live list to unblock a prototype. |
| Later products | [Designer pages](../../types/designer.ts) have two faces. A folded sheet can have several panels on a face. An envelope or insert is another physical object. | Preserve two-face documents. Add component records with individual guides and paired proofs only under Y6.2. |

Start future regression checks with [preset mapping](../../tests/designer/designer-templates.test.ts), [mail geometry](../../tests/designer/mail-spec.test.ts), [preflight](../../tests/designer/preflight-rules.test.ts), [PDF rendering](../../tests/designer/pdf-renderer.test.ts) and [4 × 6 checks](../../tests/orders/postcard-4x6.test.ts). Current files do not establish that the entire proposed path works.
