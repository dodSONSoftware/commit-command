# Ignored files and .gitignore editing

## Final controls and scope — November 16

Ignored filenames now toggle read-only working-file inspection in the shared middle pane, with filename copy, text/binary preview handling and the existing “No file selected” empty state. Unignore remains a separate action; previewing never stages or includes an ignored file.

Edit .gitignore is directly below the Ignored files summary, before the filter/list. Ignored files starts collapsed; staged/working groups start open and are also collapsible. Ignore is only for currently untracked, nonconflicted files. Unignore restores visibility without staging or resuming tracking. The editor changes only root .gitignore and warns that nested rules may exist; Save is explicit, Reload replaces the draft, and Cancel/Escape does not write.

The experimental Stop tracking and ignore feature was removed at the user's request. Its action, application request, native mutation route, styles and dedicated tests are absent; do not describe prior stop-tracking test counts as validation of a current capability. The existing ignored-file/editor contract remains. See the [current guide](DESKTOP_UI_GUIDE.md#ignore-and-unignore) and [reconciliation report](reports/DESKTOP_UI_RECONCILIATION_2026-11-16.md) for later checks and installed-bundle limits.

1. Add read-only ignored-file discovery and a collapsed section beneath Changed files, including filename filtering and refresh/error feedback.
2. Add Unignore for exact rules, broader patterns, ignored parent directories and nested .gitignore rules; preserve unrelated exclusions and refresh the working-tree view.
3. Add a root .gitignore editor with Save/Cancel, optimistic concurrency checks, atomic replacement and preservation of existing content until Save.
4. Test real Git behavior in disposable repositories, UI navigation and errors, regenerate contracts, build, install and inspect the updated app without altering user ignore rules.

Completed all four steps. Validation: 363 frontend tests, 12 focused Core checks, type checking, ESLint, formatting and contract checks passed. Native validation passed 33 checks (one timing-sensitive disposable Keychain test passed on retry); two tests remained intentionally ignored. Built and installed the signed development bundle in /Applications/Commit Command.app and verified its signature and installed contents. Live inspection confirmed the section starts collapsed, lists ignored files with Unignore, and opens the root .gitignore editor with Reload, Cancel and Save. Closed the editor with Cancel without changing the user's ignore rules.
