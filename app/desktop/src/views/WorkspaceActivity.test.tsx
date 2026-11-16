import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
  act as reactAct,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  WorkspaceActivity,
  activityDateRange,
  utcCalendar,
  activityPeriodRange,
} from "./WorkspaceActivity";
import type { Bridge, Payload } from "../services/bridge";
import type {
  ActivityReport,
  ActivityViewState,
} from "../services/response.generated";
import { initialActivityState } from "../stores/model";
import { fixtureEntry } from "../testdata";
afterEach(cleanup);
it("uses inclusive UTC boundaries across leap days and refuses invalid or excessive dates", () => {
  expect(activityDateRange("2024-02-28", "2024-03-01")).toEqual({
    since: Date.UTC(2024, 1, 28) / 1000,
    until: Date.UTC(2024, 2, 2) / 1000 - 1,
    days: ["2024-02-28", "2024-02-29", "2024-03-01"],
  });
  expect(activityDateRange("1970-01-01", "1970-01-01")).toEqual({
    since: 0,
    until: 86399,
    days: ["1970-01-01"],
  });
  expect(activityDateRange("2024-01-01", "2025-02-03").days).toHaveLength(400);
  for (const [start, end] of [
    ["", "2024-01-01"],
    ["2024-01-01", ""],
    ["2024-02-30", "2024-03-01"],
    ["1969-12-31", "1970-01-01"],
    ["2024-02-01", "2024-01-01"],
    ["2024-01-01", "2025-02-04"],
  ]) {
    expect(() => activityDateRange(start, end)).toThrow();
  }
});

