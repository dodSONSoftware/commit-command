# Workspace Activity implementation plan

## Final follow-up — November 16

Overview activity starts expanded in a default/new presentation while saved collapse preferences remain respected. Clicking Refresh workspace opens the modal blur/spinner before scanning or showing an activity-loading placeholder. Activity loading on Overview and the full Activity page uses the Refreshing overlay; period/result state remains behind it. Timeline, By repository and Calendar share one UTC period. The [current guide](DESKTOP_UI_GUIDE.md#workspace-overview-and-activity) records filters, coverage and History return behavior; the [reconciliation report](reports/DESKTOP_UI_RECONCILIATION_2026-11-16.md) distinguishes earlier native observations from final focused checks.

## Scope
Implement the reviewed Activity experience while preserving local-only reads, repository identity handling, and existing navigation. Keep existing uncommitted work intact.

## Sequence
1. Consolidate Activity's heading and workspace context; put technical explanations in details and add Refresh activity.
2. Introduce one saved period (7 days, 30 days, 12 months, custom) shared by all views; preserve explicit days opened from Overview.
3. Keep repository and period visible; move author and reference filters under More filters. Discover repository refs, explain workspace-wide exact refs, validate input, show pending edits, and add Reset filters.
4. Present Timeline, By repository, and Calendar as a consistent segmented control with one applied-scope/results summary.
5. Group readable commit rows by day; include subject, repository, author, UTC time, short ID and History destination. Preserve Activity state when returning from History.
6. Share the accessible Overview calendar with Activity, including keyboard/date navigation, legend, honest partial coverage, daily commit drilldown and the saved zero-day preference.
7. Add local loading/retry/empty/coverage states; prevent stale requests from replacing newer results.
8. Verify date boundaries, filters, all views, incomplete coverage, retries, navigation and saved-state compatibility; lint/build, install and smoke-test the macOS app.

## Acceptance
Changing presentation never changes period. Unknown coverage is never presented as confirmed zero. Filter and view choices survive navigation/restart. Calendar days open matching commits without dropping the other filters. Installed app exposes all revised controls.

## Progress
- All seven reviewed areas implemented.
- Shared calendar and saved period/day state implemented; legacy state defaults remain compatible.
- Shallow repositories now mark Activity coverage incomplete.
- Validation: 294 frontend tests passed; affected components rechecked with 83 passing tests after calendar composition changes. Seven Core graph/activity tests, four state tests, and the navigation restart integration test passed. Lint, generated contracts, frontend/native builds, and installed signature checks passed.
- Installed UI checks: Timeline/By repository/Calendar retained the same scope; calendar day drilldown, History return navigation, restart restoration, pending filter feedback, and real repository branch discovery worked.
- Final layout sizing and packaging verification completed with the installed app. No commit or push performed.
