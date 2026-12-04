# Changelog

## 0.13.0 - 2026-12-04

- Retrace workspace navigation with the Back button or a keyboard or mouse shortcut assigned in Settings.
- Switch between Patch and Inline when reviewing a file in History. Inline highlights the changed text within a line. The viewer remembers the selected mode and can open in a separate resizable window.
- Use the current macOS session SSH agent by default, with an option to select a specific agent socket.
- Strip outer Markdown backticks from AI-generated commit drafts while preserving backticks inside individual and bulk messages.
- Keep workspace commit activity blurred throughout refresh, show file status before the Stage and Ignore buttons, and enlarge the commit review actions.
- Update the native Bulk Commit test to follow the individual commit review flow and run macOS Keychain tests from a consistently signed test harness.

## 0.12.0 - 2026-12-03

- Show the local branch, upstream, remote name, and configured fetch and push addresses beside the repository sync status.
- Distinguish ready and blocked bulk selections with colored pills and review buttons. The warning button in Bulk Commit focuses the first blocker.
- Double the shared button shine speed while respecting reduced motion.
- Click a selected history row again to clear its inspector. Toggle the sidebar with a compact panel icon.

## 0.11.1 - 2026-12-03

- Keep Overview usable while Workspace commit activity loads by placing the blur and spinner inside the card.
- Show “Kept locally” for staged removals when the file remains on disk, with a tooltip explaining the status.

## 0.11.0 - 2026-12-03

- Find changed repositories above the activity calendar and see the selected count on the bulk review action.
- See which selected repositories are ready or missing a message. Jump directly to a message editor, review content, resolve conflicts, or remove an unavailable repository from the selection.
- Follow startup and refresh checks in the yellow workspace progress band, with the number of upstream checks still running.

## 0.10.0 - 2026-12-02

- Manage authentication profiles in Settings and choose a compatible saved profile directly from a remote’s Authentication dialog.
- Use the configured system instructions for individual AI commit drafts. Report partial context for oversized files and explain unexpected Ollama tool calls.
- Show pending upstream checks during refresh and use the same readiness warning on both bulk review buttons.
- Label staged removals as “Stop tracking” when the file remains on disk. Improve spacing in the ignore confirmation and highlight fast-forward pull review.

## 0.9.0 - 2026-12-02

- Review a tracked file before ignoring it. Confirmation keeps the local copy, stages its removal from Git, and refreshes the repository.
- Follow branch tips in separate history lanes, identify commit authors by their initials, and step through search matches.
- See additions, deletions, and hunk headers highlighted in the commit inspector.

## 0.8.0 - 2026-12-02

- Check the configured SSH port before requesting a missing profile. Show connection refusals, reachability and recognized transport or authentication failures in Sync.
- Keep the workspace selection bar visible and highlight enabled bulk review and commit buttons in green.
- Open and focus a repository’s Changes tab from either Bulk Commit card title. Keep bulk AI generation details visible and explain how selected changes inform each draft.
- Use consistent disclosure arrows across the workspace activity panel.

## 0.7.0 - 2026-12-02

- Explore commit ancestry across local branches, cached remote branches, tags and HEAD. Resize columns, search loaded commits and follow parent or child links.
- Open SSH profile setup directly from a failed upstream check. Assign a profile to its remote and identify missing identity, known-hosts or agent socket paths.
- Follow reviewed remote operations with progress, cancellation and error feedback. Workspace refresh now shows progress above the overview and beside sync indicators.
- Remove a repository from a bulk commit directly from its review card.

## 0.6.1 - 2026-11-17

- Align the desktop npm, Cargo, Tauri and lockfile versions with the root VERSION so About and macOS bundle metadata report the same release.
- Synchronize desktop version metadata before development and frontend builds; reject mismatches during native builds, validation and development bundle assembly.
- Add version-alignment and synchronization tests covering stale metadata, invalid VERSION contents and preservation of dependency versions; document the version workflow.
- Advance VERSION, README release information and this changelog to 0.6.1, Copper Ferret, and synchronize app metadata to the new patch version.

## 0.6.0 - 2026-11-17

- Require an explicit single-repository commit review showing the exact message, included file versions, hooks and signing, with separate Cancel review and Commit changes controls; preserve drafts and repository contents on cancellation.
- Check configured upstreams at startup as well as Workspace Overview refresh, show checking progress, and retain dated last-known results across restarts while keeping failures explicit.
- Show the same server sync state in repository tabs and Remotes, explain incoming/outgoing commits in plain language, and guide fast-forward updates through separately reviewed download, import and pull steps with visible progress and errors.
- Make Bulk Commit repository selection collapsible and compact its fixed header, AI Assist toolbar, shared message control and generation details to leave more room for repository drafts.
- Keep repository tab hover styling consistent, place Tree selection controls inside the repository card above its checkboxes, and enlarge and bold gold readiness text.
- Extend Core, IPC contract and UI regression coverage for persistent upstream history, commit confirmation/cancellation, update reviews and compact controls; resolve Rust 1.99 Clippy warnings in review and fixture code.
- Advance VERSION, README release information and this changelog to 0.6.0, Copper Ferret; preserve component package versions.

## 0.5.0 - 2026-11-16

