# Desktop UI documentation reconciliation — November 16, 2026

## Scope and final state

This record reconciles the November 15–16 conversation with the current source. The [desktop UI guide](../DESKTOP_UI_GUIDE.md) is the current user-facing workflow reference; [execution status](../EXECUTION_STATUS.md) remains the acceptance ledger. The original UI overhaul document remains a proposal with checkpoint history, not a claim that every proposed feature or success target was delivered.

| Area | Final implemented changes | Main owners |
| --- | --- | --- |
| Overview and Activity | Default-expanded Overview activity; immediate refresh blur; shared UTC period/calendar; filter state and History navigation; semantic status badges | `App.tsx`, `OverviewActivity.tsx`, `WorkspaceActivity.tsx`, `ActivityCalendar.tsx`, `RepositoryWorkingState.tsx`, `RepositoryRemoteStatus.tsx`, Core `activity.rs` |
| Bulk Commit | Inline searchable repository cards replacing the chooser modal; immediate shared Overview selection; clear search/selection; readiness, shared/repository message precedence, Clear, typed review, actual progress, collapsed previous batches | `BulkCommit.tsx`, `bulkModel.ts`, `BulkReview.tsx`, `BulkResults.tsx`, Core `application/bulk.rs` and `bulk_state.rs` |
| Remotes | Connection summary/cards, task controls, scoped authentication, separate review boundaries, closed history and outcome feedback | `RemoteConnections.tsx`, `RemoteInspector.tsx`, authentication views |
| Settings | Native shortcut/title, remembered pane, full-width content, scale/save state, AI readiness/offline settings, workspace cards | `AiSettings.tsx`, `WorkspaceSettings.tsx`, `SettingsSaveStatus.tsx`, `settings.tsx`, native host |
| Changes | Inclusion-aware filter, collapsible staged/working groups, unified diff, resizable panels, local preview loading, task overlays, scoped red/green feedback and dismiss-on-results navigation | `App.tsx`, `UnifiedDiff.tsx`, `RepositoryPaneDivider.tsx`, `OperationReview.tsx` |
| Ignore management | Untracked Ignore, collapsed ignored-file discovery, Unignore, top-positioned root editor with explicit Save/Cancel and concurrency checks | `IgnoredFiles.tsx`, Core `application/ignore.rs`, typed contracts/native write gate |
| AI and clipboard | Always-visible generation details, no redundant source dialog for explicit AI Assist, small preview filename-copy icon and inline copy result | `AiCommitFill.tsx`, `CopyFileName.tsx`, native `native_dialog.rs` |
| Operation results/shared feedback | Consistent heading, explanatory paragraph, pending-only enabled shining filter action, yellow cancelled-batch phase badge, 1.5-second shine with reduced-motion override | `OperationHistory.tsx`, `RefreshingOverlay.tsx`, `app.css` |

User corrections are resolved to their final state:

- The repository chooser is now inline, so its earlier Done/Cancel draft-selection behavior is superseded by immediate selection.
- Stop tracking and ignore was implemented and then removed at the user's request. Its Core request, native route, UI, styles and dedicated tests were removed. Current Ignore is restricted to untracked files; `.gitignore` does not stop tracking existing paths.
- The Bulk Commit warning's original large type was reduced, then adjusted upward by 25% and kept bold. The final guide describes the implemented compact warning rather than treating both intermediate size requests as simultaneous requirements.
- Generation details stays visible; Operation results explanation is a paragraph; staged/working groups are foldable and initially open; ignored files and previous batches are initially closed.
- Clicking View Operation results dismisses the originating write notification. It is not retained above the results page.
- The Settings content-width correction is implemented. Authentication remains contextual to Remotes; the proposed extra Connections Settings pane is not claimed as delivered.

## Verification evidence from the conversation

These are separate executed checkpoints, not one cumulative suite or a claim that every test was rerun against the last bundle.

