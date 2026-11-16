# Commit Command UI and UX overhaul plan

## Implemented follow-up and superseded proposals — November 16

This document retains the original review/proposal baseline. Use the [current UI guide](DESKTOP_UI_GUIDE.md), individual implementation plans, [reconciliation report](reports/DESKTOP_UI_RECONCILIATION_2026-11-16.md) and [execution status](EXECUTION_STATUS.md) for delivered behavior and evidence. Overview/Activity, Bulk Commit, Remotes, Settings, Changes and the later ignore/editor/copy/feedback corrections have implemented checkpoints.

Final user corrections supersede earlier proposals: Bulk Commit selection is inline and immediate; Generation details is always visible; explicit AI Assist has no additional Send source dialog; Stop tracking and ignore was removed; Settings currently has Appearance, AI and Workspaces, with authentication contextual to Remotes. An in-app remote URL editor, the proposed Connections pane, measured 50% task reduction, full WCAG/VoiceOver conformance, and remaining release/AI/backup scope are not claimed as delivered by this review.

November 15, 2026 · Proposal for review · Repository baseline 96a2190

Commit Command should let a person understand repository state, inspect changes, commit, and exchange work with a remote through clearly named actions. Retain the visual character the user likes while improving task flow, information hierarchy, feedback, and accessibility.

The review begins with the overall application experience. Work from launch and workspace selection through orientation, Overview, repository work, and supporting workflows. Review each stage against the design references before changing its screens. Overview includes the previously agreed twelve-month activity calendar.

This order follows the user journey across the whole application. Screen layout is evaluated within the purpose and context of each stage.

## Design references and their application

| Reference | Application to this plan |
|---|---|
| Apple Human Interface Guidelines | Make macOS the primary interaction reference. Use familiar command locations, keyboard behavior, readable layouts, and restrained interruptions. |
| DesignSystems.one Apple HIG overview | Use its overview to identify foundations and components worth reviewing. Its token values are labeled illustrative. Obtain platform requirements from Apple and validate the app's own tokens. |
| Nielsen Norman Group usability heuristics | Evaluate discoverability, terminology, visibility of status, consistency, error prevention, control, and task effort. |
| WCAG 2.2 | Adopt Level AA as the proposed webview accessibility target, including applicable Level A criteria and complete workflows. Pair this with native macOS testing. |
| Microsoft Windows app design | Apply its guidance on clear navigation, command placement, and adaptive layouts when organizing desktop tasks. |