- Generate repository-specific AI commit drafts from included changes, with Git-derived path and operation metadata, nonempty body fallbacks, and optional shared overviews that omit file inventories.
- Make shared commit messages collapsible, disabled and empty by default; keep AI Assist outside the shared editor and append enabled overviews only to repository message bodies.
- Check configured upstreams on Workspace Overview refresh, show ahead/behind counts and incoming/outgoing commits, and offer separately reviewed fast-forward pulls bound to the observed target.
- Keep workspace attention banners, page controls and Bulk Commit review actions in fixed layout regions while scrolling repository and result content.
- Move historical repository records into roomier Workspace troubleshooting controls and add Finder access to unavailable repositories’ parent folders.
- Compact Bulk Commit repository selection and draft cards, preserve independent editor sizes by workspace and repository, and keep Settings at its opening scale during application zoom changes.
- Synchronize blue and yellow shine effects through one page-wide pulse with reduced-motion support; keep AI Assist controls unlit.
- Refresh the application icon, header and About artwork, and replace the About tagline with a concise application description.
- Extend regression coverage for shared-message generation, repository recovery, upstream review, editor sizing and synchronized shine; align existing UI tests with the updated workflows.
- Advance VERSION, README release information and this changelog to 0.5.0, Brass Ferret; preserve component package versions.

## 0.4.0 - 2026-11-16

- Share the selected Changes/History/Remotes view across repositories instead of restoring independent per-repository choices; migrate legacy state and preserve the shared choice across tab closure and workspace switching.
- Match Bulk Commit review buttons to the full-width, taller single-repository Review commit button.
- Disable and dim the entire Remotes Exchange work card when no remote is configured, including keyboard/disclosure interaction; re-enable it after configuration refresh.
- Clear shared Bulk Commit/Overview repository selection after a successfully completed batch while retaining drafts, results and non-complete batch selections.
- Combine Bulk Commit selection and selected-repository details into one card grid with branch/file counts and readiness; remove the duplicate selected table and deselect cards directly.
- Simplify inline Bulk Commit repository cards by hiding visible paths while retaining path search and hover details.
- Explain stale working-content commit reviews clearly and add Refresh and review again to refresh/reopen the exact selection for inspection without automatically retrying a commit.
- Emphasize the Remotes empty-state heading with doubled text size, red color and vertical spacing.
- Clear Changes file inspection and inclusion selections after a completed commit so committed files do not remain displayed as selected; preserve preparation on cancellation/failure.
- Add matching per-file Stage buttons to unstaged/new-file rows, preserving exact row/rename targeting and unrelated inclusion.
- Add a direct per-file Unstage action to staged rows and make the repository Review commit button 50% taller.
- Make ignored filenames toggle working-file inspection in the shared Changes preview, including filename copying and binary-file feedback, without unignoring or staging them.
- Toggle Changes file inspection on repeated filename clicks, keep staged/working versions distinct, preserve commit inclusion, and show “No file selected” when the preview is closed. Ignore late inspection results after deselection.
- Revise Overview and Workspace Activity with default-expanded activity, immediate refresh overlays, one shared UTC period, timeline/repository/calendar views, persistent filters and History navigation.
- Add consistent semantic working-tree/sync badge colors and 50% background color mixing, while retaining explicit text and local-tracking qualifications.
- Rework Bulk Commit around inline searchable repository cards, immediate shared Overview selection, clear-search/selection controls, explicit message-source precedence, per-message Clear, structured review/progress and collapsed previous batches.
- Rework Remotes connection summaries/cards, branch/task controls, contextual authentication, saved checks/downloads and outcome feedback while preserving separate remote review boundaries.
- Improve Settings shortcut/pane restoration, full-width panels, scale controls, automatic-save feedback, AI readiness/offline controls and saved-workspace management.
- Improve Changes inclusion/filtering, collapsible staged/working groups, readable unified diffs, resizable panes, contextual loading and scoped success/cancellation notifications that dismiss when opening Operation results.
- Add untracked-file Ignore, searchable/paged Ignored files with Unignore, and a root .gitignore editor with explicit Save/Cancel and concurrent-edit protection. Remove the briefly added Stop tracking and ignore action at the user's request.
- Add a filename-copy icon to the Changes preview, always-visible AI generation details, and direct AI Assist source authorization without the redundant source-confirmation dialog.
- Align Operation results headings, show its explanation as a paragraph, enable/shine Apply audit filters only for pending changes, add cancelled-batch badges and accelerate shared action shine with reduced-motion support.
- Record the current UI workflows, validation boundaries and verified local development installations in /Applications; no new release publication is implied.
- Restore workspaces with visible startup progress, retry/alternate-workspace recovery, saved-folder matching and explicit close/separate-workspace controls.
- Expose structured bulk review details and progress events while preserving durable outcomes and write gates.
- Mark shallow-history activity coverage as incomplete and extend regression coverage for the revised workflows.
- Advance root release metadata to 0.4.0, Bronze Ferret; preserve component package versions.

## 0.3.0 - 2026-11-15

- Add a Workspaces settings tab with individual selection, Select all, Remove selected, and Clear all controls for saved workspace entries.
- Move repository remote tools into a Remotes tab, load configured remotes automatically, and simplify the empty state.
- Add reviewed fast-forward Pull for clean working trees after remote branch download and import, with stale-review checks, operation history, and interruption reconciliation.
- Refresh authentication settings after saving profiles and remote assignments.
- Add regression coverage and record native Gitea push, download, import, and Pull validation.
- Update the repository commit workflow to maintain CHANGELOG.md.
- Advance the root release version and README release information to 0.3.0, Tin Ferret.
