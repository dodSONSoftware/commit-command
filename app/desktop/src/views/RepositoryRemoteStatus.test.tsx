import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { Snapshot } from "../services/response.generated";
import { RepositoryRemoteStatus } from "./RepositoryRemoteStatus";

afterEach(cleanup);
const snapshot: Snapshot = {
  head: null,
  branch: "main",
  status: "",
  head_oid: null,
  unborn: false,
  detached: false,
  counts: { staged: 0, unstaged: 0, untracked: 0, conflicted: 0 },
  changes: [],
  tracking: null,
  remotes: ["origin", "backup"],
  operations: [],
  last_commit: null,
  generation: "fixture",
  observed_at_ms: 0,
};
it.each([
  [0, 0, "✓ Matches local tracking ref", "success"],
  [3, 0, "↑ Ahead 3", "modified"],
  [0, 7, "↓ Behind 7", "warning"],
  [3, 7, "↕ Diverged · ↑ 3 ↓ 7", "warning"],
  [null, null, "? Comparison unavailable", ""],
])(
  "shows local comparison %s/%s without claiming server freshness",
  (ahead, behind, label, tone) => {
    render(
      <RepositoryRemoteStatus
        snapshot={{
          ...snapshot,
          tracking: {
            reference: "refs/remotes/origin/main",
            oid: null,
            ahead,
            behind,
            comparison: "local_tracking_refs_only",
            fetch_freshness: null,
          },
        }}
      />,
    );
    expect(screen.getByText(label)).toHaveClass("badge");
    if (tone) expect(screen.getByText(label)).toHaveClass(tone);
    expect(screen.getByText("Compared with local tracking ref")).toBeVisible();
    expect(screen.getByText(/the server may have changed/)).toBeInTheDocument();
    expect(
      screen.getByText(/Configured remotes: origin, backup/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Upstream: origin\/main/)).toBeInTheDocument();
  },
);
it.each([
  [[], "○ No remote"],
  [["origin"], "◇ No upstream"],
  [undefined, "? Remote status unknown"],
])("distinguishes configured remotes %s", (remotes, label) => {
  render(<RepositoryRemoteStatus snapshot={{ ...snapshot, remotes }} />);
  expect(screen.getByText(label)).toBeVisible();
});
it("does not label an uninspected repository as having no remote", () => {
  render(<RepositoryRemoteStatus />);
  expect(screen.getByText("? Remote status unknown")).toBeVisible();
});

it.each([
  [0, 1, "Review 1 incoming commit"],
  [2, 0, "Review 2 outgoing commits"],
  [2, 1, "Compare branches"],
  [0, 0, "✓ Up to date"],
] as const)(
  "shows the checked branch review for %s/%s",
  (ahead, behind, label) => {
    render(
      <RepositoryRemoteStatus
        snapshot={{
          ...snapshot,
          upstreamChecked: 1,
          incoming: ["abc1234 Update README"],
          outgoing: [],
          tracking: {
            reference: "origin/main",
            oid: null,
            ahead,
            behind,
            comparison: "local_tracking_refs_only",
            fetch_freshness: null,
          },
        }}
      />,
    );
    expect(screen.getByText(label)).toBeVisible();
    if (behind) expect(screen.getByText("Update README")).toBeInTheDocument();
  },
);

it("keeps checking and failed states explicit alongside dated last-known results", () => {
  const checked = {
    ...snapshot,
    upstreamChecked: 2000,
    upstreamError: "Connection refused",
    upstreamLastKnown: { ahead: 0, behind: 3, checked: 1000 },
    tracking: {
      reference: "origin/main",
      oid: null,
      ahead: null,
      behind: null,
      comparison: "local_tracking_refs_only",
      fetch_freshness: null,
    },
  };
  const view = render(
    <RepositoryRemoteStatus
      snapshot={{ ...checked, upstreamChecking: true }}
    />,
  );
  expect(screen.getByText("Checking upstream…")).toBeVisible();
  expect(screen.getByText(/Previous check failed ·/)).toBeVisible();
  expect(
    screen.getByText(/Last successful check: 0 ahead · 3 behind/),
  ).toBeVisible();
  view.rerender(<RepositoryRemoteStatus snapshot={checked} />);
  expect(screen.getByText("? Upstream check failed")).toBeVisible();
  expect(screen.getByText(/Check failed ·/)).toBeVisible();
  expect(screen.queryByText("✓ Matches local tracking ref")).toBeNull();
});