These references guide design choices. The screen structure, milestones, and usability targets below are proposals for Commit Command. [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/) · [DesignSystems.one overview](https://www.designsystems.one/design-systems/apple-hig) · [NN/G heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [Microsoft design overview](https://learn.microsoft.com/en-us/windows/apps/design/)

Apple's toolbar guidance places common commands near the content they affect, and its alert guidance favors essential information and actionable interruptions. Microsoft's commanding and navigation guidance reinforces organizing screens around people's tasks. [Designing for macOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-macos) · [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) · [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) · [Commanding basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/commanding-basics) · [Navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics)

## Current problems and evidence

This assessment uses the current source, the supplied screenshots, and the Gitea interaction testing in this chat. Accessibility compliance, task timings, and general user success rates still need measurement.

| Priority | Observed issue | Consequence | Proposed correction and owning area |
|---|---|---|---|
| Critical | A single-repository push is reached through “Push repositories with submodules,” observation selection, and source inspection. | The basic command is buried inside a specialized workflow. | Put Push in the repository command bar. Reuse publication services. RemoteInspector and PushDependencyPlanner. |
| Critical | Pull requires observation, download, and import records before “Pull fetched changes.” | People must manage transport artifacts to update a branch. | Present one guided task coordinating those stages and required reviews. RemoteInspector and OperationReview. |
| High | OperationReview displays summaries and serialized plans in preformatted blocks. | Paths, identifiers, and implementation details dominate the decision. | Introduce typed review summaries with expandable technical detail. |
| High | Overview can show “Up to date” against a cached tracking reference while Gitea has a newer commit. | A local comparison looks like current server knowledge. | Distinguish local comparison, last remote check, and verified publication. RepositoryRemoteStatus and Overview. |
| High | PushDependencyPlanner is keyed by workspace and results revision. Its result display is lost when it remounts. | A successful action can lose its immediate confirmation. | Keep operation feedback in stable application state. App and OperationReview. |
| High | Authentication setup asks for helper paths, agent sockets, identity files, and assignments in a large form. | Setup assumes knowledge of transport implementation. | Guide tool and connection selection, with manual fields available when needed. AuthenticationSettings. |
| High | Recovery occupies a large area above ordinary repository content. | Several unavailable paths can dominate workspace navigation. | Add a compact issue summary linked to focused recovery. RepositoryIdentityRecovery. |
| Medium | Sidebar navigation, open tabs, subtabs, and disclosures compete for attention. | People must infer which controls navigate and which perform work. | Give each navigation level a stable purpose. App and WorkspaceTabs. |
| Medium | ISO timestamps, hashes, technical guidance, and repeated scope warnings occupy routine screens. | Scanning becomes slow. | Show relevant counts and local time. Provide exact values and logs in details. |
| Medium | Workspace names and long paths share checkbox labels. | The list is difficult to scan at narrow widths. | Use aligned rows, secondary paths, and a selection toolbar. WorkspaceSettings. |

The source already contains theme variables, focus styling, resizable panels, saved drafts, settings sections, and operation journals. Extend those foundations. Main owners include [App](../app/desktop/src/views/App.tsx), [RemoteInspector](../app/desktop/src/views/RemoteInspector.tsx), [OperationReview](../app/desktop/src/views/OperationReview.tsx), [AuthenticationSettings](../app/desktop/src/views/AuthenticationSettings.tsx), and [app.css](../app/desktop/src/styles/app.css).

## Visual direction and navigation

Retain the blue-gray palette, light and dark themes, branding, repository sidebar, open tabs, and technical workspace character. Reduce vertical space spent on branding and repeated headings so diffs, changes, history, and task feedback have room.

Use the existing Inter and system-font stack. Establish shared tokens for typography, spacing, control sizes, borders, focus, and semantic status colors. Choose final dimensions through the first prototype, with normal and compact density variants.

| Surface | Contents |
|---|---|
| Application toolbar | Workspace picker, Open folder, Settings, and workspace context |
| Sidebar | Overview, Activity, Operations, repository search, and repository list |
| Open tabs | Persistent Overview and closable repository tabs |
| Repository header | Repository name, branch, concise sync state, Fetch, Pull, and Push |
| Repository views | Changes, History, and Remotes |
| Contextual selection toolbar | Commit selected repositories and Push selected repositories |
| Bottom status area | Current task and workspace monitoring, linked to Operations |
| Settings window | Appearance, Workspaces, Connections, and AI |

Activity should emphasize human-readable workspace events. Operations should emphasize running work, results, and recovery. Remotes should show destinations, tracking relationships, last check, and connection actions. Its advanced section can hold refspecs and configuration origins.

This applies consistent placement and keeps related pages close together. [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics)

## Daily workflow redesign

### Review changes and commit

Keep the file list, diff, and composer together. Distinguish selecting a file for inspection from including it in a commit. Present staged and unstaged groups with explicit Stage and Unstage actions.

The composer should show included file count, message, and relevant hook or signing state. AI assistance belongs next to the message field and supplies an editable suggestion. Manual text remains a complete workflow.

Show completion with repository, subject, and short hash. Preserve drafts on failure. When a hook changes files, identify those changes and offer a route back to review.

### Fetch and Pull

Fetch should coordinate checking the selected branch, downloading objects, and updating the tracking reference. Keep progress and necessary decisions in one task surface. Carry the reviewed remote and branch through the stages.

Pull should begin the same guided flow, show incoming commits, then offer the clean fast-forward update. Explain local changes or divergence beside the blocked action.

| Stage | What the person sees |
|---|---|
| Choose Pull | Current repository, local branch, remote, and destination |
| Check remote | Connection review where required and clear progress |
| Download and import | Stage progress and required approvals in the same task surface |
| Review incoming work | Commit list, file summary, and proposed branch update |
| Confirm update | Exact fast-forward review |
| Complete | Updated branch, changed files, and durable result |

This needs a workflow coordinator over existing Core requests. Map every current authority boundary to an explicit user action where required. Any consolidation of approvals needs a specific Core contract and regression tests.

Use plain branch names in routine controls. Keep full Git references in details and an advanced reference field.

### Push

Push from the active repository should prepare a readable review of its source branch, destination, outgoing commits, and checks. Common repositories should reach this directly from their header.

Show submodule requirements when the source actually has them. Offer batch selection from the workspace context. Preserve child-first execution, partial-success records, stale-parent stops, and fresh retry requirements.

Display “Pushed 1 commit to origin/main” only after verification. An uncertain outcome should say “Push outcome needs checking” and offer inspection. Keep results accessible across navigation and restarts through the operation record.

### Configure a connection

Show the destination and saved connections first. Offer discovered authentication tools for explicit selection. Validate the connection through a user-initiated test, with its result beside it.

Place reusable connections in Settings and repository assignments beside the destination. Put manual helper, known-hosts, public-identity, and agent fields in advanced setup when needed.

Retain exact destination binding and host verification. A changed SSH key needs external verification instructions. An unsupported URL should identify supported transports and the next setup step.

A remote URL editor would add a Git configuration mutation and needs a separately specified contract if required during implementation.

### Manage workspaces

Use selectable rows with workspace names and secondary paths. Show Select all, selected count, Remove selected, and Clear all consistently. Report partial failures against affected rows.

Explain removal's effect briefly beside the action. Initially provide “Open folder again” for recovery. Undo needs a reviewed restoration contract for saved definitions.

### Batch work, AI, and recovery

Batch reviews should summarize selected repositories, changes, messages, and execution order. Show per-repository progress and preserve completed outcomes during retry.

AI settings should lead with provider, model, and connection status. Put tuning in Advanced. Source-transfer reviews should summarize content and destination with explicit approval.

Recovery should identify the repository, observed state, available safe actions, and work requiring inspection. Keep technical records in details. Use “Inspect outcome” when execution may already have happened.

These proposals apply familiar terminology, visible feedback, contextual help, and error prevention. [NN/G heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)

## Shared interaction patterns

Build a small component set as the first workflows need it.

- A repository command bar with primary actions and inline reasons for unavailable actions.
- A task panel showing stage, review, progress, outcome, and available cancellation.
- Typed reviews showing repository, branch, proposed changes, destination, and relevant risks.
- An operation result summary linked to the durable record.
- Consistent settings rows, validation, empty states, and issue summaries.

Keep exact commits, paths, hook decisions, destination information, and uncertainty available during review. Technical JSON belongs in a secondary details view. Confirmation buttons should name the action, such as Push, Pull, or Commit.

Errors should identify the problem, affected repository, and next available action. Dirty-worktree guidance must distinguish staged edits, unstaged edits, and untracked files so its proposed remedy is accurate.

Keep task feedback anchored to its repository. Cancellation availability depends on the stage. Show the observed outcome if cancellation arrives after publication. Reserve modal interruption for decisions needing immediate attention. [Apple alerts](https://developer.apple.com/design/human-interface-guidelines/alerts)

## Accessibility and layout acceptance

Propose WCAG 2.2 AA for the webview and native VoiceOver validation for the complete app. The following focused checks belong within a full criteria review.

| Area | Acceptance |
|---|---|
| Contrast | Text meets 4.5:1, or 3:1 for qualifying large text. Meaningful control graphics meet 3:1. |
| Keyboard | Complete tasks with logical focus, visible focus, and reliable return from dialogs. |
| Focus visibility | Sticky content and panels keep focused controls visible. |
| Sizing | Support 200% text resizing and applicable reflow at 320 CSS pixels. Evaluate essential two-dimensional content separately. |
| Pointer targets | Meet 24×24 CSS pixels or allowed spacing or other exceptions. |
| Semantics | Expose correct names, roles, states, labels, and status announcements. |
| Forms | Identify field errors and support accessible authentication. |
| Dragging | Provide alternatives to drag interactions. |

Coverage must include all applicable A and AA criteria and complete task sequences. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

Test VoiceOver reading order, repository selection, diffs, reviews, status, and settings. Respect Reduce Motion and system appearance. Check 100%, 125%, 150%, and 200% UI scale, small windows, and long paths. Proposed 1024×768 and 1440×900 window tests supplement reflow testing. [Apple accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)

## Review and implementation sequence

| Order | Experience to evaluate | Questions to resolve and evidence to collect |
|---|---|---|
| 1 | Opening the app and entering a workspace | Can a returning user resume work and a first-time user identify Open folder? Are loading, missing roots, discovery, and empty states understandable? Are saved workspaces recognizable? |
| 2 | Understanding the application | Can the user distinguish workspace-wide pages, repository tabs, repository views, settings, and commands? Can they explain where they are and return to Overview? |
| 3 | Understanding the workspace in Overview | Can the user identify changes, issues, current branch, selection, and cached remote state? Are search, filters, sorting, Table/Tree, and batch-selection actions discoverable? Include the activity calendar described below. |
| 4 | Opening and moving between repositories | Are opening, switching, closing, and restoring tabs predictable? Are draft, selection, scroll, and view state retained appropriately? |
| 5 | Inspecting changes and making a commit | Can the user distinguish inspecting, selecting, staging, and committing? Can they understand a diff and identify exactly what will be committed? |
| 6 | Understanding history and workspace activity | Are commit relationships, dates, authorship, filters, and navigation between activity and repository history understandable? |
| 7 | Connecting to remotes and exchanging work | Can the user configure a supported connection and complete Fetch, Pull, and Push with clear decisions and results? |
| 8 | Working across multiple repositories | Is selection scope clear? Can the user understand messages, execution order, dependencies, partial success, and fresh retry? |
| 9 | Using settings and optional assistance | Are Appearance, Workspaces, Connections, AI, and Actions organized and understandable? Can manual work proceed comfortably with AI unconfigured? |
| 10 | Handling interruption and returning to work | Are errors, cancellation, uncertain outcomes, restart recovery, and saved state understandable across the preceding journeys? Validate these cases throughout the review. |

For each stage, record the current journey, identify concrete friction, map findings to the references, propose the smallest coherent improvement, and walk through the proposal with the user. Implement and validate the agreed experience incrementally. Carry shared patterns forward as their requirements become clear.

### Overview and the activity calendar

The activity calendar is an existing product requirement. Decisions D-016 and D-017 and specification section 5.7 describe timeline, lanes, and a twelve-month contribution heatmap. Overview now includes a compact twelve-month calendar using the existing activity service, alongside summary filters and the repository list. Selecting a day opens Workspace Activity with that UTC date applied. Calendar collapse and detailed table-column preferences are saved with the workspace.

Use the current activity service and its repository/OID deduplication. Count Git commits across local branches using the existing committer-time attribution. Label the scope and timezone explicitly. The proposed default is the active workspace, all authors, and the last twelve months. Describe this as workspace commit activity so people can distinguish it from an individual's hosted-service contribution history.

Present month and weekday labels, a readable count, and an intensity legend. A day should reveal its date and count by keyboard as well as pointer. If selecting a day opens its commits, provide a keyboard-operable route and adequate target spacing or an equivalent day-selection control. Reuse the daily counts table as an accessible alternative.

Account for loading, an empty history, unavailable repositories, and incomplete or bounded history results. A missing result must be distinguishable from a confirmed zero. Avoid announcing a complete twelve-month total when the activity query is truncated.

Evaluate placement and height together with the summary cards and repository list. The calendar's position is a design choice to review during the Overview stage. Its addition should preserve efficient access to repository state on a laptop-sized window.

Sources include [the activity decisions](DECISIONS_AND_OPEN_ITEMS.md), [specification section 5.7](GITFLEET_SPECIFICATION.md), [WorkspaceActivity](../app/desktop/src/views/WorkspaceActivity.tsx), and [the activity service](../app/core/src/activity.rs).

### Delivery checkpoints

1. Agree on the application journey and navigation model through the launch, workspace, and orientation review.
2. Deliver the improved workspace entry and Overview experience, including the activity calendar.
3. Apply shared patterns to repository navigation, changes, commits, and history.
4. Improve remote, batch, settings, AI, and Action workflows in journey order.
5. Complete whole-app usability, accessibility, failure, and restart acceptance.

Accessibility and recovery are evaluated in every stage. Final acceptance consolidates the evidence across the complete application.

Use the existing Tauri/React adapter and Rust Core. Keep execution, authentication, immutable reviews, cancellation, journals, and recovery in Core. Extend typed contracts where orchestration needs new state. Include migration coverage when changing saved navigation or settings.

Focus edits on the identified screen owners, bridge, and necessary application facade changes. Extract shared components as repeated workflow requirements emerge.

## Verification and proposed success targets

Use the local Gitea repositories as fixtures. Record prompting, completion time, navigation steps, and recovery outcome. Count technical substeps separately from user decisions.

- Fetch, Pull, and Push are visible from an active repository.
- A configured single-repository task requires no entry of hashes, full references, tool paths, or socket paths.
- Progress appears immediately and stays attached to the task.
- Verified results remain accessible after navigation and restart.
- The user can distinguish cached comparisons from server checks and identify the next action.
- Repeated daily tasks require at least 50% fewer navigation and selection steps than the measured baseline. This is a proposed product target, with timings measured separately.
- The user completes core scenarios without coaching in two successive walkthroughs.
- Follow-up sessions with several Git users check understanding beyond this chat.

Cover opening and switching workspaces, selective commits, AI-assisted messages, setup, successful Fetch/Pull/Push, local edits, divergence, stale reviews, connection failure, cancellation, partial batch success, interrupted publication, large inventories, long paths, and native restart.

Run component and contract checks, then Core regressions for execution changes. Test the exact installed bundle with keyboard and VoiceOver. Automated accessibility checks supplement manual testing.

## First review of opening and resuming work

This review uses current code and the screenshots supplied in this chat. Fresh launch timings and assistive-technology behavior require a separate interaction test.

### Existing foundations

The app restores the active workspace and saved repository presentation, saves presentation before switching, uses the macOS folder picker, and continues known-repository monitoring during bounded discovery. Canceling the folder picker returns before creating a workspace. These behaviors support a predictable entry experience.

### Changes in priority order

| Priority | Finding | Proposed behavior |
|---|---|---|
| High | The shell is inert while loading, but loading has no dedicated visible state. Initial Core startup scans the active workspace before initialization returns. | Show a stable startup surface with the named workspace and current stage. Separate restoring saved state from checking repositories where the host can safely support it. Display real counts during discovery and indicate previously recorded data. |
| High | With no workspace, the app renders the ordinary Overview shell, summary metrics, table headings, and an empty-state instruction. | Show a focused first-use state with Open folder as the primary action and a short explanation that a workspace groups Git repositories under a folder. Distinguish Open folder from cloning or initializing a repository through clear copy. |
| High | The workspace picker shows names alone, even though names can collide and paths can move. | Show saved workspace name and secondary path, mark the active entry, and expose the full path accessibly. Keep workspace management discoverable from this control. |
| High | Open folder always calls Create, and workspace creation assigns a new ID without checking for an existing canonical root. | Recognize existing saved roots. Offer the matching saved workspace for activation. Support an explicit new-definition choice when intentionally using different settings for the same root. |
| High | Missing roots surface through discovery errors and repository recovery, without a focused workspace-level recovery experience. | Name the unavailable folder and offer Retry, Choose another workspace, and access to workspace management. A Locate folder action needs an identity-aware root-update contract. |
| High | The same empty message is used for a workspace with zero discovered repositories and a populated workspace whose filters hide every row. | Distinguish scanning, no repositories found, no filter matches, and an incomplete scan. Show the relevant action for each state. |
| Medium | The active workspace and repository presentation restore, but Operations, Activity, and Bulk Commit destinations use view flags initialized to false. | Persist an appropriate last destination alongside tab state. Resume safe presentation context and show recorded interrupted work for inspection. |
| Medium | Workspace switching saves the old presentation before activation, but its feedback is a general busy state. | Show “Opening [workspace]…” immediately, restore that workspace's presentation, then identify discovery progress in context. Preserve the current workspace on a failed save or canceled picker and report partial activation accurately. |
| Medium | Startup errors use “Desktop connection unavailable” for any failure from loading workspace, presentation, composer, or inventory. | Distinguish app initialization failure, inaccessible workspace, failed saved-state load, and discovery trouble. Provide a relevant retry and retain technical details on demand. |

These findings follow the entry paths in [App](../app/desktop/src/views/App.tsx), initialization in [Application](../app/core/src/application/mod.rs), and workspace creation in [WorkspaceService](../app/core/src/workspace.rs).

### Proposed entry behavior

- With no saved workspace, display the focused Open folder entry state.
- With an available previous workspace, resume its safe saved context and visibly check repository state.
- With saved workspaces and no active choice, show the saved-workspace chooser with paths and Open folder.
- With an unavailable previous root, retain its identity and offer workspace-level recovery and switching.
- With interrupted work, restore the workspace and show an actionable notice linked to its recorded outcome.
- On switching, make the destination and loading stage clear while preserving drafts and selections.

Apple recommends prompt access and detailed state restoration at launch. NN/G's status visibility, recognition, and recovery principles support the proposed workspace chooser and state-specific feedback. [Apple launching](https://developer.apple.com/design/human-interface-guidelines/launching) · [NN/G heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)

### First-stage acceptance

1. A first-time user can identify Open folder and explain what opening it will do.
2. A returning user recognizes the restored workspace and destination.
3. Reopening a folder does not accidentally create a duplicate saved definition.
4. Two same-named workspaces can be distinguished by path using mouse, keyboard, and VoiceOver.
5. Slow startup and discovery show meaningful progress without false completion percentages.
6. Empty, filtered, scanning, and unavailable states provide distinct explanations and useful actions.
7. Canceling the picker preserves the current workspace and draft.
8. Switching and restart preserve the intended presentation and report interrupted operations.
9. Startup announcements and focus transitions are verified in the native app.