| Checkpoint | Executed result and limits |
| --- | --- |
| Activity implementation | 294 frontend tests; seven Core graph/activity tests; four state tests and navigation restart integration; later affected UI check 83. Installed navigation, periods, calendars and scope were exercised. |
| Bulk Commit implementation | 309 frontend tests; 15 Core batch tests; focused 16-case Bulk/model recheck; native 33 passed, two intentionally ignored after supported execution outside the sandbox. Installed preparation/review was exercised and cancelled without committing user repositories. |
| Remotes implementation | 337 frontend tests in 49 files; TypeScript, ESLint, frontend/native builds, contract and signature checks. Live checks inspected controls/history; no new remote/authentication operation was executed in that UI check. |
| Settings implementation | 347 frontend tests; 33 native passed, two ignored; installed shortcut/title/remembered-pane/full-width/refresh checks. No AI connection or workspace removal during UI inspection. |
| Changes implementation | 353 frontend tests in 50 files; later 75-case App/UnifiedDiff recheck; native build and signature checks. Deferred-request tests verify immediate refresh overlay; exhaustive VoiceOver/window-size checks remain open. |
| Ignored files/editor | 363 frontend tests in 51 files; 12 focused Core checks; native 33 checks passed with one timing-sensitive disposable private-Keychain test passing on retry, two intentionally ignored. Installed list/editor checked and cancelled without saving user rules. |
| Collapsible groups/editor placement | 83 focused UI tests passed; type checking, lint, build and signature/content comparison. The running old UI was not successfully restarted through computer control, so this checkpoint does not claim final native visual verification. |
| Stop-tracking removal | 83 focused UI tests passed; lint, type checking, build and installed signature/content comparison. Earlier stop-tracking-specific passes are superseded and do not describe a current feature. |
| Inline picker/filename copy | 105 tests passed across App, BulkCommit and CopyFileName; TypeScript/Vite, ESLint, native custom-protocol build and diff check passed. Installed bundle signature and build/content comparison passed. No final native visual/clipboard walkthrough was recorded for this bundle. |
| Changes inspection toggle | 82 App tests passed; three new staged/working toggle and late-response regressions passed again after the final callback adjustment. Lint, TypeScript/Vite and native builds passed; installation signature/content comparison passed. The empty pane uses the user’s exact singular “No file selected” wording. No live native toggle walkthrough was recorded. |
| Ignored-file inspection | 89 App/IgnoredFiles tests passed, including text/binary preview, toggle-off, copy control visibility, no inclusion changes and no Unignore/staging request on inspection. Lint, TypeScript/Vite, native build and installed signature/content verification passed. No final native visual walkthrough was recorded. |
| Per-row Unstage / taller commit review | 86 App tests passed, including exact file/rename endpoint targeting and preserved unrelated/unchecked inclusion. Review commit has a 48 px base minimum height. Build/install verification is recorded in execution status; no new native visual walkthrough is claimed. |
| Per-row Stage | 88 App tests passed, including working-row targeting, rename endpoints and preserved unrelated inclusion, alongside existing Unstage cases. Lint, TypeScript/Vite and native builds passed; /Applications installation signature/content comparison passed. No new native visual walkthrough was recorded. |
| Completed-commit reset | The 91-case App suite passed 90, with one new assertion corrected to match prefixed error text; all three success/cancellation/failure regressions passed on focused rerun. Saved inspection and transient inclusion clear only after confirmed completion. TypeScript/Vite, lint, native build and installed signature/content checks passed; no native commit execution was used for verification. |
| Remotes empty heading styling | “No remote configured” is 24 px/red with 12 px vertical margins. Four RemoteInspector tests, TypeScript/Vite, lint, native build and installed signature/content verification passed. No live remote or new native visual walkthrough was performed. |
| Stale-review explanation and recovery | 100 App/writeFeedback tests passed, covering confirmed-unpublished classification, delayed refresh ordering, exact original selection, no auto retry, explicit new Review action, no new-file enrollment and changed/absent selection refusal. TypeScript/Vite, lint, native build and installed signature/content checks passed. No live commit or final native visual walkthrough was used. |
| Unified compact repository cards | 26 BulkCommit tests passed after combining selection/branch/count/readiness and removing the duplicate selected table. Paths are hidden, titles/search retained, and missing selected entries can be deselected. Lint, TypeScript/Vite, native build and installed signature/content checks passed. No final native visual walkthrough was recorded. |
| Completed bulk selection reset | 32 BulkCommit tests passed, covering clearing only on successful completion and preserving selection on partial/failed/cancelled/interrupted/blocked/reauthorization outcomes, with retained drafts/results. Lint, TypeScript/Vite, native build and installed signature/content checks passed. No native batch execution was performed. |
| No-remote task card | Nine RemoteTasks/RemoteInspector tests passed, including disabled controls/inert subtree, no task/results action without a remote and re-enablement after refresh. The entire card is dimmed; review dialogs stay outside it. TypeScript/Vite, lint, native build and installed signature/content checks passed. No native visual walkthrough was performed. |
| Shared repository view and matching review button | 149 focused frontend tests, four focused Core checks and the native bulk write-gate test passed. Changes/History/Remotes selection is shared and migrates legacy state; per-repository file/History context remains. Bulk review matches the full-width, 48 px single-repository action. Lint, TypeScript/Vite, native build, generated contracts and installed signature/content comparison passed. No native visual walkthrough was performed. |

The final code-changing install is `/Applications/Commit Command.app`; the inline-picker/copy checkpoint retained its preceding bundle in `/Applications/.commit-command-install.u23aavqh/previous.app`; the later toggle installation retained its preceding bundle at `/Applications/.commit-command-install.k9od2v78/previous.app`. Temporary rollback paths are local session artifacts, not distribution assets or a permanent recovery API. The app must quit/reopen to replace a running old process.

Root `VERSION` and release documentation say 0.3.0 / Tin Ferret. Desktop package/Tauri versions remain 0.2.6; Core remains 0.1.1. This pre-existing version difference was observed during reconciliation and is not silently changed or treated as a new release.

## Acceptance still open

Targeted native observations and automated tests do not close full accessibility, contrast, performance, exhaustive lifecycle/scale, transport compatibility or release gates. No measured 50% task-effort reduction or complete WCAG conformance is claimed. Local ad hoc signing/install is not notarization. Hierarchical/automatic AI and general backup/restore remain unfinished as recorded in execution status. Documentation updates authorize no commit, push, live service action or release publication.

Dated reports and evidence directories retain their original facts. Current guide amendments supersede their old UI labels/defaults without rewriting the historical test evidence.

## Documentation-only validation

- Updated the root/component READMEs, changelog, documentation index, current overview/status, authentication guide, specification/decisions, requirement/acceptance routing, architecture notes, screen implementation plans and completion handoff references.
- Checked all local Markdown file targets across 33 changed/new documentation files: no missing targets.
- `python3 docs/implementation/validate_handoff.py` passed with no errors, preserving all 109 original requirements, 15 release invariants, 20 M3 criteria and 256 catalog cases.
- `git diff --check` passed. Application tests/build/install were not repeated for this documentation-only update; the code-changing checkpoints above remain the relevant evidence.
- Historical dated reports and validation artifacts were preserved. No code, versions, repository state in managed workspaces, commit, push or release was changed by the documentation-only reconciliation. The subsequent Changes toggle checkpoint above did change code and reinstall the app.
