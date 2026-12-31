# YLS Design Studio · offline postcard experiment

HQ 534 · Y1.2 / D4 · Milestones 1 and 2 only · December 29, 2026 UTC

Rob approved this experiment on the isolated `codex/studio-prototype` branch from local `main` at `d14e3dc`. The active YLS checklist remains with the launch session. This is the experiment's own checklist and evidence record. Keep the pilot closed.

- [x] Verify the separate checkout, branch, baseline and HQ reservations. No inherited runtime settings or dependency folder.
- [x] Start only a private loopback preview with a fixed file list. Verify no customer, database or provider calls.
- [x] Create one original 4 × 6 document and three editable copies. Check both faces and protect the source.
- [x] Check content limits, fitting, invalid entries, undo, redo and earlier revisions.
- [x] Check local save and reopen, interrupted writes and stale sessions.
- [x] Review the rendered example at desktop and phone widths, run isolated checks and inspect both worktrees.
- [x] Stop for Rob's review before Milestone 3.

## Review with Rob

Open [the Studio test page](http://127.0.0.1:3186/) in the built-in browser. Use only fictional information. No credentials are needed. This is a local development server accessible to processes on this machine. The server never receives the edited data.

1. On a fresh browser, choose **Create 3 copies**. The review browser already has the three starting copies. Select **Copy 1**. **Redo** can show the saved headline test after the demonstration undo.
2. Change the headline to "Summer AC tune-up". Check the two-line preview. Use **Save edit**, then reload. Compare Copy 2, Copy 3 and Master. Try undo and redo on Copy 1.
3. Try an oversized headline or an incomplete phone number. The last saved design stays visible. Correct the entry or choose **Discard edit**.
4. Try another palette and switch to **Back**. Only guides appear on the white address face. The mailing areas and decorative pattern cannot be edited.

The form holds an unsaved edit until **Save edit**. Switching copies is disabled while editing. Undo and redo move through saved edits for that copy. Saving after undo starts a new edit path and clears redo. Duplicating creates a new identity and independent history.

## Run in this worktree

Use Node 24. No installation, credentials, environment file, Next.js process, database or internet connection is required. From the isolated worktree root, run `node studio-prototype/serve.ts` if the preview is stopped. It binds only to 127.0.0.1 on port 3186. Use the same address and browser profile to retrieve saved changes. Do not replace another service if the port is busy. The preview loads its seven static resources at startup.

Use `node --test studio-prototype/checks.test.ts` for the experiment and `tsc -p studio-prototype/tsconfig.json` for its browser types. Node may warn about automatic module detection in the existing geometry file and the experimental TypeScript stripping API. This preview uses Node's built-in stripping to avoid adding a bundler or changing application dependencies.

## Verification and limits

- December 29, 2026 UTC, Windows, Node 24.22.1. All 21 isolated tests passed. These include invalid fields, fresh IDs, locked back, edit history, blocked stale writes, simulated quota failure, damaged records, stale master versions and a loopback file allowlist.
- The isolated browser type check passed. A separate verification used the existing YLS TypeScript 5.9.2, Node declarations, ESLint 9.34.0 and recommended JS/TS rules read-only. All five TypeScript files passed without emitting files or lint caches.
- The built-in browser verified create, overflow, save, reload, isolation, selection, undo, redo, keyboard navigation, conflicting edits in two tabs and recovery across a preview process restart. Desktop and 390-pixel layouts had no horizontal overflow. The final reload showed only successful loopback responses and no console warnings or errors.
- A separate local Helvetica width comparison used the existing PDF library for 1,307 lines across 280 synthetic document samples. All fit the reserved width. Nine invalid field cases were held. This is measurement evidence only.
- The document follows the worktree's designer types and uses its trim and bleed calculations. The experiment imposes a stricter ¼-inch inset because local main still specifies ⅛ inch. It preserves a white back, static text, and separate, nonoverlapping rectangular or circular shapes. No illustrated assets, merge fields, live proofs, download, pricing, payments, supplier requests or AI.
- This focused editor uses a local SVG view of the designer document. The authenticated React editor, full application build and regression suite, printer rendering, production checks and Redstone acceptance remain outside this isolated test. Final compatibility must be rechecked against an agreed designer revision. This branch has no changes to tracked YLS application files.
- Storage uses one versioned browser entry and exclusive browser locks. Keep sessions small. Quota limits can block further writes including copy selection. Copy unsaved text before reloading a stale tab. A blocked or damaged store is reported, never silently reset. Clearing site data loses saved copies. There is no remote backup.

### Milestone 2 typing fix · HQ 535 · December 29, 2026 UTC

The preview now fits visible words while you type a space in the headline, business name or service message. It preserves the typed spaces and caret. Finish the word or remove extra spaces to enable saving. The saved layout and storage format are unchanged.

Reproduced the old behavior with “Stay” followed by Space in the built-in browser. Repeated the same steps after the fix. The preview retained “Stay” and continued with “Stay c”. Also checked a two-line headline, business name and service message, including the caret, disabled save while incomplete and recovery on Backspace. The updated suite passed 23 of 23 tests. Browser and full prototype type checks and lint passed. No launch changes.

## Recovery and next action

If a check fails, stop the isolated preview, retain the last saved data and repair only this folder. Do not change the launch workspace or its services.

Rob reviews the local experiment next. Keep Milestone 3, the application dashboard, creation wizard and library on hold. No commit, push, merge or deployment is authorized by this record.
