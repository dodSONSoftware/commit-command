import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { useState, type ComponentProps } from "react";
import { OverviewActivity as ControlledOverviewActivity } from "./OverviewActivity";
function OverviewActivity(
  props: Omit<
    ComponentProps<typeof ControlledOverviewActivity>,
    "hideZeroDays" | "onHideZeroDays"
  >,
) {
  const [hide, setHide] = useState(false);
  return (
    <ControlledOverviewActivity
      {...props}
      hideZeroDays={hide}
      onHideZeroDays={setHide}
    />
  );
}
import type { Bridge } from "../services/bridge";
import type { ActivityReport } from "../services/response.generated";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
function fixture(report: ActivityReport) {
  const request = vi.fn<Bridge["request"]>(async () => ({
    kind: "activity",
    value: report,
  }));
  const bridge: Bridge = {
    epoch: 1,
    request,
    capabilities: async () => ({ writes_enabled: true }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: vi.fn(async () => {}),
  };
  return { bridge, request };
}
const empty: ActivityReport = {
  items: [],
  issues: [],
  complete: true,
  observed_at_ms: 0,
};
function freezeDate() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
}
it("queries the twelve-month workspace scope and supports keyboard and date-based day navigation", async () => {
  freezeDate();
  const { bridge, request } = fixture(empty);
  const openDay = vi.fn();
  render(
    <OverviewActivity
      bridge={bridge}
      workspace="ws"
      enabled
      revision={0}
      collapsed={false}
      onCollapsed={() => {}}
      onOpenDay={openDay}
      onOpenActivity={() => {}}
    />,
  );
  expect(await screen.findByText("No commits in this period.")).toBeVisible();
  expect(request).toHaveBeenCalledWith(
    {
      kind: "activity",
      workspace: "ws",
      worktree: null,
      author: null,
      reference: null,
      since: Date.UTC(2025, 10, 15) / 1000,
      until: Date.UTC(2026, 10, 16) / 1000 - 1,
    },
    expect.any(Symbol),
  );
  expect(
    screen.getByText(/All authors · All local branches · UTC/),
  ).toBeVisible();
  const today = screen.getByRole("button", { name: "2026-11-15: 0 commits" });
  today.focus();
  fireEvent.keyDown(today, { key: "ArrowLeft" });
  expect(
    screen.getByRole("button", { name: "2026-11-08: 0 commits" }),
  ).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  expect(openDay).toHaveBeenLastCalledWith("2026-11-08");
  fireEvent.change(screen.getByLabelText("Activity date"), {
    target: { value: "2026-11-01" },
  });
  await userEvent.click(screen.getByRole("button", { name: "View day" }));
  expect(openDay).toHaveBeenLastCalledWith("2026-11-01");
  await userEvent.click(screen.getByText("Daily activity counts"));
  expect(
    screen.getByRole("table", { name: "Daily commits · UTC" }),
  ).toBeVisible();
});
it("marks partial history as incomplete and never presents unchecked days as confirmed zero", async () => {
  freezeDate();
  const { bridge } = fixture({
    ...empty,
    complete: false,
    issues: [
      { kind: "unavailable", message: "A repository could not be inspected" },
    ],
  });
  render(
    <OverviewActivity
      bridge={bridge}
      workspace="ws"
      enabled
      revision={0}
      collapsed={false}
      onCollapsed={() => {}}
      onOpenDay={() => {}}
      onOpenActivity={() => {}}
    />,
  );
  expect(
    await screen.findByText(/Partial history · At least 0 observed commits/),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: "2026-11-15: not fully checked" }),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: /: 0 commits$/ })).toBeNull();
});
it("keeps calendar failures separate from repository work and retries the owned read", async () => {
  const { bridge, request } = fixture(empty);
  request.mockRejectedValueOnce(new Error("Read timed out"));
  render(
    <OverviewActivity
      bridge={bridge}
      workspace="ws"
      enabled
      revision={0}
      collapsed={false}
      onCollapsed={() => {}}
      onOpenDay={() => {}}
      onOpenActivity={() => {}}
    />,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Retry activity" }),
  );
  expect(await screen.findByText("No commits in this period.")).toBeVisible();
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
});
it("filters confirmed zero days from the list while keeping the calendar and nonzero day navigation", async () => {
  freezeDate();
  const { bridge } = fixture({
    ...empty,
    items: [
      {
        repository: "r",
        worktree: "wt",
        commit: {
          oid: { format: "sha1", hex: "1".repeat(40) },
          subject: [],
          author: [],
          committer_time: Date.UTC(2026, 10, 14) / 1000,
        },
      },
    ],
  });
  const openDay = vi.fn();
  render(
    <OverviewActivity
      bridge={bridge}
      workspace="ws"
      enabled
      revision={0}
      collapsed={false}
      onCollapsed={() => {}}
      onOpenDay={openDay}
      onOpenActivity={() => {}}
    />,
  );
  await screen.findByText("1 commits in this period.");
  fireEvent.click(screen.getByText("Daily activity counts"));
  const table = screen.getByRole("table");
  expect(within(table).getAllByRole("row").length).toBeGreaterThan(300);
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Hide days with no commits" }),
  );
  expect(within(table).getAllByRole("row")).toHaveLength(2);
  fireEvent.click(within(table).getByRole("button", { name: "2026-11-14" }));
  expect(openDay).toHaveBeenCalledWith("2026-11-14");
  expect(
    screen.getByRole("button", { name: "2026-11-15: 0 commits" }),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Hide days with no commits" }),
  );
  expect(within(table).getAllByRole("row").length).toBeGreaterThan(300);
});
it.each([true, false])(
  "handles an empty daily list with complete=%s without hiding unknown counts",
  async (complete) => {
    freezeDate();
    const { bridge } = fixture({ ...empty, complete });
    render(
      <OverviewActivity
        bridge={bridge}
        workspace="ws"
        enabled
        revision={0}
        collapsed={false}
        onCollapsed={() => {}}
        onOpenDay={() => {}}
        onOpenActivity={() => {}}
      />,
    );
    await screen.findByText(
      complete
        ? "No commits in this period."
        : /Partial history · At least 0 observed commits/,
    );
    fireEvent.click(screen.getByText("Daily activity counts"));
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Hide days with no commits" }),
    );
    if (complete)
      expect(
        screen.getByText("No days with commits in this period."),
      ).toBeVisible();
    else {
      expect(screen.getByText(/Unchecked days remain visible/)).toBeVisible();
      expect(
        within(screen.getByRole("table")).getAllByRole("row").length,
      ).toBeGreaterThan(300);
    }
  },
);
it.each([false, true])(
  "limits loading feedback to the activity card and removes the overlay on completion (failure=%s)",
  async (failure) => {
    const { bridge, request } = fixture(empty);
    let finish!: (data: Awaited<ReturnType<Bridge["request"]>>) => void;
    let fail!: (error: Error) => void;
    request.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
    );
    render(
      <OverviewActivity
        bridge={bridge}
        workspace="ws"
        enabled
        revision={0}
        collapsed={false}
        onCollapsed={() => {}}
        onOpenDay={() => {}}
        onOpenActivity={() => {}}
      />,
    );
    const card = screen.getByRole("region", { name: "Workspace commit activity" });
    expect(within(card).getByRole("status")).toHaveTextContent("Refreshing workspace activity…");
    expect(screen.queryByRole("dialog")).toBeNull();
    const toggle = within(card).getByRole("button", { name: "Workspace commit activity" });
    toggle.focus();
    expect(toggle).toHaveFocus();
    await waitFor(() => expect(finish).toBeDefined());
    if (failure) fail(new Error("Unavailable"));
    else finish({ kind: "activity", value: empty });
    await waitFor(() =>
      expect(
        screen.queryByText("Refreshing workspace activity…"),
      ).toBeNull(),
    );
    if (failure)
      expect(
        screen.getByRole("button", { name: "Retry activity" }),
      ).toBeVisible();
  },
);

it("keeps the populated calendar covered from workspace refresh through the replacement activity report", async () => {
  const { bridge, request } = fixture(empty);
  const card = (workspaceRefreshing: boolean, revision: number) => (
    <OverviewActivity
      bridge={bridge}
      enabled={!workspaceRefreshing}
      workspace="ws"
      revision={revision}
      collapsed={false}
      onCollapsed={() => {}}
      onOpenDay={() => {}}
      onOpenActivity={() => {}}
    />
  );
  const view = render(card(false, 0));
  const previous = await screen.findByText("No commits in this period.");
  let finish!: (data: Awaited<ReturnType<Bridge["request"]>>) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  view.rerender(card(true, 0));
  const overlay = screen.getByText("Refreshing workspace activity…");
  expect(previous.closest("[inert]")).toBeTruthy();
  view.rerender(card(true, 1));
  expect(request).toHaveBeenCalledTimes(1);
  view.rerender(card(false, 1));
  expect(overlay).toBeVisible();
  await waitFor(() => expect(finish).toBeDefined());
  expect(overlay).toBeVisible();
  finish({ kind: "activity", value: { ...empty, complete: false } });
  await screen.findByText(/Partial history · At least 0 observed commits/);
  expect(overlay).not.toBeInTheDocument();
});
