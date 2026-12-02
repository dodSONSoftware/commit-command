# Current desktop workflows

Updated November 16, 2026. This guide describes the implemented interface after the November 15–16 UI review. [Execution status](EXECUTION_STATUS.md) owns acceptance and remaining work; the [reconciliation report](reports/DESKTOP_UI_RECONCILIATION_2026-11-16.md) records evidence and limits. Historical screenshots and plans may show earlier layouts.

## Workspace Overview and Activity

- **Choose another workspace** belongs beside **Refresh workspace** in the Overview header. Operation results, Workspace Activity and Bulk Commit use consistent page headings, the workspace name and a relevant refresh action rather than repeating the workspace-switching card.
- Overview supports Table and Tree with shared explicit repository selection. Working-tree **Changes** uses red and **Clean** uses green. Status backgrounds mix the semantic color at 50%; text remains fully opaque. Sync badges distinguish No remote (purple), Matches local tracking ref (green), Ahead (blue), Behind (orange), Diverged (red), No upstream (yellow), and unknown/unavailable comparisons. Text/icons accompany color.
- Sync information is a comparison with locally stored tracking refs. It does not establish the server's current state.
- **Workspace commit activity** starts expanded for a new/default presentation; a saved collapsed choice is retained. It shows the shared twelve-month calendar and opens Workspace Activity for detailed exploration.
- **Refresh workspace** shows a full-width gold **Updating workspace…** panel attached to the top of the Overview. The Overview stays visible during the local scan and upstream checks. A small circle beside the Sync pill marks the repository currently being checked.
- Workspace Activity has one applied UTC period shared by Timeline, By repository and Calendar: last 7 days, last 30 days, last 12 months, or custom dates (maximum 400 days). Repository and period are primary filters; author/reference controls are under **More filters**. Apply/Reset and pending-filter feedback distinguish edited inputs from the displayed results.
- Calendar days open matching commits. Commit rows show repository, subject, author, UTC time and short ID, and open the repository's History view. Returning preserves Activity scope and presentation. Incomplete coverage, including shallow history, is not reported as confirmed zero activity.

## Repository Changes

**Changes / History / Remotes is one shared repository-view selection.** Selecting a view makes it the current view for every existing or newly opened repository, including switching through the sidebar or open tabs. Closing all tabs retains it, and workspace switches carry the current choice; restart restores the active workspace’s saved shared choice. Individual file/commit/filter context remains scoped to its repository. Legacy saved per-repository views migrate from the active tab (or first saved tab) once; they no longer override the shared choice.

The file list, file preview and commit composer share a resizable layout. Smaller windows place the composer below the inspection panes.

- Inspection and commit inclusion are separate: click a filename to inspect it, then click the same staged/working version again to hide its preview. Clicking the same path in the other group switches the viewed version. With no file being inspected, the middle pane shows only muted “No file selected” text, with its filename/copy/view controls hidden. Use inclusion checkboxes for commit content. Filtering files preserves hidden inclusion and reports how many included versions are hidden.
- **Staged changes** and **Unstaged changes and new files** are collapsible and start open. Stage/Unstage group actions sit at the top and use included file versions. Each staged row also has an **Unstage** button; each unstaged/new-file row has a **Stage** button. These target only that row (including both rename endpoints), preserve local contents and leave unrelated inclusion choices unchanged. Conflicted rows and unavailable write states disable these actions. The same path can have separate staged and working versions.
- The preview switches between **View changes** and **View file contents**. Unified diffs retain Git metadata and patch markers, with line numbers and addition/deletion colors. Binary/partial/error states remain explicit.
- The small **Copy filename** icon beside the preview title copies the displayed repository-relative filename/path exactly. It reports success or clipboard failure inline.
- Commit messages have subject/body editing, optional **AI Assist**, and a right-aligned **Clear** button below the text area. Commit options expose hook/signing overrides; included-content information and **Review commit…** stay beside the composer. The review button is 50% taller (48 px minimum at the base UI scale).
- AI **Generation details** is always visible when generation information is present; it is not a disclosure. AI Assist is an explicit source-generation action and no longer adds the redundant **Send repository source?** dialog. The native host only accepts the matching assisted-message purpose with captured source; Core still validates frozen source/destination and cancellation. Other AI diagnostics/settings request approvals retain their own boundaries. AI remains optional and never authorizes Git writes.
- File inspection uses local loading/error/retry feedback. Repository refresh, staging and commit tasks open a modal blur/spinner with the relevant task text and available cancellation.
- If a confirmed unpublished commit review becomes stale because selected working content changed, a **File changed since review** alert explains that no commit was created. **Refresh and review again** refreshes repository status, validates the same selected paths and staged/working versions, restores their inclusion and reopens a current preview. It does not automatically retry the commit: inspect the refreshed contents and choose **Review commit…** to continue. New unrelated files are not enrolled. Missing/conflicted/unavailable selections stop the recovery and preserve the draft. Finder's automatic `.DS_Store` updates are explained when relevant. Published or uncertain outcomes never offer this retry control.
- A confirmed completed commit clears file inspection, the copy/view controls and inclusion selections, returning the middle pane to “No file selected”. The cleared inspection is saved with navigation state; cancellation/failure preserves preparation for retry.
- Successful write notifications are green; cancellation notifications are red. **View Operation results** dismisses the notification like its X, then navigates. Notifications remain scoped to their repository and do not appear above Operation results.