it("builds a twelve-calendar-month UTC heatmap across leap days and year boundaries", () => {
  const days = utcCalendar(new Date("2024-02-29T23:00:00Z"));
  expect(days[0]).toBe("2023-02-28");
  expect(days.at(-1)).toBe("2024-02-29");
  expect(new Set(days).size).toBe(days.length);
  for (let i = 1; i < days.length; i++)
    expect(Date.parse(days[i]) - Date.parse(days[i - 1])).toBe(86400000);
});
const run = (action: () => Promise<void>) => action();
const day = "2024-02-29";
const encode = (text: string) => Array.from(new TextEncoder().encode(text));
const item: ActivityReport["items"][number] = {
  repository: "r",
  worktree: "parent",
  commit: {
    oid: { format: "sha1", hex: "1".repeat(40) },
    subject: encode("Leap-day commit"),
    author: encode("Fixture <fixture@example.invalid> 1 +0000"),
    committer_time: Date.UTC(2024, 1, 29, 23, 59, 59) / 1000,
  },
};
const report: ActivityReport = {
  items: [item],
  issues: [],
  complete: true,
  observed_at_ms: 1,
};
const saved: ActivityViewState = {
  ...initialActivityState,
  period: "custom",
  since: Date.UTC(2024, 1, 29) / 1000,
  until: Date.UTC(2024, 2, 2) / 1000 - 1,
};
function setup(result = report, state = saved) {
  const request = vi.fn<Bridge["request"]>(async (r) => {
    if (r.kind === "activity") return { kind: "activity", value: result };
    if (r.kind === "graph")
      return {
        kind: "graph",
        value: {
          rows: [],
          next: null,
          shallow_boundaries: [],
          generation: "g",
          references: [
            {
              name: "refs/heads/main",
              oid: item.commit.oid,
              object_type: "commit",
            },
            {
              name: "refs/tags/v1",
              oid: item.commit.oid,
              object_type: "tag",
              peeled: item.commit.oid,
            },
          ],
        },
      };
    throw new Error("Unexpected request");
  });
  const onStateChange = vi.fn();
  const openCommit = vi.fn();
  const onHideZeroDays = vi.fn();
  const bridge: Bridge = {
    epoch: 1,
    request,
    capabilities: async () => ({ writes_enabled: false }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: vi.fn(async () => {}),
  };
  const props = {
    bridge,
    workspace: "ws",
    workspaceName: "Test workspace",
    entries: [fixtureEntry("parent", "parent")],
    act: run,
    openCommit,
    state,
    onStateChange,
    onHideZeroDays,
  };
  return { props, request, onStateChange, openCommit, onHideZeroDays };
}
it("uses identical period boundaries for every view, groups readable commit rows and preserves History navigation", async () => {
  const f = setup();
  render(<WorkspaceActivity {...f.props} />);
  const commit = await screen.findByRole("button", { name: /Leap-day commit/ });
  expect(commit).toHaveTextContent("Fixture <fixture@example.invalid>");
  expect(commit).toHaveTextContent("UTC");
  expect(commit).toHaveTextContent("11111111");
  expect(commit).toHaveTextContent("Open in History");
  expect(
    screen.getByRole("heading", { name: "February 29, 2024" }),
  ).toBeTruthy();
  fireEvent.click(commit);
  expect(f.openCommit).toHaveBeenCalledWith("parent", "1".repeat(40));
  fireEvent.click(screen.getByRole("button", { name: "By repository" }));
  expect(screen.getByRole("button", { name: /Leap-day commit/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
  expect(
    screen.getByRole("button", { name: "2024-02-29: 1 commits" }),
  ).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "2024-03-01: 0 commits" }),
  ).toBeTruthy();
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(f.onStateChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      mode: "heatmap",
      since: saved.since,
      until: saved.until,
    }),
  );
});
it("calculates inclusive UTC preset periods without changing them for different views", () => {
  const now = new Date("2024-02-29T23:59:59Z");
  const today = activityPeriodRange("today", "", "", now);
  expect(today.days).toEqual(["2024-02-29"]);
  expect(today.since).toBe(Date.UTC(2024, 1, 29) / 1000);
  expect(today.until).toBe(Date.UTC(2024, 2, 1) / 1000 - 1);
  expect(activityPeriodRange("week", "", "", now).days).toHaveLength(7);
  expect(activityPeriodRange("month", "", "", now).days).toHaveLength(30);
  expect(activityPeriodRange("year", "", "", now).days[0]).toBe("2023-02-28");
});
it("validates custom dates near the inputs, marks pending edits and resets filters explicitly", async () => {
  const f = setup();
  render(<WorkspaceActivity {...f.props} />);
  await screen.findByRole("button", { name: /Leap-day commit/ });
  expect(screen.getByRole("button", { name: "Apply filters" })).not.toHaveClass(
    "filters-pending",
  );
  fireEvent.change(screen.getByLabelText("Activity start date"), {
    target: { value: "2024-03-02" },
  });
  expect(
    screen.getByText("Filter changes have not been applied."),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Apply filters" })).toHaveClass(
    "filters-pending",
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "start date must precede",
  );
  expect(screen.getByLabelText("Activity start date")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(f.request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  await waitFor(() =>
    expect(f.onStateChange).toHaveBeenCalledWith(
      expect.objectContaining({
        period: "week",
        since: null,
        until: null,
        reference: "",
        selected_day: null,
      }),
    ),
  );
  expect(screen.queryByLabelText("Activity start date")).toBeNull();
  expect(screen.getByLabelText("Activity period")).toHaveValue("week");
  expect(screen.getByRole("button", { name: "Apply filters" })).not.toHaveClass(
    "filters-pending",
  );
});
it("discovers branch and tag choices for a selected repository and applies them with the author", async () => {
  const f = setup();
  render(<WorkspaceActivity {...f.props} />);
  await screen.findByRole("button", { name: /Leap-day commit/ });
  fireEvent.change(screen.getByLabelText("Activity repository"), {
    target: { value: "parent" },
  });
  fireEvent.click(screen.getByText("More filters"));
  await screen.findByRole("option", { name: "Branch · main" });
  expect(screen.getByRole("option", { name: "Tag · v1" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Activity reference"), {
    target: { value: "refs/heads/main" },
  });
  fireEvent.change(screen.getByLabelText("Activity author"), {
    target: { value: "Fixture" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() =>
    expect(f.request).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "activity",
        worktree: "parent",
        author: "Fixture",
        reference: "refs/heads/main",
        since: saved.since,
        until: saved.until,
      }),
      expect.any(Symbol),
    ),
  );
});
it("validates workspace-wide exact refs and preserves applied filters when changing presentation", async () => {
  const f = setup(report, {
    ...saved,
    author: "Saved author",
    reference: "refs/heads/main",
  });
  render(<WorkspaceActivity {...f.props} />);
  await screen.findByRole("button", { name: /Leap-day commit/ });
  fireEvent.change(screen.getByLabelText("Activity reference"), {
    target: { value: "main" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  expect(screen.getByRole("alert")).toHaveTextContent("full reference");
  expect(f.request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
  expect(f.onStateChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      reference: "refs/heads/main",
      author: "Saved author",
      mode: "heatmap",
    }),
  );
});
it("keeps unknown days honest, supports keyboard day navigation and reveals commits without dropping filters", async () => {
  const f = setup(
    { ...report, complete: false },
    { ...saved, mode: "heatmap", author: "Fixture" },
  );
  render(<WorkspaceActivity {...f.props} hideZeroDays />);
  const button = await screen.findByRole("button", {
    name: `${day}: at least 1 observed commits`,
  });
  expect(
    screen.getByRole("button", { name: "2024-03-01: not fully checked" }),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: /: 0 commits$/ })).toBeNull();
  button.focus();
  fireEvent.keyDown(button, { key: "ArrowDown" });
  expect(
    screen.getByRole("button", { name: "2024-03-01: not fully checked" }),
  ).toHaveFocus();
  fireEvent.click(button);
  expect(screen.getByRole("button", { name: /Leap-day commit/ })).toBeTruthy();
  expect(f.onStateChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      selected_day: day,
      author: "Fixture",
      since: saved.since,
      until: saved.until,
    }),
  );
  expect(f.request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Daily activity counts"));
  expect(screen.getByText(/Unchecked days remain visible/)).toBeTruthy();
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Hide days with no commits" }),
  );
  expect(f.onHideZeroDays).toHaveBeenCalledWith(false);
});
it.each(["timeline", "lanes"] as const)(
  "explains empty %s results and incomplete coverage separately",
  async (mode) => {
    const f = setup({ ...report, items: [] }, { ...saved, mode });
    render(<WorkspaceActivity {...f.props} />);
    expect(
      await screen.findByRole("heading", {
        name: "No commits match these filters",
      }),
    ).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: "Reset filters" }),
    ).toHaveLength(2);
  },
);
it("does not show zero totals during loading and retries failed activity locally", async () => {
  const f = setup();
  f.request.mockRejectedValueOnce(new Error("Read timed out"));
  render(<WorkspaceActivity {...f.props} />);
  expect(
    within(
      screen.getByRole("dialog", { name: "Refreshing workspace activity" }),
    ).getByRole("status"),
  ).toHaveTextContent("Refreshing…");
  expect(screen.queryByText(/0 commits/)).toBeNull();
  fireEvent.click(
    await screen.findByRole("button", { name: "Retry activity" }),
  );
  await screen.findByRole("button", { name: /Leap-day commit/ });
  expect(screen.queryByRole("alert")).toBeNull();
});
it("retains an unavailable repository identity and restores a selected calendar day", async () => {
  const f = setup(report, {
    ...saved,
    mode: "heatmap",
    worktree: "missing",
    selected_day: day,
  });
  render(<WorkspaceActivity {...f.props} entries={[]} />);
  await screen.findByRole("button", { name: /Leap-day commit/ });
  expect(
    screen.getByRole("option", { name: /Unavailable repository/ }),
  ).toHaveValue("missing");
  expect(f.request).toHaveBeenCalledWith(
    expect.objectContaining({ kind: "activity", worktree: "missing" }),
    expect.any(Symbol),
  );
  expect(
    screen.getByRole("heading", { name: "Commits on February 29, 2024" }),
  ).toBeTruthy();
});
it("discards late results after a newer filter query", async () => {
  const f = setup();
  const original = f.request.getMockImplementation()!;
  let finish!: (result: Awaited<ReturnType<Bridge["request"]>>) => void;
  f.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(<WorkspaceActivity {...f.props} />);
  await waitFor(() => expect(finish).toBeDefined());
  view.unmount();
  f.request.mockImplementation(original);
  render(
    <WorkspaceActivity
      {...f.props}
      state={{ ...saved, author: "New filter" }}
    />,
  );
  await screen.findByRole("button", { name: /Leap-day commit/ });
  await reactAct(async () =>
    finish({ kind: "activity", value: { ...report, items: [] } }),
  );
  expect(screen.getByRole("button", { name: /Leap-day commit/ })).toBeTruthy();
  expect(
    screen.queryByRole("heading", { name: "No commits match these filters" }),
  ).toBeNull();
});
it("recovers a failed reference lookup without losing the selected repository", async () => {
  const f = setup();
  const original = f.request.getMockImplementation()!;
  let fail = true;
  f.request.mockImplementation(async (r) => {
    if (r.kind === "graph" && fail) {
      fail = false;
      throw new Error("Reference read failed");
    }
    return original(r);
  });
  render(<WorkspaceActivity {...f.props} />);
  await screen.findByRole("button", { name: /Leap-day commit/ });
  fireEvent.change(screen.getByLabelText("Activity repository"), {
    target: { value: "parent" },
  });
  fireEvent.click(screen.getByText("More filters"));
  fireEvent.click(
    await screen.findByRole("button", { name: "Retry branches and tags" }),
  );
  await screen.findByRole("option", { name: "Branch · main" });
  expect(screen.getByLabelText("Activity repository")).toHaveValue("parent");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("offers Today and applies one inclusive UTC day", async () => {
  const f = setup();
  render(<WorkspaceActivity {...f.props} />);
  await screen.findByRole("button", { name: /Leap-day commit/ });
  fireEvent.change(screen.getByLabelText("Activity period"), {
    target: { value: "today" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() =>
    expect(f.onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ period: "today", since: null, until: null }),
    ),
  );
  const request = f.request.mock.calls
    .map(([request]) => request)
    .filter((request) => request.kind === "activity")
    .at(-1)!;
  if (request.kind !== "activity") throw new Error("Expected activity query");
  const day = new Date().toISOString().slice(0, 10);
  expect(request.since).toBe(Date.parse(`${day}T00:00:00Z`) / 1000);
  expect(request.until! - request.since!).toBe(86399);
});

it.each([false, true])(
  "shows the refresh overlay until activity settles (failure: %s)",
  async (failure) => {
    const f = setup();
    render(<WorkspaceActivity {...f.props} />);
    await screen.findByRole("button", { name: /Leap-day commit/ });
    let finish!: (value: Payload) => void;
    let reject!: (error: Error) => void;
    f.request.mockImplementationOnce(
      () =>
        new Promise((resolve, fail) => {
          finish = resolve;
          reject = fail;
        }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Refresh activity" }));
    const overlay = screen.getByRole("dialog", {
      name: "Refreshing workspace activity",
    });
    expect(within(overlay).getByRole("status")).toHaveTextContent(
      "Refreshing…",
    );
    expect(overlay).toHaveClass("refreshing-overlay");
    await reactAct(async () => {
      if (failure) reject(new Error("Fixture refresh failed"));
      else finish({ kind: "activity", value: report });
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Refreshing workspace activity" }),
      ).toBeNull(),
    );
    expect(
      screen.getByRole("button", { name: "Refresh activity" }),
    ).toBeEnabled();
    if (failure)
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Fixture refresh failed",
      );
  },
);
