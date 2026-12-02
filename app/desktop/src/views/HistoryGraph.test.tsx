import { layoutPage } from "./historyLayout";
import { useState } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GraphLines, HistoryGraph } from "./HistoryGraph";
import type { Bridge } from "../services/bridge";
import type { Commit } from "../services/response.generated";
afterEach(cleanup);
const oid = { format: "sha1" as const, hex: "1".repeat(40) };
const parent = { format: "sha1" as const, hex: "2".repeat(40) };
const commit: Commit = {
  oid,
  tree: oid,
  parents: [parent],
  author: [],
  committer: [],
  author_time: 1,
  committer_time: 1,
  message: Array.from(new TextEncoder().encode("Graph commit")),
};
it("draws only real parent edges and no synthetic incoming edge for a new tip", () => {
  const { container } = render(
    <GraphLines
      row={{ commit, lane: 0, tip: true, before: [oid], after: [parent] }}
    />,
  );
  expect(container.querySelectorAll("path")).toHaveLength(1);
  expect(container.querySelectorAll("circle")).toHaveLength(1);
});
it("renders real commit selection and keeps large loaded histories virtualized", async () => {
  const onSelect = vi.fn();
  const request = vi.fn<Bridge["request"]>().mockResolvedValue({
    kind: "graph",
    value: {
      rows: Array.from({ length: 100 }, (_, i) => ({
        commit: {
          ...commit,
          oid: { ...oid, hex: i.toString(16).padStart(40, "0") },
        },
        lane: 0,
        tip: i === 0,
        before: [oid],
        after: [parent],
      })),
      references: [],
      next: null,
      shallow_boundaries: [],
      generation: "g",
    },
  });
  const bridge: Bridge = {
    epoch: 1,
    request,
    capabilities: async () => ({ writes_enabled: false }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: async () => {},
  };
  render(
    <HistoryGraph
      bridge={bridge}
      act={(action) => action()}
      workspace="ws"
      worktree="wt"
      selected={null}
      reference=""
      onReference={() => {}}
      onSelect={onSelect}
    />,
  );
  const rows = await screen.findAllByRole("button", { name: /Graph commit/ });
  expect(screen.getByText("Description")).toBeVisible();
  expect(screen.getByText("Author")).toBeVisible();
  expect(rows.length).toBeLessThan(100);
  fireEvent.click(rows[0]);
  expect(onSelect).toHaveBeenCalledWith("0".repeat(40));
  fireEvent.scroll(screen.getByLabelText("Commit graph"), {
    target: { scrollTop: 34 * 80 },
  });
  const lastRows = screen.getAllByRole("button", { name: /Graph commit/ });
  fireEvent.click(lastRows.at(-1)!);
  expect(onSelect).toHaveBeenLastCalledWith(
    (99).toString(16).padStart(40, "0"),
  );
});
it("navigates to virtualized commits with End and keeps keyboard focus on the selected row", async () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({
    commit: {
      ...commit,
      oid: { ...oid, hex: i.toString(16).padStart(40, "0") },
    },
    lane: 0,
    tip: true,
    before: [oid],
    after: [parent],
  }));
  const request = vi.fn<Bridge["request"]>().mockResolvedValue({
    kind: "graph",
    value: {
      rows,
      references: [],
      next: null,
      shallow_boundaries: [],
      generation: "g",
    },
  });
  const bridge: Bridge = {
    epoch: 1,
    request,
    capabilities: async () => ({ writes_enabled: false }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: async () => {},
  };
  const run = (action: () => Promise<void>) => action();
  function Harness() {
    const [selected, select] = useState<string | null>(null);
    return (
      <HistoryGraph
        bridge={bridge}
        act={run}
        workspace="ws"
        worktree="wt"
        selected={selected}
        reference=""
        onReference={() => {}}
        onSelect={select}
      />
    );
  }
  render(<Harness />);
  const first = (
    await screen.findAllByRole("button", { name: /Graph commit/ })
  )[0];
  first.focus();
  fireEvent.keyDown(first, { key: "End" });
  await waitFor(() =>
    expect(document.activeElement).toHaveAttribute(
      "data-oid",
      rows[99].commit.oid.hex,
    ),
  );
  fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
  await waitFor(() =>
    expect(document.activeElement).toHaveAttribute(
      "data-oid",
      rows[98].commit.oid.hex,
    ),
  );
  fireEvent.keyDown(document.activeElement!, { key: "Home" });
  await waitFor(() =>
    expect(document.activeElement).toHaveAttribute(
      "data-oid",
      rows[0].commit.oid.hex,
    ),
  );
});

it("carries octopus merge paths and their colors through every page split", () => {
  const ids = ["merge", "one", "two", "three", "root"].map((hex) => ({
    ...oid,
    hex,
  }));
  const row = (
    at: number,
    parents: number[],
    lane: number,
    before: number[],
    after: number[],
  ) => ({
    commit: { ...commit, oid: ids[at], parents: parents.map((i) => ids[i]) },
    lane,
    tip: at === 0,
    before: before.map((i) => ids[i]),
    after: after.map((i) => ids[i]),
  });
  const rows = [
    row(0, [1, 2, 3], 0, [0], [1, 2, 3]),
    row(1, [4], 0, [1, 2, 3], [4, 2, 3]),
    row(2, [4], 1, [4, 2, 3], [4, 3]),
    row(3, [4], 1, [4, 3], [4]),
    row(4, [], 0, [4], []),
  ];
  const all = layoutPage(rows);
  expect(all.drawings[0].segments.map((s) => [s.parentIndex, s.to])).toEqual([
    [0, 0],
    [1, 1],
    [2, 2],
  ]);
  expect(all.drawings[2].segments.find((s) => s.part === "parent")?.color).toBe(
    all.drawings[4].color,
  );
  for (let split = 1; split < rows.length; split++) {
    const first = layoutPage(rows.slice(0, split));
    const next = layoutPage(rows.slice(split), new Set(), first.checkpoint);
    expect([...first.drawings, ...next.drawings]).toEqual(all.drawings);
  }
});