### Ignore and unignore

**Ignore** is offered for untracked, nonconflicted files in the working-file group. It appends a literal anchored path to the root `.gitignore`, preserves the local file, refreshes status and does not stage anything. Tracked files have no Ignore action because `.gitignore` does not stop Git tracking them. The briefly added **Stop tracking and ignore** action was removed at the user's request, including its backend request; it is not a supported current control.

**Ignored files** is at the bottom of the file column and starts collapsed. Opening it loads ignored paths; search, clear search, refresh and **Load more** support discovery. Click an ignored filename to inspect its working-file contents in the middle pane, with the same filename-copy and view controls. Click it again to close the preview and show “No file selected”. Binary files retain the explicit unavailable-text message. Inspection does not unignore, stage or include the file. Listings paginate 200 paths at a time under the existing bounded Git-read output limit.

- **Edit .gitignore…** is directly below the section heading, ahead of search and files.
- Each file has **Unignore**. Exact root rules created by Ignore can be removed; broader patterns can be overridden with literal exceptions, including ignored parent directories and nested ignore rules. Other exclusions are retained. This restores visibility as an untracked file, not tracking or staging.
- The raw editor edits the root `.gitignore` only. **Save** is explicit; Cancel/Escape leaves it unchanged. **Reload file** replaces the unsaved draft. Nested ignore files can also contain rules.
- Save compares the original fingerprint, preserves existing CRLF style, and atomically replaces the file. Outside edits produce a conflict and keep the draft for inspection/reload. Editing requires UTF-8, rejects NUL, and caps content at 1 MiB. Symlink/hard-link ignore files are refused; existing literal-path and repository-boundary restrictions still apply.
- Read-only desktop builds can inspect the list/editor but disable ignore mutations. Ignore/editor changes are working-tree edits, with no implied commit or push authority.

## Bulk Commit

- The warning about repositories with uncommitted changes is compact, bold text. Its final size reflects the user's later adjustment after the initial reduction.
- Repository cards are embedded directly in the page; there is no **Choose repositories…** modal, Done or Cancel step. Cards combine repository selection with the branch, staged/unstaged/untracked counts, changed-file total and selected-repository readiness; the duplicate selected-repository table and its Remove buttons are gone. Click a selected card again to deselect it. Cards omit visible paths; the full path is available on hover and remains searchable. Finder paths remain available in preparation/review/results. **Find a repository** disables autocomplete/autocorrect/spellcheck and has a trailing clear-search button. **Clear selection** below the field clears all selected repositories, including cards hidden by search.
- Card selection applies immediately to Bulk Commit and Overview. The 20-repository limit disables adding further cards while allowing deselection. Readiness remains on the selected cards, with one aggregate selected/ready/needs-attention summary. A selected repository missing from inventory remains as an unavailable card that can be deselected.
- A shared message and explicit per-repository overrides show which message will be used. Switching to shared preserves the repository draft. **Apply shared message to all** changes message-source choice, not saved draft text. Repository message editors have right-aligned Clear controls.
- File-source policy, included/excluded paths, hook policy and signing are checked again in the exact Core-produced review. Working content takes precedence when review-all includes a path with working changes; index-only retains staged content semantics.
- Bulk Commit’s Review repository/repositories button matches the single-repository Review commit button’s full width, 48 px minimum height and primary styling. Enabled review buttons shine; disabled buttons do not. Preparing, refreshing and executing use blur/spinner overlays naming the actual stage. Core progress drives per-repository execution feedback.
- A successfully completed bulk commit clears all repository-card selections, including Overview’s shared selection. Shared/repository message drafts and recorded results remain. Cancelled, failed, partial or uncertain batches retain selection for inspection and explicit retry.
- **Previous batches** starts collapsed. Cancelled batch cards carry a yellow phase badge. Partial success is retained; batches execute sequentially, stop on failure/cancellation, and require fresh review for eligible unfinished work. A local commit does not push.

