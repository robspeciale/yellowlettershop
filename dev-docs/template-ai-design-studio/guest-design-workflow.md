# Guest design recovery and registration

[Studio review](README.md) · [Decisions](decisions-and-open-questions.md) · Planning only · December 28, 2026

**A customer who signs in should return to the design they just edited.** Save a new account copy. Retain the recoverable guest revision until that copy reopens with every required asset. Do not claim unrelated designs left on a shared device.

## Current constraints

[Customize](../../app/design/customize/page.tsx) uses a [private draft session](../../components/orders/private-draft-session.tsx). [Account checks](../../components/auth/private-account.tsx) close the private view on identity changes. [Recovery keys](../../components/designer/designer-templates.ts) distinguish authenticated owners, individual order drafts and a standalone slot. Preserve these controls.

[Login handling](../../components/auth/auth-flow-modal/auth-service.ts), [order return](../../lib/auth/order-return.ts) and [callback](../../app/auth/callback/route.ts) offer starting points. A redirect alone cannot safely transfer a design through immediate signup, email verification, social login or password reset. No guest transfer is verified.

## Proposed save and transfer sequence

| State | Customer sees | Required behavior |
|---|---|---|
| New guest | Free editing and a short storage explanation | Separate temporary workspace. Assign a unique draft and revision. Use fictional recipient samples only. |
| Editing | Saving, saved on this device or unable to save | Save a local snapshot after changes, including both sides, assets, product, source revision, active side, brand and last edit. Test IndexedDB availability. |
| Backed up | Saved temporarily, with actual expiry | Acknowledge a server backup only after private storage confirms the exact revision and its assets. Display the device-only state while offline. |
| Save or continue | Preview, create account, sign in or keep editing | Flush the latest edit before navigation. Block destructive navigation or clearly explain recovery limits if storage fails. Preserve newer edits separately. |
| Identity verified | Confirm destination account and the selected design | Require evidence of the same temporary session and a short-lived, single-use transfer request bound to the exact revision. Display an account choice on shared devices. |
| Copy in progress | Saving to My Designs | Validate the document, limits and asset ownership. Copy to a new account design. Rebind durable asset IDs. Do not copy mailing lists, prior orders, payment, consent or approval. |
| Copy verified | Saved to My Designs, resume editing | Reload under the authenticated owner. Check page content, format, asset identities and revision. Restore active side and editor context. Record completion, then retire that guest copy. |
| Interrupted | Retry or keep editing | Resume from a private transfer receipt. Repeated requests must resolve to one verified copy. Preserve the latest unclaimed work. |

Keep login return destinations within the app. Never place design content or a transferable credential in a URL. If verification opens another tab, let the original tab confirm the verified account before transferring. If verification occurs on another device, return to the original device unless a separate verified recovery option is later approved.

## Conflicts, privacy and retention

- Compare the expected revision on every save. Two tabs that change the same version must offer recovery or a new copy. Do not silently choose the later clock time.
- Stage customer uploads privately. Validate file type, size and rights. Store persistent references rather than expiring links. Keep incomplete transfers invisible outside their owner. Resume or clean up partial work without destroying the only valid copy.
- A local save cannot guarantee recovery after clearing storage. Explain limitations to private-browser users. Offer a clear removal action. Hide previous account previews on logout, history restoration and account changes.
- Require a verified account before real recipient data, list selection or ordering. Disable anonymous access to the existing private save and asset routes. Keep authorization on every private request.
- Five temporary designs and 30 inactive days were discussion examples. Confirm limits, deletion timing, recovery window and notice before external use. Do not assume that removing a local entry erases a server backup. State which copy is being removed.

## Required recovery tests

| Scenario | Pass condition |
|---|---|
| Refresh, crash, offline save, blocked storage, full quota | Recover the latest acknowledged snapshot or show exactly what remains unsaved. |
| Existing account, immediate signup, email verification, reset and social login | Reopen the selected copy with correct elements and assets. Leave all old designs and orders intact. |
| Double submission, lost acknowledgement or asset transfer failure | One complete account copy at most. The guest copy survives any incomplete handoff. |
| Two drafts, two tabs, newer edits during login | No draft collision or silent overwrite. Transfer the intended revision and preserve later work. |
| Wrong account, expired request, shared device or replay | No cross-account attachment or data disclosure. Recover safely with fresh confirmation. |
| Master updated or withdrawn while editing | Preserve the draft's appearance. Recheck rights and order eligibility independently. |

Extend [auth return tests](../../tests/orders/auth-return.test.ts) and [save status tests](../../tests/designer/save-status.test.ts) when authorized. Require a real browser check of account switching, keyboard navigation, focus return and mobile recovery with fictional accounts before guest release.
