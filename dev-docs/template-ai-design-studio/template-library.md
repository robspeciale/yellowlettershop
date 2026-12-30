# Template library and storefront

[Studio review](README.md) · [Decisions](decisions-and-open-questions.md) · Planning only · December 28, 2026

**One published revision should open the same design from search, the dashboard or the designer.** Customers edit a copy. Administrators control the library. Existing orders remain tied to their exact approved revision.

## Customer experience

Offer three entry points after qualification. Browse Templates opens a visual gallery. Create With AI starts a guided brief. Start from Scratch uses a supported blank format. Keep the same editor for all three. The internal experiment uses only fixture cards.

Search by product, industry or goal. Allow further filters for size, style, orientation and required content. Give each family one main listing with optional variations. Keep the available count honest when permissions or operational availability change.

| A customer looks for | Show first | Explain before selection |
|---|---|---|
| Investor follow-up | A personal inquiry or reminder | Supported wording and sender fields. The property address may differ from the mailing address. |
| Agent open house | Event details with an invitation to visit | Date, location and deadline. Hold any unsupported photograph or unqualified size. |
| Contractor estimate | A service question with a call-back number | Editable contact, service and offer. Never infer a discount. |

Show both sides, dimensions, editable fields, relevant limitations and pricing availability before use. Keep a keyboard-accessible choice, descriptive preview text, back navigation and a visible recovery path. Use loading, empty, unavailable and retry states. Preserve filters after editing. Never imply that a paused product can be ordered.

## Proposed record boundaries

| Record | Contents and access |
|---|---|
| Product revision | Supported manufacturing combination, specification version, allowed features and link to approved availability. Operations controls eligibility. |
| Master revision | Layout, editing rules, supported product and tests. Restricted to authorized Studio staff. |
| Template revision | Named content, tags, asset references, master version, rights and review history. Immutable once published. |
| Gallery entry | Approved metadata, visible variants and protected preview references. Exclude private documents, premium originals, supplier costs, guest identity and customer assets. |
| Customer copy | Customer or temporary guest scope, source revision, complete editable content, owned assets, update version and optional brand revision. Never mutate the shared source. |
| Order snapshot | Independent frozen design, sender, selected records, quote and proof references. A later copy or brand change leaves historical evidence unchanged. |

Reconcile [current persistence gaps](existing-designer-assessment.md#storage-and-access-mismatch) before choosing new tables or endpoints. Prefer the existing Supabase model where it fits. A future schema change requires migration, ownership policies and cross-account tests. Do not expose signed-in tables directly to anonymous users. Keep customer use transactional.

## Selection and version behavior

1. Resolve the requested published ID and revision. Recheck eligibility, permissions and assets. If unavailable, show alternatives without silently opening another design.
2. Copy the actual pages, dimensions, backgrounds and permitted asset references. Assign fresh customer identities and keep the source reference for support. Repeating one failed open request should recover one copy.
3. Open the copy, verify both faces and preserve undo history. Save, close, reopen and compare. Restore creates another revision. It cannot mutate another user's draft.
4. Starting an order requires a verified account and a fresh product and quote check. A template ID alone is insufficient. For repeats, reuse the permitted design only. Revalidate recipients and exclusions and obtain new approvals.
5. Changes to a master create a new revision. Preserve earlier drafts. Unpublishing stops new selections. For a rights withdrawal or defective output, flag affected drafts for review before further use and hold impacted unprinted orders for staff.

## Staff controls

Authorized platform staff can create, duplicate, preview, compare, return for correction, publish, pause and restore revisions. Record actor, time, reason, affected product and old and new revisions. Separate staff publishing permissions from customer team roles. A team administrator cannot publish to the YLS catalog.

Move through draft, review, approved, published and paused states. Keep print eligibility independent. Require rights, approved content, valid layouts, working previews and an authorized human decision for publication. Count duplicate families and cosmetic variations separately from original templates.

**Prove the handoff.** Search once per entry point. Confirm identical initial geometry, exact template revision and separate copy IDs for different owners. Test a stale preview, removed asset, unauthorized team member, two-tab edits, discontinued size and an interrupted save. Retain the last good selection and expose no other customer's data.
