# Remotes implementation plan

## Final follow-up — November 16

Exchange work is now disabled as a whole while no configured remote is known: native disabled-fieldset semantics cover all controls and inert blocks the entire subtree, including advanced disclosures and keyboard focus. The card is dimmed; refresh and history outside the card remain available. Local refresh detecting a configured remote re-enables it. Review dialogs render outside the disabled subtree so they cannot become trapped.

The “No remote configured” heading is now red, 24 px (twice its former size), with 12 px vertical margins.

The connection-summary/card, task/authentication and history/feedback passes below remain implemented. Shared page headers now align Operation results with Activity and Bulk Commit; the workspace-switch control belongs on Overview. Operation results explanation is an ordinary paragraph below filters. Apply audit filters is enabled/animated only for unapplied edits while idle. Cancelled batches have the yellow phase badge, write notifications dismiss on opening results, and shared shine is 1.5 seconds with reduced-motion suppression. See the [current guide](DESKTOP_UI_GUIDE.md#remotes) and [reconciliation report](reports/DESKTOP_UI_RECONCILIATION_2026-11-16.md). The original remote checks below are targeted observations, not broader compatibility signoff.

## Pass 1 — Connection summary and remote cards

- Show current branch, upstream, local inspection time, and local tracking comparison.
- Distinguish saved server observations from local configuration checks.
- Give each remote a distinct card with fetch/push destinations, transport, authentication assignment, and direct configuration access.
- Keep configuration origins and technical diagnostics available without crowding common tasks.
- Provide honest empty, loading, error, and retry states; remote creation remains outside the existing Core contract.

## Pass 2 — Tasks and authentication

- Expose Check remote, Fetch, Pull, and Push entry points with clear effects and prerequisites.
- Offer locally known branch choices and retain manual full-reference entry.
- Preserve separate native reviews for observation, download, import, upstream assignment, pull, and push publication.
- Open authentication settings directly for the chosen remote; preserve independent native authentication review.
- Keep submodule-aware push planning and existing validation intact.

## Pass 3 — History, feedback, and verification

- Keep saved checks and downloads in closed history sections, with adjacent retry and recorded-result navigation.
- Verify keyboard controls, labels, status text, small-window layout, stale-response handling, and reduced-motion styling.
- Add regression coverage for task prerequisites and filter/status feedback, run frontend checks, build, and install the application.

## Additional requested feedback

- Shine enabled Bulk Commit review actions.
- Enable and shine Apply audit filters only for unapplied changes.
- Show a yellow phase badge on cancelled Batch Commit result cards.

## Completion and validation

All three passes are implemented. Remote cards expose scoped authentication assignments, local inspection and tracking timestamps, saved server-check information, destinations, and visible restrictions. Task controls provide known branch choices, advanced reference entry, separately reviewed Fetch stages, clean-upstream Pull prerequisites, and direct exact Push review for updates without outgoing submodule requirements. The existing dependency planner remains available for submodule and multi-repository publication. History starts closed; feedback, retry states, keyboard activation, authentication focus return, and reduced-motion shine styling are covered.

Validation on 2026-11-15:

- Frontend suite: 337 tests passed across 49 files.
- TypeScript, ESLint, production frontend build, and native custom-protocol build passed.
- Formatting passed for the changed files. Repository-wide formatting still flags the previously modified `HistoryGraph.test.tsx`; it was left untouched by this work.
- Built bundle and `/Applications/Commit Command.app` passed strict signature verification; installed files matched the built bundle.
- Relaunched the installed app, observed startup on Workspace Overview, inspected the Remotes connection summary/cards/task controls, and verified cancelled Batch Commit badges and audit-filter enable/apply/disable behavior in the native UI.
- Live verification used local reads; remote checks, downloads, imports, pulls, pushes, and authentication changes were not executed. This was targeted UI and keyboard verification, not a full WCAG audit.
- Prior bundle retained at `/Applications/.commit-command-install.gxqbzi8q/previous.app`.