## Remotes

Remotes leads with a connection summary: current branch, upstream, local tracking comparison, local inspection time and separate saved server-check information. Remote cards show destinations, transport, authentication assignment and restrictions. With no remotes, “No remote configured” is a red 24 px heading (twice its prior size) with 12 px spacing above and below. The entire Exchange work card is dimmed and disabled until a configured remote is known, including task buttons, selectors, advanced disclosures and its results-navigation button. Refresh remotes and saved history outside the card remain available; detecting a configured remote re-enables the card. Configuration origins and diagnostic details are secondary information.

**Exchange with remote** opens with the configured upstream selected when available. Choose **Check remote**, **Fetch**, **Pull** or **Push** to see the relevant controls. Fetch groups each review button with its step, shows which commit was checked or downloaded, and highlights the next review. Inline feedback follows review preparation, execution and the returned result. Fetch coordinates existing separately reviewed observation/download/import stages; it does not collapse their authority boundaries. Pull requires the supported clean fast-forward/upstream conditions. Direct exact Push applies when no outgoing submodule requirements need the dependency planner; submodule/multi-repository planning remains available.

Authentication setup opens for the relevant remote, supports explicit discovery/selection of local tools, and keeps manual fields available. Saving profiles/assignments refreshes their displayed state. Past checks/downloads start in closed history sections with retry and recorded-result navigation. Local refresh/inspection does not contact a server.

## Operation results

Operation results matches the Activity/Bulk Commit heading layout and provides operation type, result, repository and UTC date filters. **Apply audit filters** is enabled and shines only while unapplied filter changes exist and the page is idle; otherwise it is disabled.

The recorded-results explanation is a paragraph beneath the filters, with modest spacing above and more space before the cards. It is not collapsible. Cards expose recorded outcomes, phase badges, and technical details. Reading a result neither repeats an operation nor contacts a server. Interrupted reviews carry no authority; remote OIDs are past observations, and uncertain publication/reconciliation must be inspected.

## Settings and shared feedback

Settings opens through the toolbar or native **Command–Comma**, restores the last pane, and uses a pane-specific window title. The implemented panes are **Appearance**, **AI** and **Workspaces**. Authentication assignment remains contextual to Remotes, not an invented additional Settings pane.

- Appearance includes theme/scale controls and an editable scale percentage. Settings panels expand to fill available width.
- AI shows connection/model readiness, nearby validation and save feedback, and advanced settings that remain editable offline with saved model choices.
- Workspaces uses selectable saved-workspace cards, current-workspace status, Finder paths, Select all, selected count and explicit removal actions. Removal deletes saved definitions, not folders or Git repositories. A separate-workspace option supports intentional multiple definitions for one folder.
- Automatic-save progress, failure and retry are visible. Keyboard pane navigation and focus return are covered by targeted tests; exhaustive VoiceOver/contrast/scale acceptance remains open.
- Shared enabled-action shine runs on a 1.5-second cycle, with animation suppressed under reduced-motion preference. Color and shine supplement labels and disabled state rather than replacing them.

## Build and verification boundary

The updated development bundle was installed repeatedly at `/Applications/Commit Command.app`, with ad hoc signature verification and build/installed-content comparison. A running old process needs to quit/reopen to load a replacement. This is local development installation, not a notarized release or distribution acceptance.

See the [desktop README](../app/desktop/README.md) for build commands and the [latest reconciliation report](reports/DESKTOP_UI_RECONCILIATION_2026-11-16.md) for exact test checkpoints. Root `VERSION` is 0.3.0 (Tin Ferret); desktop manifests currently remain 0.2.6 and Core 0.1.1. Documentation reconciliation does not change those versions or publish a release.
