# Bulk Commit implementation plan

## Final follow-up — November 16

The Bulk Commit review button now shares the single-repository Review commit button’s full-width primary styling and 48 px minimum height, including existing enabled-only shine and disabled state.

After an execution reports a complete batch, shared repository selection is cleared, unpressing every card in Bulk Commit and Overview. Review cancellation and non-complete outcomes preserve selection; messages/configuration and Latest results are retained. This reset is tied to the actual execution result, not history reads or refreshes.

Inline repository cards now combine selection with branch, staged/unstaged/untracked counts, changed-file totals and selected-repository readiness. They replace the separate selected table and Remove controls; clicking a selected card deselects it. Missing selected repositories remain removable through unavailable cards. Visible paths are omitted. A full-path hover title and path search preserve disambiguation; preparation/review/results retain their Finder links.

The repository picker is now embedded directly in the page; the earlier chooser modal, temporary selection, Done and Cancel steps are removed. Search suppresses text correction/completion and has a trailing clear button. Clear selection applies to all cards, including hidden matches; card changes immediately synchronize Overview and retain the 20-item limit. Readiness is shown on the same cards; toggling a selected card replaces the separate Remove action. The warning uses the final compact bold styling; message Clear is right-aligned; enabled Review shines with the shared 1.5-second animation; task overlays name the active stage. Previous batches starts closed and cancelled batches expose a yellow phase badge.

The final [inline-picker/copy checkpoint](reports/DESKTOP_UI_RECONCILIATION_2026-11-16.md) passed 105 focused UI tests plus build/lint/type/native/signature checks. Older native chooser observations below predate the inline layout. Final exact-bundle native visual acceptance remains unrecorded. See the [current guide](DESKTOP_UI_GUIDE.md#bulk-commit).

1. Add an in-place repository chooser synchronized with Overview, selected repository summaries and removal, and the 20-repository limit.
2. Show observed readiness and included content before configuration; fresh Core review remains authoritative. Preserve exact exclusions and partial staging semantics.
3. Persist an explicit shared/repository message choice without deleting repository drafts; display the effective message and identify reused drafts.
4. Collapse hooks/signing under Commit options and expose nondefault settings. Show submodule dependencies only when known from the reviewed plan.
5. Add a typed Core-produced review with exact effective messages, files/sources, options, order and blocking issues; keep original technical review available and disable blocked execution.
6. Publish read-only progress snapshots from Core through the native host; show per-repository progress and local commit results, separate previous batches, and exclude uncertain/recovery outcomes from retry selection.
7. Test selection, readiness, messages, exclusions, review/execution boundaries, progress, failure/cancellation and saved-state compatibility; build/install and inspect the revised app without creating commits in the user's repositories.

## Guardrails
Keep explicit selection, fresh checks, expiry/cancellation, stop-on-failure semantics and completed commits. Progress and preferences grant no write authority. Use disposable fixtures for execution tests.

## Completion and validation
- Implemented all seven areas above, including native events carrying actual Core progress snapshots. No UI estimate grants authority or skips fresh review.
- Saved message-source choices are additive to legacy composer data; switching to shared preserves the repository draft.
- Frontend suite: 309 passed. Final focused Bulk Commit/model recheck: 16 passed, including exact path validation.
- Core batch suite: 15 passed; one owned subprocess worker is invoked by its parent test. The suite covers cancellation, interruption, partial success, submodules, blocked exact reviews and actual progress order. Composer restart/persistence integration test passed.
- Native host suite: 33 passed, two intentionally ignored. Local server/private test-Keychain cases required execution outside the sandbox. Initial sandbox-only failures passed on that rerun.
- Lint, TypeScript/frontend/native builds, generated contract checks and installed signature verification passed.
- Installed UI: chooser/readiness, draft preservation and structured Core review verified. Review was cancelled, no commit execution was approved, and all eight test repository HEADs remained unchanged.
- Final build installed in /Applications. Changes remain uncommitted.

Final verification limit: after the final text/button-sizing build was installed and launched, the computer-control tool reported `cgWindowNotFound` when reacquiring its window. App inventory reported Commit Command running. Visual preparation/review/cancellation checks passed on the preceding build; the final build passed focused tests, compilation, binary comparison and signature checks.
