import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
  fireEvent,
  act,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App";
import type { Bridge, Payload } from "../services/bridge";
import type { Request } from "../services/request.generated";
import type { DesktopState } from "../services/response.generated";
import {
  initialState,
  initialBulkComposer,
  initialActivityState,
} from "../stores/model";
import { fixtureEntry, fixtureWorkspace } from "../testdata";
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it("announces sortable headers, persists the chosen direction and preserves selection", async () => {
  const f = fake();
  const user = userEvent.setup();
  render(<App bridge={f.bridge} />);
  const selection = await screen.findByRole("checkbox", {
    name: "Select parent",
  });
  await user.click(selection);
  await user.click(screen.getByText("View options"));
  await user.click(
    screen.getByRole("checkbox", { name: "Show detailed columns" }),
  );
  const header = screen.getByRole("columnheader", { name: "Staged" });
  await user.click(screen.getByRole("button", { name: "Staged" }));
  expect(header).toHaveAttribute("aria-sort", "ascending");
  await user.click(screen.getByRole("button", { name: "Staged ↑" }));
  expect(header).toHaveAttribute("aria-sort", "descending");
  expect(selection).toBeChecked();
  await waitFor(() => expect(f.saved.at(-1)?.sort).toBe("staged_desc"));
  expect(f.saved.at(-1)?.selected).toEqual(["parent"]);
});
it("persists tree collapse and attention filters while keeping hidden children selected", async () => {
  const f = fake();
  const user = userEvent.setup();
  render(<App bridge={f.bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await user.click(screen.getByRole("button", { name: "Tree" }));
  await user.click(screen.getByRole("checkbox", { name: "Select child" }));
  await user.click(screen.getByText("parent", { selector: "summary" }));
  await waitFor(() => expect(f.saved.at(-1)?.collapsed).toEqual(["/parent"]));
  expect(f.saved.at(-1)?.selected).toEqual(["child"]);
  expect(
    screen.getByRole("checkbox", { name: "Select child", hidden: true }),
  ).not.toBeVisible();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Repository attention filter" }),
    "conflicted",
  );
  await waitFor(() => expect(f.saved.at(-1)?.attention).toBe("conflicted"));
  expect(f.saved.at(-1)?.selected).toEqual(["child"]);
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Repository attention filter" }),
    "all",
  );
  expect(
    screen.getByRole("checkbox", { name: "Select child", hidden: true }),
  ).not.toBeVisible();
  await user.click(screen.getByText("parent", { selector: "summary" }));
  expect(screen.getByRole("checkbox", { name: "Select child" })).toBeChecked();
});
it("persists compact density and sidebar visibility without losing the saved width", async () => {
  const f = fake();
  const user = userEvent.setup();
  render(<App bridge={f.bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  fireEvent.keyDown(screen.getByRole("separator", { name: "Sidebar width" }), {
    key: "ArrowRight",
  });
  const sidebar = document.getElementById("workspace-sidebar");
  expect(sidebar).toHaveStyle({ width: "260px" });
  await user.click(screen.getByRole("button", { name: "Hide sidebar" }));
  expect(sidebar).not.toBeVisible();
  expect(screen.getByRole("button", { name: "Show sidebar" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  expect(
    screen.queryByRole("separator", { name: "Sidebar width" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByText("View options"));
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Overview density" }),
    "compact",
  );
  await waitFor(() => expect(f.saved.at(-1)?.density).toBe("compact"));
  expect(f.saved.at(-1)?.sidebar_collapsed).toBe(true);
  expect(f.saved.at(-1)?.sidebar_width).toBe(260);
  await user.click(screen.getByRole("button", { name: "Show sidebar" }));
  expect(sidebar).toBeVisible();
  expect(sidebar).toHaveStyle({ width: "260px" });
  expect(
    screen.getByRole("separator", { name: "Sidebar width" }),
  ).toHaveAttribute("aria-valuenow", "260");
});
async function applyCommitReview() {
  const dialog = await screen.findByRole("dialog", { name: "Review commit" });
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Commit changes" }),
  );
}
function fake(writes = false) {
  const requests: Request[] = [];
  const saved: DesktopState[] = [];
  const bridge: Bridge = {
    epoch: 1,
    capabilities: async () => ({ writes_enabled: writes }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: async () => {},
    request: async (request): Promise<Payload> => {
      requests.push(request);
      switch (request.kind) {
        case "propose":
          if (request.request.kind === "commit")
            return {
              kind: "review",
              value: {
                id: "commit-review",
                epoch: 1,
                operation: "commit",
                expires_at_ms: Date.now() + 60_000,
                title: "Review commit",
                summary: "Review selected changes",
                content: "diff --git a/file.txt b/file.txt\n+reviewed content",
                commit: {
                  worktree: { encoding: "utf8", value: "/tmp/project/parent" },
                  branch: "refs/heads/main",
                  message: request.request.message,
                  selected: request.request.selected,
                  hooks: request.request.hooks,
                },
              },
            };
          return { kind: "done" };
        case "app_preferences":
          return {
            kind: "app_preferences",
            value: { textarea_heights: {}, generation_timeout_seconds: 60 },
          };
        case "save_app_preference":
          return {
            kind: "app_preferences",
            value: { textarea_heights: {}, generation_timeout_seconds: 60 },
          };
        case "workspaces":
          return {
            kind: "workspaces",
            value: {
              workspaces: [fixtureWorkspace],
              active: "ws",
              recovery: [],
              fetch_import_recovery: [],
              upstream_recovery: [],
            },
          };
        case "load_bulk_composer":
          return {
            kind: "bulk_composer",
            value: { ...initialBulkComposer, configurations: {} },
          };
        case "save_bulk_composer":
          return { kind: "done" };
        case "load_state":
          return { kind: "state", value: { ...initialState, drafts: {} } };
        case "inventory":
        case "scan":
          return {
            kind: "inventory",
            value: {
              entries: [
                fixtureEntry("parent", "parent"),
                fixtureEntry("child", "parent/child"),
              ],
              monitor: { running: true, epoch: 1, watched: 1, degraded: null },
            },
          };
        case "activity":
          return {
            kind: "activity",
            value: {
              items: [],
              complete: true,
              issues: [],
              observed_at_ms: Date.now(),
            },
          };
        case "save_state":
          saved.push(request.state);
          return { kind: "done" };
        case "batches":
          return { kind: "batches", value: { items: [], next: null } };
        case "graph":
          return {
            kind: "graph",
            value: {
              rows: [],
              references: [],
              next: null,
              shallow_boundaries: [],
              generation: "g",
            },
          };
        case "history":
          return {
            kind: "history",
            value: {
              commits: [],
              references: [],
              next: null,
              shallow: false,
              shallow_boundaries: [],
              generation: "g",
              observed_at_ms: 1,
            },
          };
        case "fetch_captures":
          return { kind: "fetch_captures", value: { items: [], next: null } };
        case "remote_observations":
          return {
            kind: "remote_observations",
            value: { items: [], next: null },
          };
        case "operation_audit":
          return { kind: "operation_audit", value: { items: [], next: null } };
        case "audit":
          return { kind: "audit", value: { items: [], next: null } };
        case "operations":
          return { kind: "operations", value: { items: [], next: null } };
        default:
          return { kind: "done" };
      }
    },
  };
  return { bridge, requests, saved };
}
it("shares Table/Tree selection without implicit descendants", async () => {
  const { bridge } = fake();
  render(<App bridge={bridge} />);
  const parent = await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(parent);
  expect(
    screen.getByRole("checkbox", { name: "Select parent/child" }),
  ).not.toBeChecked();
  await userEvent.click(screen.getByRole("button", { name: "Tree" }));
  expect(
    screen.getByRole("button", { name: "Tree", pressed: true }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Table", pressed: false }),
  ).toBeInTheDocument();
  expect(screen.getByRole("checkbox", { name: "Select parent" })).toBeChecked();
  expect(
    screen.getByRole("checkbox", { name: "Select child" }),
  ).not.toBeChecked();
  await userEvent.click(screen.getByRole("button", { name: "Table" }));
  expect(screen.getByRole("checkbox", { name: "Select parent" })).toBeChecked();
});
it("preserves a composer draft through overview navigation and saves it", async () => {
  const { bridge, saved } = fake();
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(
    screen.getAllByRole("button", { name: "parent" }).at(-1)!,
  );
  const composer = screen.getByRole("textbox", { name: "Commit message" });
  fireEvent.change(composer, { target: { value: "Draft remains mine" } });
  await userEvent.click(screen.getByRole("button", { name: "▦ Overview" }));
  await userEvent.click(
    screen.getAllByRole("button", { name: "parent" }).at(-1)!,
  );
  expect(screen.getByRole("textbox", { name: "Commit message" })).toHaveValue(
    "Draft remains mine",
  );
  await waitFor(() =>
    expect(saved.some((s) => s.drafts.parent === "Draft remains mine")).toBe(
      true,
    ),
  );
});
it("disables Git actions when the host explicitly reports them unavailable", async () => {
  const { bridge, requests } = fake();
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(
    screen.getAllByRole("button", { name: "parent" }).at(-1)!,
  );
  expect(screen.queryByRole("button", { name: "Review trust" })).toBeNull();
  expect(
    screen.getByRole("button", { name: /^Stage selected/ }),
  ).toBeDisabled();
  expect(screen.queryByText("Inspect trust & eligibility")).toBeNull();
  expect(
    requests.some((r) => r.kind === "propose" || r.kind === "review_trust"),
  ).toBe(false);
});
it("does not turn repository labels into executable markup", async () => {
  const { bridge } = fake();
  const request = bridge.request;
  bridge.request = async (r) => {
    const data = await request(r);
    if (data.kind === "inventory") {
      data.value.entries[0].display_path = {
        encoding: "utf8",
        value: "/tmp/project/<img src=x onerror=evil()>",
      };
    }
    return data;
  };
  const { container } = render(<App bridge={bridge} />);
  await screen.findByText("<img src=x onerror=evil()>");
  // Repository labels stay text; only the four bundled banner images may render.
  const images = Array.from(container.querySelectorAll("img"));
  expect(images).toHaveLength(4);
  for (const image of images)
    expect(image.getAttribute("src")).toMatch(
      /^\/src\/assets\/brand\/banner-(dark|light)\.svg$/,
    );
  expect(container.querySelector("[onerror]")).toBeNull();
});
it("renders and filters a 100-repository inventory without changing explicit selection", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  bridge.request = async (request) => {
    const result = await original(request);
    if (result.kind === "inventory")
      result.value.entries = Array.from({ length: 100 }, (_, i) =>
        fixtureEntry(`repo-${i}`, `repo-${i}`),
      );
    return result;
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select repo-99" });
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Select repo-99" }),
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Filter repositories" }),
    { target: { value: "repo-99" } },
  );
  expect(
    screen.getByRole("checkbox", { name: "Select repo-99" }),
  ).toBeChecked();
  expect(screen.queryByRole("checkbox", { name: "Select repo-0" })).toBeNull();
});
it("clears the removed active workspace and operation view, then loads another workspace's drafts", async () => {
  const { bridge, requests } = fake();
  const original = bridge.request;
  let removed = false;
  let active: string | null = "ws";
  bridge.request = async (request) => {
    const data = await original(request);
    if (request.kind === "remove") {
      removed = true;
      active = null;
    }
    if (request.kind === "activate") active = request.workspace;
    if (data.kind === "workspaces") {
      data.value.workspaces = [
        ...(removed ? [] : [fixtureWorkspace]),
        { ...fixtureWorkspace, id: "other", name: "Other workspace" },
      ];
      data.value.active = active;
    }
    if (data.kind === "state" && active === "other")
      data.value.drafts = { parent: "Other workspace draft" };
    return data;
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(
    screen.getAllByRole("button", { name: "parent" }).at(-1)!,
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
    target: { value: "Removed workspace draft" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "◷ Operation results" }),
  );
  await screen.findByText("No recorded operations match these filters.");
  await userEvent.click(screen.getByText("Workspace settings"));
  await userEvent.click(
    screen.getByRole("button", { name: "Remove saved definition" }),
  );
  await waitFor(() => {
    expect(
      screen.getByRole("heading", { name: "No workspace open" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: "Select parent" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Close parent tab" }),
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Operation results" }),
    ).toBeNull();
  });
  // Changing the theme must not save the old workspace after removal.
  const afterRemoval = requests.length;
  await userEvent.click(
    screen.getByRole("button", { name: /Switch to (light|dark) mode/ }),
  );
  expect(
    screen.getByRole("heading", { name: "Saved workspaces" }),
  ).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: /Other workspace/ }),
  );
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(
    screen.getAllByRole("button", { name: "parent" }).at(-1)!,
  );
  expect(screen.getByRole("textbox", { name: "Commit message" })).toHaveValue(
    "Other workspace draft",
  );
  expect(
    requests
      .slice(afterRemoval)
      .some((r) => "workspace" in r && r.workspace === "ws"),
  ).toBe(false);
});

it("keeps Changes patches and previews out of History and restores the selected historical comparison", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  const encode = (text: string) => Array.from(new TextEncoder().encode(text));
  const oid = { format: "sha1" as const, hex: "1".repeat(40) };
  const commit = {
    oid,
    tree: oid,
    parents: [],
    author: encode("Fixture author"),
    committer: encode("Fixture author"),
    author_time: 1,
    committer_time: 1,
    message: encode("Historical commit"),
  };
  let finishChanges: ((data: Payload) => void) | undefined;
  const pendingChanges = new Promise<Payload>((resolve) => {
    finishChanges = resolve;
  });
  let delayChanges = false;
  bridge.request = async (request) => {
    const data = await original(request);
    if (data.kind === "graph")
      data.value.rows = [
        { commit, lane: 0, tip: true, before: [oid], after: [] },
      ];
    if (request.kind === "commit") return { kind: "commit", value: commit };
    if (request.kind === "preview")
      return {
        kind: "preview",
        value: {
          binary: false,
          bytes: encode("Working preview"),
          complete: true,
          fingerprint: "f",
          kind: "file",
          path: request.path,
        },
      };
    if (request.kind === "diff") {
      if (delayChanges && request.mode.kind !== "historical")
        return pendingChanges;
      return {
        kind: "diff",
        value: {
          complete: true,
          files: [],
          generation: "g",
          mode: request.mode,
          observed_at_ms: 1,
          patch: encode(
            request.mode.kind === "historical"
              ? "Historical patch"
              : "Changes patch",
          ),
        },
      };
    }
    return data;
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(
    screen.getAllByRole("button", { name: "parent" }).at(-1)!,
  );
  await userEvent.click(screen.getAllByRole("button", { name: "file.txt" })[0]);
  await screen.findByText("Changes patch");
  await userEvent.click(
    screen.getByRole("button", { name: "View file contents" }),
  );
  await screen.findByText("Working preview");
  await userEvent.click(screen.getByRole("tab", { name: "History" }));
  expect(screen.queryByText("Changes patch")).toBeNull();
  expect(screen.queryByText("Working preview")).toBeNull();
  expect(
    screen.getByText(
      "Select a commit for its exact message, parents and changes.",
    ),
  ).toBeInTheDocument();
  await userEvent.click(
    await screen.findByRole("button", { name: /Historical commit/ }),
  );
  await screen.findByText("Historical patch");
  await userEvent.click(screen.getByRole("tab", { name: "Changes 1" }));
  await screen.findByText("Changes patch");
  expect(screen.queryByText("Historical patch")).toBeNull();
  // A late file diff must not overwrite the restored History comparison.
  delayChanges = true;
  await userEvent.click(screen.getAllByRole("button", { name: "file.txt" })[1]);
  await userEvent.click(screen.getByRole("tab", { name: "History" }));
  await screen.findByText("Historical patch");
  finishChanges!({
    kind: "diff",
    value: {
      complete: true,
      files: [],
      generation: "g",
      mode: { kind: "unstaged" },
      observed_at_ms: 1,
      patch: encode("Late Changes patch"),
    },
  });
  await waitFor(() =>
    expect(screen.getByText("Historical patch")).toBeInTheDocument(),
  );
  expect(screen.queryByText("Late Changes patch")).toBeNull();
});

it("removes selections whose source is no longer changed", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const { bridge } = fake(true);
  const original = bridge.request;
  let clean = false;
  bridge.request = async (request) => {
    const result = await original(request);
    if (clean && result.kind === "inventory") {
      const status = result.value.entries[0].status!;
      status.changes = [];
      status.counts = { staged: 0, unstaged: 0, untracked: 0, conflicted: 0 };
    }
    return result;
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(
    screen.getAllByRole("button", { name: "parent" }).at(-1)!,
  );
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Include file.txt from staged changes",
    }),
  );
  expect(
    screen.getByRole("button", { name: /^Unstage selected/ }),
  ).toBeEnabled();
  expect(
    screen.getByRole("button", { name: "Review commit… · 1 file" }),
  ).toBeInTheDocument();
  clean = true;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  {
    expect(
      screen.getByRole("button", { name: "Review commit… · 0 files" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Unstage selected/ }),
    ).toBeNull();
    expect(screen.getByText("Working tree clean")).toBeVisible();
  }
  clean = false;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  {
    expect(
      screen.getByRole("checkbox", {
        name: "Include file.txt from staged changes",
      }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("button", { name: /^Unstage selected/ }),
    ).toBeDisabled();
  }
});

it("keeps audit pagination bound to applied filters until edited filters are submitted", async () => {
  const { bridge, requests } = fake();
  const original = bridge.request;
  bridge.request = async (request) => {
    if (request.kind !== "operation_audit") return original(request);
    requests.push(request);
    return {
      kind: "operation_audit",
      value: {
        items:
          request.query.offset === 0 && !request.query.operation_kind
            ? [
                {
                  id: "record",
                  created_at_ms: 1,
                  operation_kind: "stage",
                  result: "complete",
                  record: {
                    kind: "local",
                    value: {
                      outcome: {
                        operation_id: "record",
                        phase: "complete",
                        published: false,
                        index_reconciled: true,
                        new_head: null,
                        post_processing: [],
                        reason: null,
                      },
                      worktree: "parent",
                      kind: "stage",
                      subject: "",
                      created_at_ms: 1,
                      events: [],
                      events_complete: true,
                    },
                  },
                },
              ]
            : [],
        next:
          request.query.offset === 0 && !request.query.operation_kind
            ? 50
            : null,
      },
    };
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(
    screen.getByRole("button", { name: "◷ Operation results" }),
  );
  await screen.findByRole("button", { name: "Load more results" });
  fireEvent.change(
    screen.getByRole("combobox", { name: "Audit operation type" }),
    { target: { value: "commit" } },
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Load more results" }),
  );
  const queries = requests.filter((r) => r.kind === "operation_audit");
  expect(queries.at(-1)).toMatchObject({
    query: { offset: 50, operation_kind: null },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Apply audit filters" }),
  );
  expect(
    requests.filter((r) => r.kind === "operation_audit").at(-1),
  ).toMatchObject({
    query: { offset: 0, operation_kind: "commit" },
  });
  await screen.findByText("No recorded operations match these filters.");
});

it("keeps shared bulk messages and content policy across selection navigation and restart", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  let composer = structuredClone(initialBulkComposer);
  let navigation = structuredClone(initialState);
  bridge.request = async (request) => {
    const result = await original(request);
    if (request.kind === "save_bulk_composer")
      composer = structuredClone(request.state);
    if (request.kind === "load_bulk_composer")
      return { kind: "bulk_composer", value: structuredClone(composer) };
    if (request.kind === "save_state")
      navigation = structuredClone(request.state);
    if (request.kind === "load_state")
      return { kind: "state", value: structuredClone(navigation) };
    return result;
  };
  const first = render(<App bridge={bridge} />);
  await userEvent.click(
    await screen.findByRole("checkbox", { name: "Select parent" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Bulk Commit" }));
  fireEvent.change(screen.getByLabelText("Shared commit message"), {
    target: { value: "Keep shared subject\n\nKeep body" },
  });
  fireEvent.change(screen.getByLabelText("Content · parent"), {
    target: { value: "index_only" },
  });
  fireEvent.click(screen.getByLabelText(/Include file.txt/));
  await userEvent.click(screen.getByRole("button", { name: "▦ Overview" }));
  await userEvent.click(screen.getByRole("button", { name: "Bulk Commit" }));
  expect(screen.getByLabelText("Shared commit message")).toHaveValue(
    "Keep shared subject\n\nKeep body",
  );
  expect(screen.getByLabelText("Content · parent")).toHaveValue("index_only");
  expect(screen.getByLabelText(/Include file.txt/)).not.toBeChecked();
  fireEvent.click(screen.getByText("Commit options · parent"));
  fireEvent.click(screen.getByText("Manage exact path exclusions · parent"));
  fireEvent.click(
    screen.getByRole("button", { name: "Clear exclusions · parent" }),
  );
  await waitFor(
    () => {
      expect(composer.message).toBe("Keep shared subject\n\nKeep body");
      expect(composer.configurations.parent.mode).toBe("index_only");
      expect(composer.configurations.parent.excluded).toEqual([]);
    },
    { timeout: 2000 },
  );
  first.unmount();
  render(<App bridge={bridge} />);
  await screen.findByRole("heading", { name: "Workspace Overview" });
  await userEvent.click(screen.getByRole("button", { name: "Bulk Commit" }));
  await screen.findByLabelText("Shared commit message");
  expect(screen.getByLabelText("Shared commit message")).toHaveValue(
    "Keep shared subject\n\nKeep body",
  );
  expect(screen.getByLabelText("Content · parent")).toHaveValue("index_only");
  expect(screen.getByLabelText(/Include file.txt/)).toBeChecked();
});

it("keeps Cancel enabled across overlapping graph and commit reads until both settle", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  const finish: Record<string, (data: Payload) => void> = {};
  bridge.cancel = vi.fn(async () => {});
  bridge.request = async (request) => {
    if (request.kind === "load_state")
      return {
        kind: "state",
        value: {
          ...initialState,
          active_tab: "parent",
          tabs: [
            {
              worktree: "parent",
              view: "history",
              path: null,
              source: "working_tree",
              commit: "1".repeat(40),
              parent: null,
              filter: "",
              scroll: 0,
            },
          ],
        },
      };
    if (request.kind === "graph" || request.kind === "commit")
      return new Promise<Payload>((resolve) => {
        finish[request.kind] = resolve;
      });
    return original(request);
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("heading", { name: "Workspace Overview" });
  await userEvent.click(screen.getAllByRole("button", { name: "parent" })[0]);
  await waitFor(() =>
    expect(Object.keys(finish).sort()).toEqual(["commit", "graph"]),
  );
  const cancel = screen.getByRole("button", {
    name: "Cancel current operation",
  });
  expect(cancel).toBeEnabled();
  await act(async () => {
    finish.graph(
      await original({
        kind: "graph",
        workspace: "ws",
        worktree: "parent",
        scope: { kind: "local_branches" },
        cursor: null,
      }),
    );
  });
  expect(cancel).toBeEnabled();
  vi.mocked(bridge.cancel).mockClear();
  await userEvent.click(cancel);
  expect(bridge.cancel).toHaveBeenCalledOnce();
  expect(cancel).toBeEnabled();
  // Settling the remaining request with an error also releases its pending action.
  await act(async () => {
    finish.commit({ kind: "done" });
  });
  await waitFor(() => expect(cancel).toBeDisabled());
});

it("polls one refresh at a time and pauses repository reads during native writes", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const { bridge, requests } = fake(true);
  const original = bridge.request;
  let running = true;
  let finishInventory: ((data: Payload) => void) | undefined;
  let holdInventory = false;
  bridge.writeStatus = vi.fn(async () => running);
  bridge.request = async (request) => {
    if (request.kind === "inventory" && holdInventory)
      return new Promise<Payload>((resolve) => {
        finishInventory = resolve;
      });
    return original(request);
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  const baseline = requests.length;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(12000);
  });
  expect(requests.slice(baseline)).toEqual([]);
  expect(
    screen.getByRole("button", { name: "Cancel current operation" }),
  ).toBeEnabled();
  running = false;
  holdInventory = true;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(finishInventory).toBeDefined();
  const polls = vi.mocked(bridge.writeStatus).mock.calls.length;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(12000);
  });
  expect(bridge.writeStatus).toHaveBeenCalledTimes(polls);
  holdInventory = false;
  await act(async () => {
    finishInventory!(await original({ kind: "inventory", workspace: "ws" }));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(bridge.writeStatus).toHaveBeenCalledTimes(polls + 1);
  expect(requests.slice(baseline).some((r) => r.kind === "inventory")).toBe(
    true,
  );
  expect(requests.some((r) => r.kind === "trust_status")).toBe(false);
  expect(
    screen.getByRole("button", { name: "Cancel current operation" }),
  ).toBeDisabled();
});

it("refreshes durable bulk results after a fast native completion without replaying work", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const { bridge, requests } = fake(true);
  const original = bridge.request;
  let completed = false;
  bridge.writeRevision = 0;
  bridge.writeStatus = async () => {
    bridge.writeRevision = completed ? 1 : 0;
    return false;
  };
  bridge.request = async (r) => {
    if (r.kind === "batches") {
      requests.push(r);
      return {
        kind: "batches",
        value: {
          items: [
            {
              record: {
                version: 1,
                id: "fast-native-batch",
                workspace: "ws",
                created_at_ms: 0,
                phase: completed ? "complete" : "proposed",
                issue: null,
                items: [
                  {
                    worktree: "parent",
                    path: { encoding: "utf8", value: "/parent" },
                    dependencies: [],
                    operation: "op",
                    issue: null,
                  },
                ],
              },
              outcomes: [
                {
                  operation_id: "op",
                  phase: completed ? "complete" : "proposed",
                  published: completed,
                  index_reconciled: completed,
                  post_processing: [],
                },
              ],
            },
          ],
          next: null,
        },
      };
    }
    return original(r);
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(screen.getByRole("button", { name: "Bulk Commit" }));
  await screen.findByRole("heading", { name: /^Review prepared ·/ });
  completed = true;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  await screen.findByRole("heading", { name: /^Completed ·/ });
  expect(
    screen.queryByRole("button", { name: /Select .*unfinished.*for review/ }),
  ).not.toBeInTheDocument();
  expect(
    requests.some((r) =>
      ["review_batch", "propose", "review_trust"].includes(r.kind),
    ),
  ).toBe(false);
});

it("captures the latest navigation and bulk draft on close before debounce and unfreezes after a failed save", async () => {
  const { bridge, saved } = fake();
  let snapshot: (() => import("../services/bridge").CloseSnapshot) | undefined;
  let changed: ((closing: boolean, error?: string) => void) | undefined;
  const unsubscribe = vi.fn();
  bridge.onCloseRequested = async (capture, status) => {
    snapshot = capture;
    changed = status;
    return unsubscribe;
  };
  const { container, unmount } = render(<App bridge={bridge} />);
  await userEvent.click(
    await screen.findByRole("checkbox", { name: "Select parent" }),
  );
  await userEvent.click(
    screen.getAllByRole("button", { name: "parent" }).at(-1)!,
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
    target: { value: "Immediate individual draft" },
  });
  await userEvent.click(screen.getByRole("button", { name: "Bulk Commit" }));
  fireEvent.change(
    screen.getByRole("textbox", { name: "Shared commit message" }),
    { target: { value: "Immediate bulk draft" } },
  );
  expect(
    saved.some((s) => s.drafts.parent === "Immediate individual draft"),
  ).toBe(false);
  const captured = snapshot!();
  expect(captured.workspace).toBe("ws");
  expect(captured.navigation!.drafts.parent).toBe("Immediate individual draft");
  expect(captured.bulk!.message).toBe("Immediate bulk draft");
  act(() => changed!(true));
  expect(container.querySelector(".shell")).toHaveAttribute("inert");
  act(() => changed!(false, "Close cancelled: fixture save failed"));
  expect(container.querySelector(".shell")).not.toHaveAttribute("inert");
  expect(screen.getByRole("alert")).toHaveTextContent("fixture save failed");
  expect(
    screen.getByRole("textbox", { name: "Shared commit message" }),
  ).toHaveValue("Immediate bulk draft");
  unmount();
  expect(unsubscribe).toHaveBeenCalledOnce();
});

it("keeps a historical tab and draft separate from the replacement and active inventory", async () => {
  const { bridge, requests } = fake();
  const request = bridge.request.bind(bridge);
  bridge.request = async (input): Promise<Payload> => {
    if (input.kind === "inventory" || input.kind === "scan")
      return {
        kind: "inventory",
        value: {
          entries: [
            {
              ...fixtureEntry("old", "repo"),
              availability: "missing",
              superseded_by: "replacement",
            },
            fixtureEntry("replacement", "repo"),
          ],
          monitor: { running: true, epoch: 1, watched: 1, degraded: null },
        },
      };
    if (input.kind === "load_state")
      return {
        kind: "state",
        value: {
          ...initialState,
          active_tab: "old",
          tabs: [
            {
              worktree: "old",
              view: "changes",
              filter: "",
              source: "working_tree",
              scroll: 0,
            },
          ],
          drafts: { old: "Keep this draft" },
        },
      };
    return request(input);
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("heading", { name: "Workspace Overview" });
  await userEvent.click(
    within(screen.getByRole("navigation", { name: "Open tabs" })).getByRole(
      "button",
      { name: "repo" },
    ),
  );
  await screen.findByRole("heading", { name: "Repository unavailable" });
  expect(screen.queryByRole("textbox", { name: "Commit message" })).toBeNull();
  await userEvent.click(screen.getByText("Workspace troubleshooting"));
  await userEvent.click(screen.getByText("Repository history · 1"));
  expect(
    screen.getByRole("textbox", { name: /Preserved historical draft/ }),
  ).toHaveValue("Keep this draft");
  await userEvent.click(
    screen.getByRole("button", { name: "Open inspected replacement" }),
  );
  expect(
    await screen.findByRole("textbox", { name: "Commit message" }),
  ).toHaveValue("");
  await userEvent.click(screen.getByRole("button", { name: "▦ Overview" }));
  expect(screen.getAllByRole("checkbox", { name: "Select repo" })).toHaveLength(
    1,
  );
  expect(
    requests.some((r) => r.kind === "review_trust" || r.kind === "propose"),
  ).toBe(false);
});

it("shows incomplete discovery even when all known repositories are available", async () => {
  const { bridge } = fake();
  const request = bridge.request.bind(bridge);
  bridge.request = async (input): Promise<Payload> => {
    const payload = await request(input);
    if (payload.kind === "inventory")
      return {
        ...payload,
        value: {
          ...payload.value,
          scan: {
            complete: false,
            issues: [
              {
                path: { encoding: "utf8", value: "/tmp/project/cache/broken" },
                error: {
                  kind: "inspection_failed",
                  message: "Cannot inspect repository metadata",
                },
              },
            ],
            skipped_caches: [],
          },
        },
      };
    return payload;
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  expect(screen.getByRole("alert")).toHaveTextContent("Discovery incomplete");
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Cannot inspect repository metadata",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Show scan details" }),
  );
  await userEvent.click(screen.getByText("Discovery details"));
  expect(screen.getByText("/tmp/project/cache/broken")).toBeVisible();
});

it("preserves captured AI context across native review completion without replay or draft replacement", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const modalDescriptor = Object.getOwnPropertyDescriptor(
    HTMLDialogElement.prototype,
    "showModal",
  );
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });
  try {
    const { bridge, requests } = fake();
    const original = bridge.request;
    let completed = false;
    bridge.writeRevision = 0;
    bridge.writeStatus = async () => {
      bridge.writeRevision = completed ? 1 : 0;
      return false;
    };
    bridge.request = async (r) => {
      if (r.kind === "effective_ai_settings")
        return {
          kind: "effective_ai_settings",
          value: {
            connection: {
              id: "c",
              revision: "r",
              name: "Local",
              provider: "ollama",
              endpoint: "http://127.0.0.1:1/",
              endpoint_approval: "",
              timeout_ms: 3000,
            },
            profile: {
              id: "p",
              revision: "r",
              name: "Profile",
              connection: "c",
              model: "model",
              system_message: "",
              parameters: {},
              template: "t",
              context_bytes: 16384,
            },
            template: {
              id: "t",
              revision: "r",
              name: "Plain",
              examples: [],
              rules: {
                style: "plain",
                subject_max_chars: 72,
                allowed_types: [],
                allow_scope: false,
                forbid_trailing_period: false,
                instructions: "",
              },
            },
            instructions: [],
          },
        };
      if (r.kind === "review_ai_model_load")
        return {
          kind: "executed",
          value: {
            result: null,
            ai_job_id: "load-job",
            ai_request_fingerprint: "load-fingerprint",
          },
        };
      if (r.kind === "preview_ai_context") {
        requests.push(r);
        return {
          kind: "ai_context",
          value: {
            snapshot_fingerprint: "snapshot",
            generation: "generation",
            bundle: {
              payload: '{"chunks":[]}',
              fingerprint: "context",
              complete: true,
              warnings: [],
              accounting: [],
            },
          },
        };
      }
      if (r.kind === "review_ai_messages") {
        requests.push(r);
        completed = true;
        return { kind: "done" };
      }
      if (r.kind === "ai_jobs")
        return {
          kind: "ai_jobs",
          value: [
            {
              id: "load-job",
              phase: "complete",
              error: null,
              review: {
                fingerprint: "load-fingerprint",
                endpoint: "http://localhost/",
                route: "http://localhost/api/generate",
                model: "model",
                purpose: "load_model",
                request_bytes: 1,
                authentication: "none",
                unencrypted: true,
              },
              result: { kind: "model_loaded", value: { model: "model" } },
            },
          ],
        };
      return original(r);
    };
    render(<App bridge={bridge} />);
    await screen.findByRole("checkbox", { name: "Select parent" });
    await userEvent.click(
      screen.getAllByRole("button", { name: "parent" }).at(-1)!,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
      target: { value: "Preserve my manual draft" },
    });
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Include file.txt from staged changes",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "AI Assist" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Commit message" })).toHaveValue(
      "Preserve my manual draft",
    );
    expect(
      requests.filter((r) => r.kind === "review_ai_messages"),
    ).toHaveLength(1);
    expect(
      requests.filter((r) => r.kind === "preview_ai_context"),
    ).toHaveLength(1);
  } finally {
    if (modalDescriptor)
      Object.defineProperty(
        HTMLDialogElement.prototype,
        "showModal",
        modalDescriptor,
      );
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  }
});

it("keeps scan diagnostics in troubleshooting and push planning with repository remote controls", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  bridge.request = async (request) =>
    request.kind === "remotes"
      ? {
          kind: "remotes",
          value: {
            branch: "refs/heads/main",
            upstream_remote: null,
            upstream_ref: null,
            config_digest: "d",
            generation: "g",
            observed_at_ms: 1,
            credential_helper_configured: false,
            ssh_command_configured: false,
            proxy_configured: false,
            tls_verification_disabled: false,
            issues: [],
            remotes: [
              {
                name: "origin",
                fetch: [],
                push: [],
                origins: [],
                fetch_refspec_count: 0,
                push_refspec_count: 0,
                issues: [],
              },
            ],
          },
        }
      : original(request);
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  const troubleshooting = screen.getByText("Workspace troubleshooting");
  expect(troubleshooting.closest("aside")).not.toBeNull();
  expect(screen.queryByText("Push repositories with submodules")).toBeNull();
  await userEvent.click(
    screen.getAllByRole("button", { name: "parent" }).at(-1)!,
  );
  const remoteControls = await screen.findByRole("tab", { name: "Remotes" });
  await userEvent.click(remoteControls);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Push…" })).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: "Push…" }));
  const planner = screen.getByText("Push repositories with submodules");
  expect(planner).toBeVisible();
  expect(planner.closest(".remote-inspector")).toBe(
    screen.getByRole("region", { name: "Repository remotes" }),
  );
});

it("opens the repository folder from its path", async () => {
  const { bridge } = fake();
  bridge.repositoryPathAction = vi.fn().mockResolvedValue(undefined);
  const original = bridge.request;
  bridge.request = async (request) => {
    const response = await original(request);
    if (response.kind === "inventory")
      response.value.entries[0].display_path = {
        encoding: "utf8",
        value: "parent",
      };
    return response;
  };
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  await userEvent.click(
    screen.getByRole("button", { name: "/tmp/project/parent" }),
  );
  expect(bridge.repositoryPathAction).toHaveBeenCalledWith(
    { workspace: fixtureWorkspace.id, worktree: "parent" },
    "open",
  );
});

it("selects every selectable file from none or partial selection, then clears all", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  bridge.request = async (request) => {
    const result = await original(request);
    if (result.kind === "inventory") {
      const changes = result.value.entries[0].status!.changes;
      changes.push(
        {
          ...changes[0],
          path: { encoding: "utf8", value: "new.txt" },
          index: "?",
          worktree: "?",
        },
        {
          ...changes[0],
          path: { encoding: "utf8", value: "conflict.txt" },
          conflict: true,
          index: "U",
          worktree: "U",
        },
      );
    }
    return result;
  };
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  const all = screen.getByRole("checkbox", {
    name: "Include all changed files",
  });
  const files = screen
    .getAllByRole("checkbox", { name: /^Include .+ from / })
    .filter((checkbox) => !checkbox.hasAttribute("disabled"));
  expect(all).not.toBeChecked();
  await userEvent.click(all);
  expect(all).toBeChecked();
  files.forEach((file) => expect(file).toBeChecked());
  screen
    .getAllByRole("checkbox", { name: /Include conflict.txt/ })
    .forEach((file) => expect(file).not.toBeChecked());
  expect(screen.getByText("2 files included")).toBeInTheDocument();
  await userEvent.click(files[0]);
  expect(all).toBePartiallyChecked();
  await userEvent.click(all);
  expect(all).toBeChecked();
  files.forEach((file) => expect(file).toBeChecked());
  await userEvent.click(all);
  expect(all).not.toBeChecked();
  expect(all).not.toBePartiallyChecked();
  files.forEach((file) => expect(file).not.toBeChecked());
});

it.each(["Stage", "Unstage", "Commit"] as const)(
  "%s submits only eligible sides from the displayed rename and partial file",
  async (action) => {
    const { bridge, requests } = fake(true);
    const original = bridge.request;
    const oldPath = { encoding: "utf8" as const, value: "old.txt" };
    const newPath = { encoding: "utf8" as const, value: "new [Δ].txt" };
    const file = { encoding: "utf8" as const, value: "file.txt" };
    bridge.request = async (request) => {
      const data = await original(request);
      if (data.kind === "inventory") {
        const changes = data.value.entries[0].status!.changes;
        changes.push({
          ...changes[0],
          index: "R",
          worktree: ".",
          original_path: oldPath,
          path: newPath,
        });
      }
      if (request.kind === "propose" && request.request.kind !== "commit")
        return {
          kind: "executed",
          value: { result: { phase: "complete", published: false } },
        };
      return data;
    };
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    expect(
      screen.getByRole("button", { name: "old.txt → new [Δ].txt" }),
    ).toBeVisible();
    const checkbox = (name: string) => screen.getByRole("checkbox", { name });
    const button = (name: string) =>
      screen.getByRole("button", {
        name:
          name === "Stage" || name === "Unstage"
            ? new RegExp(`^${name} selected`)
            : name,
      });
    const rename = checkbox("Include new [Δ].txt from staged changes");
    const working = checkbox("Include file.txt from unstaged changes");
    await userEvent.click(rename);
    expect(button("Stage")).toBeDisabled();
    await userEvent.click(button("Stage"));
    await userEvent.click(rename);
    await userEvent.click(working);
    expect(button("Unstage")).toBeDisabled();
    await userEvent.click(button("Unstage"));
    expect(requests.filter((r) => r.kind === "propose")).toHaveLength(0);

    if (action === "Commit") {
      await userEvent.click(checkbox("Include all changed files"));
      fireEvent.change(
        screen.getByRole("textbox", { name: "Commit message" }),
        {
          target: { value: "Selected changes" },
        },
      );
      await userEvent.click(button("Review commit… · 2 files"));
      expect(
        requests.filter((r) => r.kind === "propose").map((r) => r.request),
      ).toEqual([
        expect.objectContaining({
          kind: "commit",
          selected: [
            { path: file, source: "working_tree" },
            { path: oldPath, source: "index" },
            { path: newPath, source: "index" },
          ],
        }),
      ]);
    } else {
      await userEvent.click(rename);
      expect(screen.getByText("2 files included")).toBeVisible();
      await userEvent.click(button(action));
      const staging = action === "Stage";
      expect(
        await screen.findByText(
          staging ? "1 file staged." : "1 file unstaged.",
        ),
      ).toBeVisible();
      expect(
        requests.filter((r) => r.kind === "propose").map((r) => r.request),
      ).toEqual([
        {
          kind: staging ? "stage" : "unstage",
          paths: staging ? [file] : [oldPath, newPath],
          hooks: "execute",
        },
      ]);
    }
  },
);

it("opens the active workspace from the main path without repeating its identity in the sidebar", async () => {
  const { bridge } = fake();
  bridge.repositoryPathAction = vi.fn().mockResolvedValue(undefined);
  render(<App bridge={bridge} />);
  const path = await screen.findByRole("button", { name: "/tmp/project" });
  expect(path.closest(".workspace-arrival")).not.toBeNull();
  expect(path).toHaveAttribute("title", "Open folder in Finder");
  const sidebar = document.getElementById("workspace-sidebar");
  expect(sidebar).not.toHaveTextContent("ACTIVE WORKSPACE");
  expect(sidebar).not.toHaveTextContent(fixtureWorkspace.name);
  expect(sidebar?.querySelector(".repository-folder-link")).toBeNull();
  await userEvent.click(path);
  expect(bridge.repositoryPathAction).toHaveBeenCalledWith(
    { workspace: fixtureWorkspace.id },
    "open",
  );
});

it("reviews exact selected content and cancels without executing or clearing the draft", async () => {
  const { bridge, requests } = fake(true);
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  expect(screen.queryByText("Trust & execution")).toBeNull();
  expect(screen.queryByText("Inspect trust & eligibility")).toBeNull();
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Include file.txt from staged changes",
    }),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
    target: { value: "fix: selected change" },
  });
  const commit = screen.getByRole("button", {
    name: "Review commit… · 1 file",
  });
  expect(commit).toBeEnabled();
  await userEvent.click(commit);
  expect(requests).toContainEqual(
    expect.objectContaining({
      kind: "propose",
      request: expect.objectContaining({
        kind: "commit",
        message: "fix: selected change",
      }),
    }),
  );
  const review = await screen.findByRole("dialog", { name: "Review commit" });
  expect(within(review).getByText("fix: selected change")).toBeVisible();
  expect(within(review).getByRole("listitem")).toHaveTextContent(
    "file.txt · Staged content",
  );
  expect(requests.some((r) => r.kind === "execute_reviewed_operation")).toBe(
    false,
  );
  await userEvent.click(
    within(review).getByRole("button", { name: "Cancel review" }),
  );
  expect(requests).toContainEqual({
    kind: "cancel_reviewed_operation",
    id: "commit-review",
    operation: "commit",
  });
  expect(requests.some((r) => r.kind === "execute_reviewed_operation")).toBe(
    false,
  );
  expect(screen.getByRole("textbox", { name: "Commit message" })).toHaveValue(
    "fix: selected change",
  );
  expect(
    screen.getByRole("checkbox", {
      name: "Include file.txt from staged changes",
    }),
  ).toBeChecked();
  expect(
    requests.some(
      (r) => r.kind === "review_trust" || r.kind === "trust_status",
    ),
  ).toBe(false);
});

it("rounds fractional sidebar coordinates before saving layout and drafts", async () => {
  const { bridge, saved } = fake();
  const original = bridge.request;
  bridge.request = async (request) => {
    if (
      request.kind === "save_state" &&
      !Number.isInteger(request.state.sidebar_width)
    )
      throw new Error("Malformed or unsupported request");
    return original(request);
  };
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
    target: { value: "Preserve the draft" },
  });
  const splitter = screen.getByRole("separator", { name: "Sidebar width" });
  Object.defineProperty(splitter, "hasPointerCapture", { value: () => true });
  const event = new Event("pointermove", { bubbles: true });
  Object.defineProperty(event, "clientX", { value: 333.6 });
  Object.defineProperty(event, "pointerId", { value: 1 });
  fireEvent(splitter, event);
  await waitFor(() => expect(saved.at(-1)?.sidebar_width).toBe(334));
  expect(saved.at(-1)?.drafts.parent).toBe("Preserve the draft");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("clears a layout-save error after a successful retry", async () => {
  const { bridge, saved } = fake();
  const original = bridge.request;
  let fail = true;
  bridge.request = async (request) => {
    if (request.kind === "save_state" && fail)
      throw new Error("Storage unavailable");
    return original(request);
  };
  render(<App bridge={bridge} />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Layout and drafts were not saved: Storage unavailable",
  );
  fail = false;
  await userEvent.click(screen.getByRole("button", { name: "Hide sidebar" }));
  await waitFor(() => expect(saved.at(-1)?.sidebar_collapsed).toBe(true));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("retraces workspace pages with Back and the configured shortcut", async () => {
  const { bridge } = fake(true);
  const user = userEvent.setup();
  render(<App bridge={bridge} />);
  const back = await screen.findByRole("button", { name: "Back" });
  expect(back).toBeDisabled();
  await user.click(await screen.findByRole("button", { name: "parent" }));
  await user.click(screen.getByRole("tab", { name: "History" }));
  await user.click(screen.getByRole("button", { name: "Bulk Commit" }));
  await user.click(back);
  expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
  localStorage.setItem("commit-command.navigation.back", "B");
  try {
    fireEvent.keyDown(screen.getByPlaceholderText("Message, author, ref or SHA"), { key: "b" });
    expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(window, { key: "b" });
    expect(screen.getByRole("tab", { name: /^Changes/ })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(window, { key: "b" });
    expect(screen.getByRole("heading", { name: "Workspace Overview" })).toBeVisible();
    expect(back).toBeDisabled();
  } finally {
    localStorage.removeItem("commit-command.navigation.back");
  }
});
it("uses the assigned mouse button to go back one workspace location per press", async () => {
  const { bridge } = fake(true);
  const user = userEvent.setup();
  render(<App bridge={bridge} />);
  await user.click(await screen.findByRole("button", { name: "parent" }));
  await user.click(screen.getByRole("tab", { name: "History" }));
  localStorage.setItem("commit-command.navigation.back", "Mouse · Back");
  try {
    fireEvent.mouseDown(window, { button: 4 });
    expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
    fireEvent.mouseDown(window, { button: 3 });
    fireEvent.mouseUp(window, { button: 3 });
    fireEvent(window, new MouseEvent("auxclick", { button: 3 }));
    expect(screen.getByRole("tab", { name: /^Changes/ })).toHaveAttribute("aria-selected", "true");
  } finally {
    localStorage.removeItem("commit-command.navigation.back");
  }
});
it("restores the previous activity view before returning to Overview", async () => {
  const { bridge } = fake();
  const user = userEvent.setup();
  render(<App bridge={bridge} />);
  await user.click(await screen.findByRole("button", { name: "Workspace Activity" }));
  await user.click(await screen.findByRole("button", { name: "By repository" }));
  const back = screen.getByRole("button", { name: "Back" });
  await user.click(back);
  expect(screen.getByRole("button", { name: "Timeline" })).toHaveAttribute("aria-pressed", "true");
  await user.click(back);
  expect(screen.getByRole("heading", { name: "Workspace Overview" })).toBeVisible();
  expect(back).toBeDisabled();
});
it("places staging with its group and review beside the message", async () => {
  const { bridge } = fake(true);
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  const stage = screen.getByRole("button", { name: /^Stage selected/ });
  expect(stage.closest(".file-group")).toHaveTextContent(
    "Unstaged changes and new files",
  );
  const commit = screen.getByRole("button", {
    name: "Review commit… · 0 files",
  });
  expect(commit.closest(".composer-content")).not.toBeNull();
  expect(commit.closest(".commit-actions")).not.toBeNull();
});

it.each([
  ["Stage", "complete"],
  ["Stage", "blocked"],
  ["Stage", "published_with_post_processing_failure"],
  ["Unstage", "published_with_post_processing_failure"],
])(
  "shows the %s %s result immediately without opening operation history",
  async (action, phase) => {
    const { bridge } = fake(true);
    const original = bridge.request;
    bridge.request = async (request) =>
      request.kind === "propose"
        ? {
            kind: "executed",
            value: {
              result: {
                phase,
                published: false,
                index_reconciled: phase !== "blocked",
                reason:
                  phase === "published_with_post_processing_failure"
                    ? "post-index-change failed after index/ref publication"
                    : "Fixture Git failure",
              },
            },
          }
        : original(request);
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name:
          action === "Stage"
            ? "Include file.txt from unstaged changes"
            : "Include file.txt from staged changes",
      }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
      target: { value: "Keep my draft" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: new RegExp(`^${action} selected`) }),
    );
    if (phase === "blocked") {
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Could not stage files. The staging area was not changed. Fixture Git failure",
      );
    } else if (phase === "published_with_post_processing_failure") {
      expect(await screen.findByRole("alert")).toHaveTextContent(
        `1 file ${action === "Stage" ? "staged" : "unstaged"}. post-index-change failed after index/ref publication`,
      );
    } else {
      expect(await screen.findByText("1 file staged.")).toBeVisible();
      await userEvent.click(
        screen.getByRole("button", { name: "Refresh repository" }),
      );
      expect(screen.getByText("1 file staged.")).toBeVisible();
    }
    expect(screen.getByRole("textbox", { name: "Commit message" })).toHaveValue(
      "Keep my draft",
    );
    expect(
      screen.queryByRole("heading", { name: "Operation results" }),
    ).toBeNull();
  },
);

it("removes obsolete saved selections without selecting their replacements or clearing current selections", async () => {
  const { bridge, saved } = fake();
  const original = bridge.request;
  let replaced = false;
  bridge.request = async (request) => {
    if (request.kind === "load_state")
      return {
        kind: "state",
        value: {
          ...initialState,
          selected: ["old-parent", "child", "removed"],
          drafts: { "old-parent": "Preserve historical draft" },
        },
      };
    if (request.kind === "inventory")
      return {
        kind: "inventory",
        value: {
          entries: [
            {
              ...fixtureEntry("old-parent", "parent"),
              superseded_by: "parent",
            },
            fixtureEntry("parent", "parent"),
            {
              ...fixtureEntry("child", "parent/child"),
              superseded_by: replaced ? "new-child" : null,
            },
            ...(replaced ? [fixtureEntry("new-child", "parent/child")] : []),
          ],
          monitor: { running: true, epoch: 1, watched: 1, degraded: null },
        },
      };
    return original(request);
  };
  render(<App bridge={bridge} />);
  expect(
    await screen.findByRole("checkbox", { name: "Select parent/child" }),
  ).toBeChecked();
  expect(
    screen.getByRole("checkbox", { name: "Select parent" }),
  ).not.toBeChecked();
  expect(screen.getByText(/1 selected/)).toBeVisible();
  expect(
    screen.getByRole("button", { name: /Repository issues/ }),
  ).toBeVisible();
  await waitFor(() => expect(saved.at(-1)?.selected).toEqual(["child"]));
  expect(saved.at(-1)?.drafts["old-parent"]).toBe("Preserve historical draft");
  replaced = true;
  await userEvent.click(
    screen.getByRole("button", { name: "Refresh workspace" }),
  );
  expect(await screen.findByText(/repositories · 0 selected$/)).toBeVisible();
  expect(
    screen.getByRole("checkbox", { name: "Select parent/child" }),
  ).not.toBeChecked();
  await waitFor(() => expect(saved.at(-1)?.selected).toEqual([]));
});

it.each(["stage", "unstage"] as const)(
  "shows ongoing %s work while its controls are disabled",
  async (kind) => {
    const { bridge } = fake(true);
    const original = bridge.request;
    let finish!: (payload: Payload) => void;
    bridge.request = async (request) =>
      request.kind === "propose"
        ? new Promise<Payload>((resolve) => {
            finish = resolve;
          })
        : original(request);
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: `Include file.txt from ${kind === "stage" ? "unstaged changes" : "staged changes"}`,
      }),
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: kind === "stage" ? /^Stage selected/ : /^Unstage selected/,
      }),
    );
    const working = kind === "stage" ? "Staging" : "Unstaging";
    expect(screen.getByRole("button", { name: `${working}…` })).toBeDisabled();
    expect(screen.getByText(`${working} 1 file…`)).toBeVisible();
    expect(
      screen.getByRole("button", {
        name: kind === "stage" ? /^Unstage selected/ : /^Stage selected/,
      }),
    ).toBeDisabled();
    await act(async () =>
      finish({
        kind: "executed",
        value: { result: { phase: "complete", published: false } },
      }),
    );
    expect(screen.queryByText(`${working} 1 file…`)).toBeNull();
    expect(
      screen.getByRole("button", {
        name: kind === "stage" ? /^Stage selected/ : /^Unstage selected/,
      }),
    ).toBeEnabled();
  },
);

it.each(["edit", "rename"])(
  "keeps the whole %s checked as its rows move between sides",
  async (kind) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { bridge } = fake(true);
    const original = bridge.request;
    const oldPath = { encoding: "utf8" as const, value: "old.txt" };
    let staged = false;
    bridge.request = async (request) => {
      const data = await original(request);
      if (data.kind === "inventory") {
        const changes = data.value.entries[0].status!.changes;
        const destination = changes[0];
        if (kind === "edit") {
          destination.index = staged ? "M" : ".";
          destination.worktree = staged ? "." : "M";
        } else if (staged) {
          Object.assign(destination, {
            index: "R",
            worktree: ".",
            original_path: oldPath,
          });
        } else {
          Object.assign(destination, { index: "?", worktree: "?" });
          changes.push({
            ...destination,
            path: oldPath,
            index: ".",
            worktree: "D",
          });
        }
      }
      if (request.kind === "propose") {
        staged = request.request.kind === "stage";
        return {
          kind: "executed",
          value: { result: { phase: "complete", published: false } },
        };
      }
      return data;
    };
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    const all = screen.getByRole("checkbox", {
      name: "Include all changed files",
    });
    await userEvent.click(all);
    await userEvent.click(
      screen.getByRole("button", { name: /^Stage selected/ }),
    );
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(
      screen.getByRole("checkbox", {
        name: "Include file.txt from staged changes",
      }),
    ).toBeChecked();
    expect(screen.getByText("1 file included")).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: /^Unstage selected/ }),
    );
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(
      screen.getByRole("checkbox", {
        name: "Include file.txt from unstaged changes",
      }),
    ).toBeChecked();
    if (kind === "rename") {
      expect(
        screen.getByRole("checkbox", {
          name: "Include old.txt from unstaged changes",
        }),
      ).toBeChecked();
      expect(screen.getByText("2 files included")).toBeVisible();
    }
  },
);

it("cancels staging beside its progress indicator and waits for the operation to settle", async () => {
  const { bridge } = fake(true);
  const original = bridge.request;
  let finish!: (payload: Payload) => void;
  let stageOwner: symbol | undefined;
  bridge.request = async (request, owner) =>
    request.kind === "propose"
      ? new Promise<Payload>((resolve) => {
          stageOwner = owner;
          finish = resolve;
        })
      : original(request);
  bridge.cancel = vi.fn(async () => {});
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Include file.txt from unstaged changes",
    }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /^Stage selected/ }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(typeof stageOwner).toBe("symbol");
  expect(bridge.cancel).toHaveBeenCalledWith(stageOwner);
  expect(screen.getByRole("button", { name: "Cancelling…" })).toBeDisabled();
  await act(async () =>
    finish({
      kind: "executed",
      value: {
        result: { phase: "cancelled_before_publication", published: false },
      },
    }),
  );
  expect(screen.queryByRole("button", { name: "Cancelling…" })).toBeNull();
  expect(screen.getByRole("button", { name: /^Stage selected/ })).toBeEnabled();
  expect(
    screen.getByRole("checkbox", {
      name: "Include file.txt from unstaged changes",
    }),
  ).toBeChecked();
});

it.each(["raw", "structured"])(
  "clears the %s commit draft only after successful completion",
  async (mode) => {
    const { bridge, saved } = fake(true);
    const original = bridge.request;
    let finish!: (payload: Payload) => void;
    bridge.request = async (r) =>
      r.kind === "execute_reviewed_operation"
        ? new Promise<Payload>((resolve) => {
            finish = resolve;
          })
        : original(r);
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Include file.txt from staged changes",
      }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
      target: { value: "fix: selected change\n\nDetailed explanation" },
    });
    if (mode === "structured")
      await userEvent.click(
        screen.getByRole("button", { name: "Edit subject and body" }),
      );
    await userEvent.click(
      screen.getByRole("button", { name: "Review commit… · 1 file" }),
    );
    await applyCommitReview();
    expect(
      screen.getByRole("textbox", {
        name: mode === "raw" ? "Commit message" : "Commit message subject",
      }),
    ).toHaveValue(
      mode === "raw"
        ? "fix: selected change\n\nDetailed explanation"
        : "fix: selected change",
    );
    await act(async () =>
      finish({
        kind: "executed",
        value: { result: { phase: "complete", published: true } },
      }),
    );
    expect(
      screen.getByRole("textbox", {
        name: mode === "raw" ? "Commit message" : "Commit message subject",
      }),
    ).toHaveValue("");
    if (mode === "structured")
      expect(
        screen.getByRole("textbox", { name: "Commit message body" }),
      ).toHaveValue("");
    await waitFor(() => expect(saved.at(-1)?.drafts.parent).toBe(""));
  },
);
it.each(["blocked", "cancelled_before_publication"])(
  "preserves the commit draft when the outcome is %s",
  async (phase) => {
    const { bridge } = fake(true);
    const original = bridge.request;
    bridge.request = async (r) =>
      r.kind === "execute_reviewed_operation"
        ? { kind: "executed", value: { result: { phase, published: false } } }
        : original(r);
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Include file.txt from staged changes",
      }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
      target: { value: "Keep this draft\n\nAnd its body" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Review commit… · 1 file" }),
    );
    await applyCommitReview();
    expect(screen.getByRole("textbox", { name: "Commit message" })).toHaveValue(
      "Keep this draft\n\nAnd its body",
    );
    if (phase === "cancelled_before_publication") {
      const notice = screen
        .getByText("Commit cancelled. No commit was created.")
        .closest(".operation-feedback");
      expect(notice).toHaveClass("cancelled");
      expect(notice).not.toHaveClass("success");
    }
  },
);

it.each([false, true, "restore"] as const)(
  "clears only the submitted commit draft, edited=%s",
  async (edited) => {
    const { bridge, saved } = fake(true);
    const original = bridge.request;
    let finish!: (value: Payload) => void;
    bridge.request = async (request) =>
      request.kind === "execute_reviewed_operation"
        ? new Promise<Payload>((resolve) => {
            finish = resolve;
          })
        : original(request);
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Include file.txt from staged changes",
      }),
    );
    const message = screen.getByRole("textbox", { name: "Commit message" });
    fireEvent.change(message, { target: { value: "draft A" } });
    await userEvent.click(
      screen.getByRole("button", { name: "Review commit… · 1 file" }),
    );
    await applyCommitReview();
    if (edited) fireEvent.change(message, { target: { value: "draft B" } });
    if (edited === "restore")
      fireEvent.change(message, { target: { value: "draft A" } });
    await act(async () =>
      finish({
        kind: "executed",
        value: { result: { phase: "complete", published: true } },
      }),
    );
    expect(message).toHaveValue(
      edited === "restore" ? "draft A" : edited ? "draft B" : "",
    );
    await waitFor(() =>
      expect(saved.at(-1)?.drafts.parent ?? "").toBe(
        edited === "restore" ? "draft A" : edited ? "draft B" : "",
      ),
    );
  },
);

it("keeps navigation and manual drafts during late AI streaming", async () => {
  const { bridge, saved } = fake(true);
  const original = bridge.request;
  const effective: Payload = {
    kind: "effective_ai_settings",
    value: {
      connection: {
        id: "c",
        revision: "r",
        name: "Local",
        provider: "ollama",
        endpoint: "http://127.0.0.1:1/",
        endpoint_approval: "",
        timeout_ms: 3000,
      },
      profile: {
        id: "p",
        revision: "r",
        name: "Profile",
        connection: "c",
        model: "model",
        system_message: "",
        parameters: {},
        template: "t",
        context_bytes: 16384,
      },
      template: {
        id: "t",
        revision: "r",
        name: "Plain",
        examples: [],
        rules: {
          style: "plain",
          subject_max_chars: 72,
          allowed_types: [],
          allow_scope: false,
          forbid_trailing_period: false,
          instructions: "",
        },
      },
      instructions: [],
    },
  };
  if (effective.kind !== "effective_ai_settings") throw new Error();
  effective.value.connection.provider = "compatible";
  let finishPoll: ((value: Payload) => void) | undefined;
  bridge.request = async (request) => {
    if (request.kind === "effective_ai_settings") return effective;
    if (request.kind === "preview_ai_context")
      return {
        kind: "ai_context",
        value: {
          snapshot_fingerprint: "snapshot",
          generation: "g",
          bundle: {
            payload: "diff",
            fingerprint: "context",
            complete: true,
            warnings: [],
            accounting: [],
          },
        },
      };
    if (request.kind === "review_ai_messages")
      return {
        kind: "executed",
        value: {
          result: null,
          ai_job_id: "job",
          ai_request_fingerprint: "request",
        },
      };
    if (request.kind === "ai_jobs")
      return new Promise<Payload>((resolve) => {
        finishPoll = resolve;
      });
    if (request.kind === "cancel_ai_job") return { kind: "done" };
    return original(request);
  };
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Include file.txt from staged changes",
    }),
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "AI Assist" })).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: "AI Assist" }));
  const emit = async (message: string) => {
    await waitFor(() => expect(finishPoll).toBeDefined());
    const finish = finishPoll!;
    finishPoll = undefined;
    await act(async () =>
      finish({
        kind: "ai_jobs",
        value: [
          {
            id: "job",
            phase: "running",
            error: null,
            error_kind: null,
            review: {
              fingerprint: "request",
              endpoint: "http://localhost/",
              route: "http://localhost/v1/chat/completions",
              model: "model",
              purpose: "assisted_messages",
              request_bytes: 1,
              authentication: "none",
              unencrypted: true,
            },
            result: null,
            progress: {
              message,
              total_duration_ms: null,
              tokens_per_second: null,
              input_tokens: null,
              output_tokens: null,
            },
          },
        ],
      }),
    );
  };
  await emit("partial");
  const message = screen.getByRole("textbox", { name: "Commit message" });
  expect(message).toHaveValue("partial");
  await userEvent.click(screen.getByRole("button", { name: "Hide sidebar" }));
  await emit("streamed continuation");
  expect(message).toHaveValue("streamed continuation");
  expect(screen.getByRole("button", { name: "Show sidebar" })).toBeVisible();
  fireEvent.change(message, { target: { value: "manual draft" } });
  await emit("late replacement");
  expect(message).toHaveValue("manual draft");
  expect(screen.getByRole("button", { name: "Show sidebar" })).toBeVisible();
  await waitFor(() => expect(saved.at(-1)?.drafts.parent).toBe("manual draft"));
});

it("shows a focused first-workspace entry and keeps it after picker cancellation", async () => {
  const { bridge, requests } = fake();
  const original = bridge.request;
  bridge.request = async (request) =>
    request.kind === "workspaces"
      ? {
          kind: "workspaces",
          value: {
            workspaces: [],
            active: null,
            recovery: [],
            fetch_import_recovery: [],
            upstream_recovery: [],
          },
        }
      : original(request);
  render(<App bridge={bridge} />);
  await screen.findByRole("heading", { name: "No workspace open" });
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByRole("button", { name: /sidebar/i })).toBeNull();
  expect(screen.queryByRole("button", { name: "▦ Overview" })).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Cancel current operation" }),
  ).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Open folder…" }));
  expect(
    screen.getByRole("heading", { name: "No workspace open" }),
  ).toBeInTheDocument();
  expect(requests.some((request) => request.kind === "create")).toBe(false);
});
it("resumes a single saved definition directly without creating a duplicate", async () => {
  const { bridge, requests } = fake();
  const original = bridge.request;
  bridge.pick = async () => ({ picker: "chosen", display: "/tmp/project" });
  bridge.request = async (request) => {
    if (request.kind === "workspace_folder_matches")
      return { kind: "workspace_folder_matches", value: [fixtureWorkspace] };
    if (request.kind === "activate") {
      requests.push(request);
      return { kind: "done" };
    }
    return original(request);
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(screen.getByRole("button", { name: "Open folder…" }));
  expect(
    screen.queryByRole("dialog", { name: "This folder is already saved" }),
  ).toBeNull();
  await waitFor(() =>
    expect(requests).toContainEqual({ kind: "activate", workspace: "ws" }),
  );
  expect(requests.some((request) => request.kind === "create")).toBe(false);
});
it("announces restoring work while saved workspace information is pending and offers retry on failure", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  let fail: ((error: Error) => void) | undefined;
  let failed = false;
  bridge.request = async (request) => {
    if (request.kind === "workspaces" && !failed)
      return new Promise((_, reject) => {
        fail = reject;
      });
    return original(request);
  };
  render(<App bridge={bridge} />);
  expect(screen.getByRole("status")).toHaveTextContent(
    "Restoring your workspace",
  );
  await waitFor(() => expect(fail).toBeDefined());
  await act(async () => {
    failed = true;
    fail?.(new Error("Storage busy"));
  });
  expect(
    await screen.findByRole("heading", {
      name: "Workspace information could not be loaded",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Open another folder…" }),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Choose another workspace" }),
  ).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Retry opening" }));
  expect(
    await screen.findByRole("checkbox", { name: "Select parent" }),
  ).toBeInTheDocument();
});
it("shows an empty discovery result in Tree view and offers filter clearing for hidden repositories", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  let empty = true;
  bridge.request = async (request) => {
    const payload = await original(request);
    if (payload.kind === "inventory" && empty) payload.value.entries = [];
    return payload;
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("heading", { name: "No repositories found" });
  await userEvent.click(screen.getByRole("button", { name: "Tree" }));
  expect(
    screen.getByRole("heading", { name: "No repositories found" }),
  ).toBeInTheDocument();
  empty = false;
  await userEvent.click(
    screen.getByRole("button", { name: "Refresh workspace" }),
  );
  await screen.findByRole("checkbox", { name: "Select parent" });
  fireEvent.change(
    screen.getByRole("textbox", { name: "Filter repositories" }),
    { target: { value: "missing" } },
  );
  await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(
    await screen.findByRole("checkbox", { name: "Select parent" }),
  ).toBeInTheDocument();
});
it("keeps a missing workspace distinct from an empty repository list", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  bridge.request = async (request) => {
    const payload = await original(request);
    if (payload.kind === "inventory")
      payload.value.scan = {
        complete: false,
        issues: [
          {
            path: fixtureWorkspace.root,
            error: {
              kind: "unavailable",
              message: "Workspace root is unavailable",
            },
          },
        ],
        skipped_caches: [],
        progress: null,
      };
    return payload;
  };
  render(<App bridge={bridge} />);
  expect(
    await screen.findByRole("heading", {
      name: "Workspace folder unavailable",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Retry workspace" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "No repositories found" }),
  ).toBeNull();
});

it("shows recorded repositories during the owned local check and can return to saved workspaces", async () => {
  const { bridge, requests } = fake();
  const original = bridge.request;
  let active = true;
  let owner: symbol | undefined;
  let rejectCheck: ((error: Error) => void) | undefined;
  bridge.request = async (request, requestOwner) => {
    if (request.kind === "scan") {
      owner = requestOwner;
      return new Promise((_, reject) => {
        rejectCheck = reject;
      });
    }
    if (request.kind === "close_workspace") {
      requests.push(request);
      active = false;
      return { kind: "done" };
    }
    const result = await original(request);
    if (result.kind === "workspaces" && !active) result.value.active = null;
    return result;
  };
  bridge.cancel = vi.fn(async (cancelOwner) => {
    expect(cancelOwner).toBe(owner);
    rejectCheck?.(new Error("Cancelled"));
  });
  render(<App bridge={bridge} />);
  expect(
    await screen.findByRole("checkbox", { name: "Select parent" }),
  ).toBeVisible();
  await waitFor(() => expect(owner).toBeDefined());
  expect(screen.getByText("Updating workspace…")).toBeVisible();
  expect(
    screen.getByRole("region", { name: "Workspace status" }),
  ).toHaveTextContent("Checking local repositories");
  expect(
    screen.getByRole("heading", { name: "Workspace Overview" }),
  ).not.toHaveFocus();
  await userEvent.click(
    screen.getByRole("button", { name: "Choose another workspace" }),
  );
  expect(
    await screen.findByRole("heading", { name: "No workspace open" }),
  ).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Saved workspaces" }),
  ).toBeVisible();
  expect(screen.queryByText(/Cancelled/)).toBeNull();
  expect(requests).toContainEqual({ kind: "close_workspace", workspace: "ws" });
  expect(requests.some((request) => request.kind === "remove")).toBe(false);
});

it("keeps recorded repositories usable if the opening check fails and exposes restored filters", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  bridge.request = async (request) => {
    if (request.kind === "scan") throw new Error("Drive temporarily busy");
    const result = await original(request);
    if (result.kind === "state") result.value.filter = "parent";
    return result;
  };
  render(<App bridge={bridge} />);
  expect(
    await screen.findByRole("checkbox", { name: "Select parent" }),
  ).toBeVisible();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Displaying previously recorded information",
  );
  expect(screen.getByText(/Filters active: Search/)).toBeVisible();
  expect(
    screen.getByRole("region", { name: "Workspace status" }),
  ).toHaveTextContent("Refresh workspace checks configured upstreams.");
  await userEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(
    screen.getByRole("textbox", { name: "Filter repositories" }),
  ).toHaveValue("");
});

it("selects only shown repositories, reports hidden selections, and offers the bulk review workflow", async () => {
  const { bridge } = fake();
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  const review = screen.getByRole("button", { name: "Review bulk commit…" });
  const clear = screen.getByRole("button", { name: "Clear selection" });
  expect(review).toBeDisabled();
  expect(clear).toBeDisabled();
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Select parent" }),
  );
  expect(review).toBeEnabled();
  expect(review).toHaveAccessibleName("Review 1 repository…");
  await userEvent.click(clear);
  expect(review).toBeDisabled();
  expect(review).not.toHaveClass("action-shine");
  expect(screen.queryByRole("columnheader", { name: "Staged" })).toBeNull();
  fireEvent.change(
    screen.getByRole("textbox", { name: "Filter repositories" }),
    { target: { value: "parent/child" } },
  );
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Select shown repositories" }),
  );
  expect(screen.getByText(/1 of 2 repositories · 1 selected/)).toBeVisible();
  fireEvent.change(
    screen.getByRole("textbox", { name: "Filter repositories" }),
    { target: { value: "missing" } },
  );
  expect(screen.getByText(/1 selected \(1 hidden by filters\)/)).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Review 1 repository…" }),
  );
  expect(
    await screen.findByRole("heading", { name: "Bulk Commit" }),
  ).toBeVisible();
  const shared = screen.getByText("Shared commit message · Disabled");
  expect(shared.closest("details")).not.toHaveAttribute("open");
  const titles = screen.getAllByTitle("Open child repository");
  await userEvent.click(titles[0]);
  const tabs = screen.getByRole("navigation", { name: "Open tabs" });
  const tab = within(tabs).getByRole("button", { name: "child" });
  expect(tab).toHaveFocus();
  expect(screen.queryByRole("heading", { name: "Bulk Commit" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Bulk Commit" }));
  await userEvent.click(screen.getAllByTitle("Open child repository")[1]);
  expect(tab).toHaveFocus();
});
it("carries changed repositories through inspection, filtering, and bulk review", async () => {
  const { bridge, requests } = fake(true);
  const original = bridge.request;
  bridge.request = async (request) => {
    if (request.kind === "review_batch") {
      expect(request.selections.map((item) => item.worktree).sort()).toEqual(["child", "parent"]);
      return {
        kind: "review",
        value: {
          id: "overview-review", epoch: 1, expires_at_ms: Date.now() + 60000,
          operation: "bulk_commit", title: "Review bulk commit", summary: "", content: "",
          bulk: { id: "batch", executable: true, items: request.selections.map((item) => ({
            worktree: item.worktree, path: { encoding: "utf8", value: item.worktree },
            branch: "main", message: item.message, selected: [], dependencies: [],
            hooks: item.hooks, signing: item.signing,
          })) },
        },
      };
    }
    const result = await original(request);
    if (result.kind === "state") result.value.drafts = { parent: "Parent edits", child: "Child edits" };
    if (result.kind === "inventory") {
      const clean = fixtureEntry("clean", "clean");
      clean.status!.counts = { staged: 0, unstaged: 0, untracked: 0, conflicted: 0 };
      clean.status!.changes = [];
      result.value.entries.push(clean);
    }
    return result;
  };
  render(<App bridge={bridge} />);
  const reviewButton = await screen.findByRole("button", { name: "Review bulk commit…" });
  expect(reviewButton).toBeDisabled();
  await userEvent.click(await screen.findByRole("checkbox", { name: "Select parent" }));
  expect(reviewButton).toHaveClass("action-shine");
  await userEvent.click(screen.getByRole("checkbox", { name: "Select clean" }));
  expect(reviewButton).toBeEnabled();
  expect(reviewButton).toHaveClass("warning-shine");
  await userEvent.click(screen.getByRole("button", { name: "Clear selection" }));
  await userEvent.click(await screen.findByRole("button", { name: /With changes/ }));
  expect(screen.queryByRole("checkbox", { name: "Select clean" })).toBeNull();
  await userEvent.click(screen.getByRole("checkbox", { name: "Select shown repositories" }));
  await userEvent.click(screen.getByRole("button", { name: "parent" }));
  await screen.findByRole("tabpanel", { name: /Changes/ });
  await userEvent.click(screen.getByRole("button", { name: "▦ Overview" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Filter repositories" }), { target: { value: "child" } });
  expect(screen.getByText(/2 selected \(1 hidden by filters\)/)).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Review 2 repositories…" }));
  await userEvent.click(await screen.findByRole("button", { name: "Review 2 repositories" }));
  expect(await screen.findByRole("dialog", { name: "Review bulk commit" })).toBeVisible();
  expect(requests.some((item) => item.kind === "execute_reviewed_operation")).toBe(false);
});

it("uses summary filters and preserves key status when switching to Tree", async () => {
  const { bridge } = fake();
  const original = bridge.request;
  bridge.request = async (request) => {
    const result = await original(request);
    if (result.kind === "inventory" && result.value.entries[0].status) {
      result.value.entries[0].status.counts.untracked = 2;
      result.value.entries[0].status.remotes = [];
    }
    return result;
  };
  render(<App bridge={bridge} />);
  await screen.findByRole("checkbox", { name: "Select parent" });
  await userEvent.click(screen.getByRole("button", { name: /With changes/ }));
  expect(
    screen.getByRole("combobox", { name: "Repository attention filter" }),
  ).toHaveValue("modified");
  await userEvent.click(screen.getByRole("button", { name: "Tree" }));
  expect(screen.getByText(/2 untracked/)).toBeVisible();
  expect(screen.getByText("○ No remote")).toBeVisible();
});

it("opens a clean repository with usable Changes navigation and no duplicate workspace card", async () => {
  const { bridge } = fake(true);
  const original = bridge.request;
  bridge.request = async (request) => {
    const response = await original(request);
    if (response.kind === "inventory") {
      response.value.entries[0].status!.changes = [];
      response.value.entries[0].status!.counts = {
        staged: 0,
        unstaged: 0,
        untracked: 0,
        conflicted: 0,
      };
    }
    return response;
  };
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  const changes = screen.getByRole("tab", { name: "Changes 0" });
  expect(changes).toHaveAttribute("aria-selected", "true");
  expect(
    screen.getByText("There are no local changes to commit."),
  ).toBeVisible();
  expect(screen.queryByRole("region", { name: "Workspace status" })).toBeNull();
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  expect(screen.getByRole("textbox", { name: "Commit message" })).toBeVisible();
  expect(screen.queryByLabelText("AI generation information")).toBeNull();
  expect(document.querySelector(".changes-grid")).not.toHaveAttribute(
    "style",
    expect.stringContaining("height:"),
  );
  fireEvent.keyDown(changes, { key: "ArrowRight" });
  expect(screen.getByRole("tab", { name: "History" })).toHaveFocus();
  expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});
it("distinguishes file inspection from inclusion, announces loading, and labels partial diffs", async () => {
  const { bridge, requests } = fake(true);
  const original = bridge.request;
  let finish: ((payload: Payload) => void) | undefined;
  bridge.request = async (request) => {
    if (request.kind === "diff")
      return new Promise((resolve) => {
        finish = resolve;
      });
    return original(request);
  };
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  const file = screen.getAllByRole("button", { name: "file.txt" })[0];
  await userEvent.click(file);
  expect(await screen.findByText("Loading file changes…")).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Refresh repository" }),
  ).toBeEnabled();
  expect(screen.getByRole("textbox", { name: "Commit message" })).toBeEnabled();
  expect(file).toHaveAttribute("aria-current", "true");
  expect(
    screen.getByRole("checkbox", {
      name: "Include file.txt from staged changes",
    }),
  ).not.toBeChecked();
  await act(async () =>
    finish?.({
      kind: "diff",
      value: {
        complete: false,
        files: [],
        generation: "g",
        mode: { kind: "staged" },
        observed_at_ms: 1,
        patch: [...new TextEncoder().encode("Partial patch")],
      },
    }),
  );
  expect(await screen.findByText("Partial patch")).toBeVisible();
  expect(
    screen.getByText(
      "This diff is incomplete. Refresh the repository to try again.",
    ),
  ).toBeVisible();
  expect(requests.some((request) => request.kind === "propose")).toBe(false);
});

it("discards a late working-file preview after switching to History", async () => {
  const { bridge } = fake(true);
  const original = bridge.request;
  let finish: ((payload: Payload) => void) | undefined;
  bridge.request = async (request) =>
    request.kind === "preview"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : original(request);
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  await userEvent.click(screen.getAllByRole("button", { name: "file.txt" })[0]);
  const preview = screen.getByRole("button", { name: "View file contents" });
  await waitFor(() =>
    expect(preview).toHaveAttribute("aria-disabled", "false"),
  );
  await userEvent.click(preview);
  await waitFor(() => expect(finish).toBeDefined());
  await userEvent.click(screen.getByRole("tab", { name: "History" }));
  await act(async () =>
    finish?.({
      kind: "preview",
      value: {
        binary: false,
        bytes: [...new TextEncoder().encode("Late working contents")],
        complete: true,
        fingerprint: "g",
        kind: "text",
        path: { encoding: "utf8", value: "file.txt" },
      },
    }),
  );
  expect(screen.queryByText("Late working contents")).toBeNull();
  expect(screen.getByRole("tabpanel")).toHaveAccessibleName("History");
});
it("restores the Overview zero-day filter after Activity navigation and app remount", async () => {
  const f = fake();
  const original = f.bridge.request;
  f.bridge.request = async (request) => {
    if (request.kind === "load_state" && f.saved.length)
      return { kind: "state", value: f.saved.at(-1)! };
    return original(request);
  };
  const user = userEvent.setup();
  const view = render(<App bridge={f.bridge} />);
  await screen.findByText("No commits in this period.");
  await user.click(screen.getByText("Daily activity counts"));
  await user.click(
    screen.getByRole("checkbox", { name: "Hide days with no commits" }),
  );
  await waitFor(() =>
    expect(f.saved.at(-1)?.overview_hide_zero_days).toBe(true),
  );
  await user.click(screen.getByRole("button", { name: "Workspace Activity" }));
  await screen.findByRole("heading", { name: "Workspace Activity" });
  await user.click(screen.getByRole("button", { name: /Workspace Overview/ }));
  await screen.findByText("No commits in this period.");
  await user.click(screen.getByText("Daily activity counts"));
  expect(
    screen.getByRole("checkbox", { name: "Hide days with no commits" }),
  ).toBeChecked();
  view.unmount();
  render(<App bridge={f.bridge} />);
  await screen.findByText("No commits in this period.");
  await user.click(screen.getByText("Daily activity counts"));
  expect(
    screen.getByRole("checkbox", { name: "Hide days with no commits" }),
  ).toBeChecked();
  await user.click(
    screen.getByRole("checkbox", { name: "Hide days with no commits" }),
  );
  await waitFor(() =>
    expect(f.saved.at(-1)?.overview_hide_zero_days).toBe(false),
  );
});
it("preserves Activity period, calendar day and author when opening a commit in History and returning", async () => {
  const f = fake();
  const original = f.bridge.request;
  const since = Date.UTC(2024, 1, 29) / 1000;
  f.bridge.request = async (request) => {
    if (request.kind === "load_state")
      return {
        kind: "state",
        value: {
          ...initialState,
          destination: "activity",
          activity: {
            ...initialActivityState,
            mode: "heatmap",
            period: "custom",
            selected_day: "2024-02-29",
            author: "Tester",
            since,
            until: since + 86399,
          },
        },
      };
    if (request.kind === "activity")
      return {
        kind: "activity",
        value: {
          items: [
            {
              repository: "r",
              worktree: "parent",
              commit: {
                oid: { format: "sha1", hex: "1".repeat(40) },
                subject: Array.from(
                  new TextEncoder().encode("Activity navigation commit"),
                ),
                author: [],
                committer_time: since + 1,
              },
            },
          ],
          complete: true,
          issues: [],
          observed_at_ms: 1,
        },
      };
    return original(request);
  };
  render(<App bridge={f.bridge} />);
  await screen.findByRole("heading", { name: "Workspace Overview" });
  fireEvent.click(screen.getByRole("button", { name: "Workspace Activity" }));
  fireEvent.click(
    await screen.findByRole("button", { name: /Activity navigation commit/ }),
  );
  await screen.findByRole("tabpanel", { name: "History" });
  fireEvent.click(screen.getByRole("button", { name: "Workspace Activity" }));
  await screen.findByRole("button", { name: /Activity navigation commit/ });
  expect(screen.getByRole("button", { name: "Calendar" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByLabelText("Activity period")).toHaveValue("custom");
  expect(screen.getByLabelText("Activity author")).toHaveValue("Tester");
  expect(
    screen.getByRole("heading", { name: "Commits on February 29, 2024" }),
  ).toBeTruthy();
});

it.each(["repositories", "activity", "bulk_commit", "operations"] as const)(
  "starts on Overview after relaunch from %s and preserves saved workspace data",
  async (destination) => {
    const f = fake();
    const original = f.bridge.request;
    const state: DesktopState = {
      ...initialState,
      destination,
      active_tab: "parent",
      tabs: [
        {
          worktree: "parent",
          view: "history",
          filter: "",
          source: "working_tree",
          scroll: 0,
        },
      ],
      drafts: { parent: "Preserved draft" },
      selected: ["parent"],
      overview_hide_zero_days: true,
      overview_calendar_collapsed: true,
      activity: { ...initialActivityState, author: "Saved author" },
    };
    f.bridge.request = async (request) =>
      request.kind === "load_state"
        ? { kind: "state", value: structuredClone(state) }
        : original(request);
    render(<App bridge={f.bridge} />);
    await screen.findByRole("heading", { name: "Workspace Overview" });
    expect(
      screen.getByRole("heading", { name: "Workspace Overview" }),
    ).not.toHaveFocus();
    expect(
      screen.getByRole("heading", { name: "Workspace Overview" }),
    ).not.toHaveAttribute("tabindex");
    expect(
      screen.getByRole("checkbox", { name: "Select parent" }),
    ).toBeChecked();
    expect(
      f.requests.some(
        (request) =>
          request.kind === "graph" ||
          request.kind === "commit" ||
          request.kind === "batches",
      ),
    ).toBe(false);
    await waitFor(() =>
      expect(f.saved.at(-1)).toMatchObject({
        ...state,
        repository_view: "history",
        destination: "repositories",
        active_tab: null,
        overview_calendar_collapsed: false,
      }),
    );
    await userEvent.click(screen.getAllByRole("button", { name: "parent" })[0]);
    await screen.findByRole("tabpanel", { name: "History" });
  },
);

it("uses the shared workspace page header for Operation results and keeps workspace switching on Overview", async () => {
  const f = fake();
  render(<App bridge={f.bridge} />);
  await screen.findByRole("heading", { name: "Workspace Overview" });
  expect(
    screen.getByRole("button", { name: "Choose workspace" }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "◷ Operation results" }));
  const heading = await screen.findByRole("heading", {
    name: "Operation results",
  });
  const header = heading.closest("header")!;
  expect(header).toHaveClass("activity-header");
  expect(within(header).getByText("Fixture workspace")).toBeVisible();
  expect(within(header).getByRole("button", { name: "Refresh" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Choose workspace" }),
  ).toBeVisible();
  expect(screen.queryByRole("region", { name: "Workspace status" })).toBeNull();
  expect(screen.queryByText("DURABLE CORE RECORDS")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "▦ Overview" }));
  expect(
    await screen.findByRole("button", { name: "Choose workspace" }),
  ).toBeVisible();
});
it("shows inline Overview refresh progress until the local scan completes", async () => {
  const { bridge } = fake();
  render(<App bridge={bridge} />);
  const refresh = await screen.findByRole("button", {
    name: "Refresh workspace",
  });
  await waitFor(() => expect(refresh).toBeEnabled());
  const original = bridge.request;
  let finish!: (payload: Payload) => void;
  bridge.request = (request, owner) =>
    request.kind === "scan"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : original(request, owner);
  fireEvent.click(refresh);
  expect(screen.getByText("Updating workspace…")).toBeVisible();
  expect(screen.getByText("Refreshing workspace activity…")).toBeVisible();
  expect(
    screen.queryByRole("dialog", { name: "Refreshing workspace" }),
  ).toBeNull();
  await waitFor(() => expect(finish).toBeDefined());
  const result = await original({ kind: "scan", workspace: "ws" });
  await act(async () => finish(result));
  await waitFor(() =>
    expect(screen.queryByText("Updating workspace…")).toBeNull(),
  );
});

it("filters file versions without clearing hidden inclusion and clears inclusion across the filter", async () => {
  const { bridge } = fake(true);
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Include file.txt from staged changes",
    }),
  );
  const filter = screen.getByRole("searchbox", { name: "Find a changed file" });
  fireEvent.change(filter, { target: { value: "missing" } });
  expect(screen.getByText(/No matching files/)).toBeVisible();
  expect(screen.getByText(/1 included versions hidden/)).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Review commit… · 1 file" }),
  ).toBeDisabled();
  await userEvent.click(
    screen.getByRole("button", { name: "Clear filename filter" }),
  );
  expect(
    screen.getByRole("checkbox", {
      name: "Include file.txt from staged changes",
    }),
  ).toBeChecked();
  fireEvent.change(filter, { target: { value: "missing" } });
  await userEvent.click(
    screen.getByRole("button", { name: "Clear inclusion" }),
  );
  expect(screen.getByText("0 files included")).toBeVisible();
});

it("blurs immediately for repository refresh, supports cancellation and keeps the draft", async () => {
  const { bridge } = fake(true);
  const original = bridge.request;
  let finish!: (payload: Payload) => void;
  const cancel = vi.spyOn(bridge, "cancel");
  bridge.request = async (request) =>
    request.kind === "refresh"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : original(request);
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
    target: { value: "Keep this draft" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Refresh repository" }));
  expect(
    screen.getByRole("dialog", { name: "Repository operation" }),
  ).toHaveAttribute("open");
  expect(
    within(
      screen.getByRole("dialog", { name: "Repository operation" }),
    ).getByText("Refreshing…"),
  ).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Cancel operation" }),
  );
  expect(cancel).toHaveBeenCalledWith(expect.any(Symbol));
  await act(async () => finish({ kind: "done" }));
  expect(
    screen.queryByRole("dialog", { name: "Repository operation" }),
  ).toBeNull();
  expect(screen.getByRole("textbox", { name: "Commit message" })).toHaveValue(
    "Keep this draft",
  );
});

it("clears only the repository message and preserves inclusion", async () => {
  const { bridge } = fake(true);
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  const included = screen.getByRole("checkbox", {
    name: "Include file.txt from staged changes",
  });
  await userEvent.click(included);
  fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
    target: { value: "Draft" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Clear Commit message" }),
  );
  expect(included).toBeChecked();
  expect(screen.getByRole("textbox", { name: "Commit message" })).toHaveValue(
    "",
  );
  expect(
    screen.getByRole("button", { name: "Review commit… · 1 file" }),
  ).toBeDisabled();
});

it("explains working-file precedence and links a confirmed commit to its exact History entry", async () => {
  const { bridge } = fake(true);
  const original = bridge.request;
  const oid = "a".repeat(40);
  bridge.request = async (request) =>
    request.kind === "execute_reviewed_operation"
      ? {
          kind: "executed",
          value: {
            result: { phase: "complete", published: true, new_head: oid },
          },
        }
      : original(request);
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Include all changed files" }),
  );
  expect(
    screen.getByText(
      /Working-file versions override staged versions for file.txt/,
    ),
  ).toBeVisible();
  fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
    target: { value: "fix: readable result\n\nDetails" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Review commit… · 1 file" }),
  );
  await applyCommitReview();
  expect(await screen.findByText("Commit created.")).toBeVisible();
  expect(
    screen.getByText("Commit created.").closest(".operation-feedback"),
  ).toHaveClass("success");
  expect(screen.getByText("aaaaaaaa")).toBeVisible();
  expect(screen.getByText(/parent · fix: readable result/)).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Open in History" }),
  );
  expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

it.each([
  ["stage", "complete"],
  ["stage", "cancelled_before_publication"],
  ["commit", "complete"],
  ["commit", "cancelled_before_publication"],
] as const)(
  "dismisses the %s %s notification when opening Operation results",
  async (kind, phase) => {
    const { bridge } = fake(true);
    const original = bridge.request;
    bridge.request = async (request) =>
      request.kind === "execute_reviewed_operation" ||
      (request.kind === "propose" && request.request.kind !== "commit")
        ? {
            kind: "executed",
            value: {
              result: {
                phase,
                published: kind === "commit" && phase === "complete",
              },
            },
          }
        : original(request);
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Include file.txt from unstaged changes",
      }),
    );
    if (kind === "commit")
      fireEvent.change(
        screen.getByRole("textbox", { name: "Commit message" }),
        { target: { value: "fix: test result dismissal" } },
      );
    await userEvent.click(
      screen.getByRole("button", {
        name: kind === "stage" ? /^Stage selected/ : "Review commit… · 1 file",
      }),
    );
    if (kind === "commit") await applyCommitReview();
    const dismiss = await screen.findByRole("button", {
      name: "Dismiss result",
    });
    const notice = dismiss.closest(".operation-feedback")!;
    expect(notice).toBeVisible();
    await userEvent.click(
      within(notice as HTMLElement).getByRole("button", {
        name: "View Operation results",
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Operation results" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Dismiss result" })).toBeNull();
    expect(document.querySelector(".operation-feedback")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "parent" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "parent",
    );
    expect(document.querySelector(".operation-feedback")).toBeNull();
  },
);

it("shows each unstaged file’s status before its Stage and Ignore actions", async () => {
  const { bridge } = fake(true);
  const original = bridge.request;
  bridge.request = async (request) => {
    const result = await original(request);
    if (result.kind === "inventory") {
      const status = result.value.entries[0].status!;
      status.changes.push({
        ...status.changes[0],
        path: { encoding: "utf8", value: "new.txt" },
        index: "?",
        worktree: "?",
      });
      status.counts.untracked++;
    }
    return result;
  };
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  for (const [name, status] of [["file.txt", "Modified"], ["new.txt", "Untracked"]]) {
    const stage = screen.getByRole("button", { name: `Stage ${name}` });
    expect(Array.from(stage.parentElement!.children, (child) => child.textContent))
      .toEqual(["", name, status, "Stage", "Ignore"]);
  }
});

it("adds an untracked file to gitignore from its row and refreshes inclusion without staging", async () => {
  const { bridge, requests } = fake(true);
  const original = bridge.request;
  let ignored = false;
  bridge.request = async (request) => {
    if (request.kind === "ignore_untracked") {
      requests.push(request);
      ignored = true;
      const updated = fixtureEntry("parent", "parent");
      updated.status!.changes = [];
      updated.status!.counts = {
        staged: 0,
        unstaged: 0,
        untracked: 0,
        conflicted: 0,
      };
      return { kind: "refreshed", value: updated };
    }
    const response = await original(request);
    if (response.kind === "inventory") {
      const status = response.value.entries[0].status!;
      status.changes = ignored
        ? []
        : [{ ...status.changes[0], index: "?", worktree: "?" }];
      status.counts = {
        staged: 0,
        unstaged: 0,
        untracked: ignored ? 0 : 1,
        conflicted: 0,
      };
    }
    return response;
  };
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Include file.txt from unstaged changes",
    }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Add file.txt to .gitignore" }),
  );
  expect(
    await screen.findByText(
      "Added file.txt to .gitignore. The file remains on disk.",
    ),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Add file.txt to .gitignore" }),
  ).toBeNull();
  expect(screen.getByText("0 files included")).toBeVisible();
  expect(requests).toContainEqual({
    kind: "ignore_untracked",
    workspace: "ws",
    worktree: "parent",
    path: { encoding: "utf8", value: "file.txt" },
  });
  expect(requests.some((request) => request.kind === "propose")).toBe(false);
});
it("reviews a tracked ignore before sending the mutation", async () => {
  const { bridge, requests } = fake(true);
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  const ignore = screen.getByRole("button", {
    name: "Ignore tracked file file.txt",
  });
  await userEvent.click(ignore);
  await userEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }),
  );
  expect(requests.some((r) => r.kind === "ignore_tracked")).toBe(false);
  await userEvent.click(ignore);
  await userEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Stop tracking and ignore",
    }),
  );
  expect(requests).toContainEqual({
    kind: "ignore_tracked",
    generation: "generation",
    workspace: "ws",
    worktree: "parent",
    path: { encoding: "utf8", value: "file.txt" },
  });
});

it("toggles staged and working previews independently without changing commit inclusion", async () => {
  const { bridge } = fake(true);
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  const staged = screen.getByRole("checkbox", {
    name: "Include file.txt from staged changes",
  });
  await userEvent.click(staged);
  const files = screen.getAllByRole("button", { name: "file.txt" });
  const pane = screen.getByLabelText("File changes and contents");
  expect(within(pane).getByText("No file selected")).toBeVisible();
  await userEvent.click(files[0]);
  expect(files[0]).toHaveAttribute("aria-current", "true");
  await userEvent.click(files[1]);
  expect(files[0]).not.toHaveAttribute("aria-current");
  expect(files[1]).toHaveAttribute("aria-current", "true");
  await userEvent.click(files[1]);
  expect(within(pane).getByText("No file selected")).toBeVisible();
  expect(
    screen.queryByRole("group", { name: "File inspection view" }),
  ).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Copy filename file.txt" }),
  ).toBeNull();
  expect(staged).toBeChecked();
  await userEvent.click(files[0]);
  await userEvent.click(files[0]);
  expect(within(pane).getByText("No file selected")).toBeVisible();
  expect(staged).toBeChecked();
});

it.each(["diff", "preview"] as const)(
  "does not restore a %s that finishes after its file is toggled off",
  async (kind) => {
    const { bridge } = fake(true);
    const original = bridge.request;
    let finish: ((payload: Payload) => void) | undefined;
    bridge.request = async (request) =>
      request.kind === kind
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : original(request);
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    const file = screen.getAllByRole("button", { name: "file.txt" })[0];
    await userEvent.click(file);
    if (kind === "preview") {
      const contents = screen.getByRole("button", {
        name: "View file contents",
      });
      await waitFor(() =>
        expect(contents).toHaveAttribute("aria-disabled", "false"),
      );
      await userEvent.click(contents);
    }
    await waitFor(() => expect(finish).toBeDefined());
    await userEvent.click(file);
    expect(screen.getByText("No file selected")).toBeVisible();
    await act(async () =>
      finish?.(
        kind === "diff"
          ? {
              kind: "diff",
              value: {
                complete: true,
                files: [],
                generation: "g",
                mode: { kind: "staged" },
                observed_at_ms: 1,
                patch: [...new TextEncoder().encode("Late file data")],
              },
            }
          : {
              kind: "preview",
              value: {
                binary: false,
                bytes: [...new TextEncoder().encode("Late file data")],
                complete: true,
                fingerprint: "g",
                kind: "text",
                path: { encoding: "utf8", value: "file.txt" },
              },
            },
      ),
    );
    expect(screen.queryByText("Late file data")).toBeNull();
    expect(screen.getByText("No file selected")).toBeVisible();
    expect(screen.getByLabelText("File changes and contents")).toHaveAttribute(
      "aria-busy",
      "false",
    );
  },
);

it.each([false, true])(
  "inspects and toggles an ignored file in the middle pane (binary: %s)",
  async (binary) => {
    const { bridge, requests } = fake(true);
    const original = bridge.request;
    bridge.request = async (request) => {
      if (request.kind === "ignored_files")
        return {
          kind: "ignored_files",
          value: {
            paths: [{ encoding: "utf8", value: "local.log" }],
            complete: true,
            next: null,
          },
        };
      if (
        request.kind === "preview" &&
        request.path.encoding === "utf8" &&
        request.path.value === "local.log"
      ) {
        requests.push(request);
        return {
          kind: "preview",
          value: {
            path: request.path,
            binary,
            bytes: binary
              ? [0]
              : [...new TextEncoder().encode("Ignored file contents")],
            fingerprint: "ignored",
            kind: "regular",
            complete: true,
          },
        };
      }
      return original(request);
    };
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByText("Ignored files", { selector: "summary" }),
    );
    const ignored = await screen.findByRole("button", {
      name: "Inspect ignored file local.log",
    });
    await userEvent.click(ignored);
    expect(
      await screen.findByText(
        binary
          ? "Binary file — text preview unavailable."
          : "Ignored file contents",
      ),
    ).toBeVisible();
    expect(ignored).toHaveAttribute("aria-current", "true");
    expect(
      screen.getByRole("button", { name: "Copy filename local.log" }),
    ).toBeVisible();
    expect(screen.getByText("0 files included")).toBeVisible();
    expect(
      requests.some(
        (request) =>
          request.kind === "diff" &&
          request.path?.encoding === "utf8" &&
          request.path.value === "local.log",
      ),
    ).toBe(false);
    await userEvent.click(ignored);
    expect(screen.getByText("No file selected")).toBeVisible();
    await userEvent.click(
      screen.getAllByRole("button", { name: "file.txt" })[0],
    );
    expect(ignored).not.toHaveAttribute("aria-current");
    expect(
      requests.some(
        (request) =>
          request.kind === "unignore_path" || request.kind === "propose",
      ),
    ).toBe(false);
  },
);

it.each([false, true])(
  "unstages only its staged row, including rename endpoints (rename: %s)",
  async (rename) => {
    const { bridge, requests } = fake(true);
    const original = bridge.request;
    bridge.request = async (request) => {
      const response = await original(request);
      if (response.kind === "inventory") {
        const status = response.value.entries[0].status!;
        const change = status.changes[0];
        if (rename) {
          change.index = "R";
          change.original_path = { encoding: "utf8", value: "old.txt" };
        }
        status.changes.push({
          ...change,
          path: { encoding: "utf8", value: "other.txt" },
          original_path: null,
          index: "M",
          worktree: ".",
        });
      }
      return response;
    };
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Include other.txt from staged changes",
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Unstage file.txt" }),
    );
    await waitFor(() =>
      expect(requests).toContainEqual(
        expect.objectContaining({
          kind: "propose",
          request: expect.objectContaining({ kind: "unstage" }),
        }),
      ),
    );
    const request = requests.find((r) => r.kind === "propose");
    expect(request).toMatchObject({
      kind: "propose",
      workspace: "ws",
      worktree: "parent",
      request: {
        kind: "unstage",
        paths: rename
          ? [
              { encoding: "utf8", value: "old.txt" },
              { encoding: "utf8", value: "file.txt" },
            ]
          : [{ encoding: "utf8", value: "file.txt" }],
      },
    });
    expect(
      screen.getByRole("checkbox", {
        name: "Include other.txt from staged changes",
      }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", {
        name: "Include file.txt from unstaged changes",
      }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", {
        name: "Include file.txt from staged changes",
      }),
    ).not.toBeChecked();
  },
);

it.each([false, true])(
  "stages only its working row, including rename endpoints (rename: %s)",
  async (rename) => {
    const { bridge, requests } = fake(true);
    const original = bridge.request;
    bridge.request = async (request) => {
      const response = await original(request);
      if (response.kind === "inventory") {
        const status = response.value.entries[0].status!;
        const change = status.changes[0];
        if (rename) {
          change.worktree = "R";
          change.original_path = { encoding: "utf8", value: "old.txt" };
        }
        status.changes.push({
          ...change,
          path: { encoding: "utf8", value: "other.txt" },
          original_path: null,
          index: ".",
          worktree: "M",
        });
      }
      return response;
    };
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Include other.txt from unstaged changes",
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Stage file.txt" }),
    );
    await waitFor(() =>
      expect(requests).toContainEqual(
        expect.objectContaining({
          kind: "propose",
          request: expect.objectContaining({ kind: "stage" }),
        }),
      ),
    );
    const request = requests.find((r) => r.kind === "propose");
    expect(request).toMatchObject({
      kind: "propose",
      workspace: "ws",
      worktree: "parent",
      request: {
        kind: "stage",
        paths: rename
          ? [
              { encoding: "utf8", value: "old.txt" },
              { encoding: "utf8", value: "file.txt" },
            ]
          : [{ encoding: "utf8", value: "file.txt" }],
      },
    });
    expect(
      screen.getByRole("checkbox", {
        name: "Include other.txt from unstaged changes",
      }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", {
        name: "Include file.txt from unstaged changes",
      }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", {
        name: "Include file.txt from staged changes",
      }),
    ).not.toBeChecked();
  },
);

it.each(["complete", "cancelled_before_publication", "blocked"])(
  "clears inspection and inclusion only after a completed commit (%s)",
  async (phase) => {
    const { bridge, saved } = fake(true);
    const original = bridge.request;
    bridge.request = async (request) =>
      request.kind === "execute_reviewed_operation"
        ? {
            kind: "executed",
            value: { result: { phase, published: phase === "complete" } },
          }
        : original(request);
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    const file = screen.getAllByRole("button", { name: "file.txt" })[0];
    await userEvent.click(file);
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Include all changed files" }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
      target: { value: "Commit selected content" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Review commit… · 1 file" }),
    );
    await applyCommitReview();
    if (phase === "complete") {
      expect(await screen.findByText("Commit created.")).toBeVisible();
      expect(screen.getByText("No file selected")).toBeVisible();
      expect(
        screen.queryByRole("group", { name: "File inspection view" }),
      ).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Copy filename file.txt" }),
      ).toBeNull();
      expect(
        screen.getByRole("checkbox", { name: "Include all changed files" }),
      ).not.toBeChecked();
      expect(
        screen.getByRole("checkbox", {
          name: "Include file.txt from staged changes",
        }),
      ).not.toBeChecked();
      expect(
        screen.getByRole("checkbox", {
          name: "Include file.txt from unstaged changes",
        }),
      ).not.toBeChecked();
      expect(file).not.toHaveAttribute("aria-current");
      expect(
        screen.getByRole("textbox", { name: "Commit message" }),
      ).toHaveValue("");
      await waitFor(() =>
        expect(
          saved.at(-1)?.tabs.find((tab) => tab.worktree === "parent")?.path,
        ).toBeNull(),
      );
    } else {
      if (phase === "blocked")
        expect(
          await screen.findByText(
            /Error: Could not create the commit\. No commit was created\./,
          ),
        ).toBeVisible();
      else await screen.findByText("Commit cancelled. No commit was created.");
      expect(file).toHaveAttribute("aria-current", "true");
      expect(
        screen.getByRole("checkbox", { name: "Include all changed files" }),
      ).toBeChecked();
      expect(
        screen.getByRole("textbox", { name: "Commit message" }),
      ).toHaveValue("Commit selected content");
    }
  },
);

it.each(["cancelled_before_publication", "blocked"])(
  "refreshes before a fresh review and never loops automatically (retry: %s)",
  async (retryPhase) => {
    const { bridge, requests } = fake(true);
    const original = bridge.request;
    let attempts = 0;
    let finishRefresh: ((payload: Payload) => void) | undefined;
    bridge.request = async (request) => {
      if (request.kind === "execute_reviewed_operation") {
        requests.push(request);
        attempts++;
        return {
          kind: "executed",
          value: {
            result: {
              phase: attempts === 1 ? "blocked" : retryPhase,
              published: false,
              reason: "StaleReview: Selected working content changed",
            },
          },
        };
      }
      if (request.kind === "refresh") {
        requests.push(request);
        return new Promise((resolve) => {
          finishRefresh = resolve;
        });
      }
      return original(request);
    };
    render(<App bridge={bridge} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Include file.txt from unstaged changes",
      }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
      target: { value: "Original message" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Review commit… · 1 file" }),
    );
    await applyCommitReview();
    expect(await screen.findByText("File changed since review")).toBeVisible();
    expect(
      screen.getByText(/A selected file changed while you were reviewing it/),
    ).toBeVisible();
    expect(screen.queryByText(/StaleReview:/)).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
      target: { value: "Updated message" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Refresh and review again" }),
    );
    expect(await screen.findByText("Refreshing repository…")).toBeVisible();
    expect(attempts).toBe(1);
    const updated = fixtureEntry("parent", "parent");
    updated.status!.changes.push({
      ...updated.status!.changes[0],
      path: { encoding: "utf8", value: "unrelated.txt" },
    });
    await act(async () =>
      finishRefresh?.({ kind: "refreshed", value: updated }),
    );
    expect(
      await screen.findByText(
        /Repository refreshed. Inspect the updated file contents/,
      ),
    ).toBeVisible();
    expect(attempts).toBe(1);
    await userEvent.click(
      screen.getByRole("button", { name: "Review commit… · 1 file" }),
    );
    await applyCommitReview();
    await waitFor(() => expect(attempts).toBe(2));
    const proposals = requests.filter((r) => r.kind === "propose");
    expect(proposals[1]).toMatchObject({
      request: {
        kind: "commit",
        message: "Updated message",
        selected: [
          {
            path: { encoding: "utf8", value: "file.txt" },
            source: "working_tree",
          },
        ],
      },
    });
    if (retryPhase === "blocked")
      expect(
        await screen.findByRole("button", { name: "Refresh and review again" }),
      ).toBeVisible();
    else
      expect(
        await screen.findByText("Commit cancelled. No commit was created."),
      ).toBeVisible();
    expect(attempts).toBe(2);
    expect(
      requests.filter((r) => r.kind === "execute_reviewed_operation"),
    ).toHaveLength(2);
  },
);

it("does not retry a commit when refresh finds its selected file is no longer changed", async () => {
  const { bridge, requests } = fake(true);
  const original = bridge.request;
  bridge.request = async (request) => {
    if (request.kind === "execute_reviewed_operation") {
      requests.push(request);
      return {
        kind: "executed",
        value: {
          result: {
            phase: "blocked",
            published: false,
            reason: "StaleReview: Selected working content changed",
          },
        },
      };
    }
    if (request.kind === "refresh") {
      const updated = fixtureEntry("parent", "parent");
      updated.status!.changes = [];
      return { kind: "refreshed", value: updated };
    }
    return original(request);
  };
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Include file.txt from unstaged changes",
    }),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Commit message" }), {
    target: { value: "Keep my draft" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Review commit… · 1 file" }),
  );
  await applyCommitReview();
  await userEvent.click(
    await screen.findByRole("button", { name: "Refresh and review again" }),
  );
  expect(
    await screen.findByText(
      /The selected files or their staged\/working versions are no longer available/,
    ),
  ).toBeVisible();
  expect(requests.filter((r) => r.kind === "propose")).toHaveLength(1);
  expect(screen.getByRole("textbox", { name: "Commit message" })).toHaveValue(
    "Keep my draft",
  );
});

it("keeps the selected repository view when opening and switching repositories", async () => {
  const { bridge, saved } = fake();
  render(<App bridge={bridge} />);
  await userEvent.click(await screen.findByRole("button", { name: "parent" }));
  await userEvent.click(screen.getByRole("tab", { name: "Remotes" }));
  await userEvent.click(
    within(document.querySelector(".repo-navigation") as HTMLElement).getByRole(
      "button",
      { name: /^child/ },
    ),
  );
  expect(screen.getByRole("tab", { name: "Remotes" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await userEvent.click(screen.getByRole("tab", { name: "History" }));
  const tabs = screen.getByRole("navigation", { name: "Open tabs" });
  await userEvent.click(within(tabs).getByRole("button", { name: "parent" }));
  expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await userEvent.click(screen.getByRole("tab", { name: /^Changes/ }));
  await userEvent.click(within(tabs).getByRole("button", { name: "child" }));
  expect(screen.getByRole("tab", { name: /^Changes/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await waitFor(() => expect(saved.at(-1)?.repository_view).toBe("changes"));
  expect(saved.at(-1)?.tabs.every((tab) => tab.view === "changes")).toBe(true);
});

it("opens authentication for the failing repository's configured upstream from its sync pill", async () => {
  const f = fake(true);
  const original = f.bridge.request;
  const entry = fixtureEntry("child", "parent/child");
  entry.status!.remotes = ["origin", "team"];
  entry.status!.tracking = {
    reference: "refs/remotes/team/main",
    comparison: "local_tracking_refs_only",
  };
  f.bridge.request = async (request): Promise<Payload> => {
    if (request.kind === "inventory" || request.kind === "scan")
      return {
        kind: "inventory",
        value: {
          entries: [fixtureEntry("parent", "parent"), entry],
          monitor: { running: true, epoch: 1, watched: 2, degraded: null },
        },
      };
    if (request.kind === "check_upstream")
      throw new Error(
        "unsupported_repository_state: SSH requires an explicit host-selected known-hosts file, public identity and agent socket",
      );
    if (request.kind === "remotes") {
      expect(request.worktree).toBe("child");
      return {
        kind: "remotes",
        value: {
          branch: "refs/heads/main",
          upstream_remote: "team",
          upstream_ref: "refs/heads/main",
          config_digest: "d",
          generation: "g",
          observed_at_ms: 1,
          credential_helper_configured: false,
          ssh_command_configured: false,
          proxy_configured: false,
          tls_verification_disabled: false,
          issues: [],
          remotes: ["origin", "team"].map((name) => ({
            name,
            fetch: [],
            push: [],
            origins: [],
            fetch_refspec_count: 0,
            push_refspec_count: 0,
            issues: [],
          })),
        },
      };
    }
    return original(request);
  };
  render(<App bridge={f.bridge} />);
  const pill = { name: "SSH profile required · Configure authentication" };
  await userEvent.click(await screen.findByRole("button", pill));
  const heading = await screen.findByRole("heading", {
    name: "Authentication · team",
  });
  expect(heading).toHaveFocus();
  await userEvent.click(
    screen.getByRole("button", { name: "Done configuring authentication" }),
  );
  await userEvent.click(
    within(
      screen.getByRole("region", { name: "Connection summary" }),
    ).getByRole("button", pill),
  );
  expect(
    await screen.findByRole("heading", { name: "Authentication · team" }),
  ).toHaveFocus();
});

it("checks upstreams at startup and refresh, retains dated success, and persists explicit failures", async () => {
  const f = fake(true);
  const original = f.bridge.request;
  const entry = fixtureEntry("parent", "parent");
  entry.status!.remotes = ["origin"];
  entry.status!.tracking = {
    reference: "refs/remotes/origin/main",
    oid: null,
    ahead: 0,
    behind: 0,
    comparison: "local_tracking_refs_only",
    fetch_freshness: null,
  };
  const previous = {
    upstream_tip: "a".repeat(40),
    ahead: 0,
    behind: 1,
    observed_at_ms: 1000,
    incoming: ["aaaaaaa Previous incoming"],
    outgoing: [],
  };
  let finish: (payload: Payload) => void = () => {};
  let checks = 0;
  f.bridge.request = async (request): Promise<Payload> => {
    if (request.kind === "load_state")
      return {
        kind: "state",
        value: {
          ...initialState,
          upstream_checks: {
            parent: {
              generation: "generation",
              checked: 1000,
              error: null,
              comparison: previous,
            },
          },
        },
      };
    if (request.kind === "inventory" || request.kind === "scan")
      return {
        kind: "inventory",
        value: {
          entries: [entry, fixtureEntry("child", "child")],
          monitor: { running: true, epoch: 1, watched: 2, degraded: null },
        },
      };
    if (request.kind === "check_upstream") {
      expect(request.worktree).toBe("parent");
      checks++;
      if (checks === 1)
        return new Promise<Payload>((resolve) => {
          finish = resolve;
        });
      throw new Error("SSH host configuration is incomplete");
    }
    return original(request);
  };
  render(<App bridge={f.bridge} />);
  expect(await screen.findByText("Checking upstream…")).toBeVisible();
  expect(
    screen.getByText(/Last successful check: 0 ahead · 1 behind/),
  ).toBeVisible();
  expect(screen.queryByText("✓ Matches local tracking ref")).toBeNull();
  await waitFor(() => expect(checks).toBe(1));
  expect(document.querySelector(".sync-spinner")).toBeVisible();
  await act(async () =>
    finish({
      kind: "upstream_comparison",
      value: { ...previous, behind: 3, observed_at_ms: 2000 },
    }),
  );
  expect(await screen.findByText("↓ Behind 3")).toBeVisible();
  expect(screen.getByText("Review 3 incoming commits")).toBeVisible();
  await waitFor(() =>
    expect(f.saved.at(-1)?.upstream_checks?.parent.comparison?.behind).toBe(3),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Refresh workspace" }),
  );
  expect(await screen.findByText("? Upstream check failed")).toBeVisible();
  expect(
    screen.getByText(/Last successful check: 0 ahead · 3 behind/),
  ).toBeVisible();
  expect(screen.queryByText("Review 3 incoming commits")).toBeNull();
  await waitFor(() =>
    expect(f.saved.at(-1)?.upstream_checks?.parent.error).toContain(
      "SSH host configuration",
    ),
  );
  expect(
    f.saved.at(-1)?.upstream_checks?.parent.comparison?.observed_at_ms,
  ).toBe(2000);
  expect(checks).toBe(2);
  expect(
    f.requests.some((request) =>
      ["review_pull", "execute_reviewed_operation"].includes(request.kind),
    ),
  ).toBe(false);
});

it.each([false, true])(
  "shares checked sync state with the repository and visibly prepares update reviews (failure=%s)",
  async (preparationFails) => {
    const f = fake(true);
    const original = f.bridge.request;
    const entry = fixtureEntry("parent", "parent");
    const target = { hex: "a".repeat(40), format: "sha1" as const };
    entry.status!.remotes = ["origin"];
    entry.status!.changes = [];
    entry.status!.counts = {
      staged: 0,
      unstaged: 0,
      untracked: 0,
      conflicted: 0,
    };
    entry.status!.tracking = {
      reference: "refs/remotes/origin/main",
      oid: { hex: "b".repeat(40), format: "sha1" },
      ahead: 0,
      behind: 0,
      comparison: "local_tracking_refs_only",
      fetch_freshness: null,
    };
    const operations: Request[] = [];
    f.bridge.request = async (request): Promise<Payload> => {
      if (request.kind === "inventory" || request.kind === "scan")
        return {
          kind: "inventory",
          value: {
            entries: [entry],
            monitor: { running: true, epoch: 1, watched: 1, degraded: null },
          },
        };
      if (request.kind === "check_upstream")
        return {
          kind: "upstream_comparison",
          value: {
            upstream_tip: target.hex,
            ahead: 0,
            behind: 3,
            observed_at_ms: 2000,
            incoming: ["aaaaaaa Update README"],
            outgoing: [],
          },
        };
      if (request.kind === "fetch_captures")
        return {
          kind: "fetch_captures",
          value: {
            items: [
              {
                plan: {
                  id: "capture",
                  observation_id: "observed",
                  expected_oid: target,
                  workspace: "ws",
                  worktree: "parent",
                  metadata: entry.metadata,
                  remote: "origin",
                  reference: "refs/heads/main",
                  destination: "https://example.invalid/repo.git",
                  transport: "https",
                  config_digest: "digest",
                  generation: "generation",
                  created_at_ms: 2000,
                  tools: [],
                  local_target: null,
                  local_binding: null,
                },
                phase: "complete",
                artifact: {
                  bundle_digest: "digest",
                  bundle_bytes: 10,
                  object_count: 3,
                  object_bytes: 10,
                },
                captured_at_ms: 2000,
                issue: null,
              },
            ],
            next: null,
          },
        };
      if (
        request.kind === "review_fetch_import" ||
        request.kind === "review_pull"
      ) {
        operations.push(request);
        if (preparationFails)
          throw new Error(
            "Download checksum changed. Refresh and review again.",
          );
        return {
          kind: "review",
          value: {
            id: request.kind,
            epoch: 1,
            title:
              request.kind === "review_pull"
                ? "Review Pull"
                : "Review downloaded updates",
            summary:
              "Review this exact update. Working files only change after the separate pull confirmation.",
            content: "Technical binding",
            operation:
              request.kind === "review_pull" ? "pull" : "import_branch",
            expires_at_ms: Date.now() + 60000,
          },
        };
      }
      if (request.kind === "execute_reviewed_operation") {
        operations.push(request);
        expect(request.operation).toBe("import_branch");
        return { kind: "executed", value: { result: { phase: "complete" } } };
      }
      return original(request);
    };
    render(<App bridge={f.bridge} />);
    await screen.findByText("↓ Behind 3");
    await userEvent.click(
      await screen.findByRole("button", { name: "parent" }),
    );
    const sync = await screen.findByRole("region", {
      name: "Repository sync status",
    });
    expect(within(sync).getByText("↓ Behind 3")).toBeVisible();
    expect(
      within(sync).getByText(
        "Your main branch is missing 3 commits from origin/main.",
      ),
    ).toBeVisible();
    await userEvent.click(
      within(sync).getByRole("button", { name: "Review fast-forward pull…" }),
    );
    if (preparationFails) {
      expect(await within(sync).findByRole("alert")).toHaveTextContent(
        "Download checksum changed",
      );
      expect(
        operations.some(
          (request) => request.kind === "execute_reviewed_operation",
        ),
      ).toBe(false);
      return;
    }
    const imported = await screen.findByRole("dialog", {
      name: "Review downloaded updates",
    });
    expect(
      operations.some(
        (request) => request.kind === "execute_reviewed_operation",
      ),
    ).toBe(false);
    await userEvent.click(
      within(imported).getByRole("button", { name: "Import captured branch" }),
    );
    const pull = await screen.findByRole("dialog", { name: "Review Pull" });
    expect(operations).toContainEqual({
      kind: "review_pull",
      workspace: "ws",
      worktree: "parent",
      expected_target: target.hex,
    });
    expect(
      operations.filter(
        (request) => request.kind === "execute_reviewed_operation",
      ),
    ).toHaveLength(1);
    await userEvent.click(
      within(pull).getByRole("button", { name: "Cancel review" }),
    );
    expect(await within(sync).findByRole("status")).toHaveTextContent(
      "Pull review cancelled",
    );
    expect(
      operations.some(
        (request) =>
          request.kind === "execute_reviewed_operation" &&
          request.operation === "pull",
      ),
    ).toBe(false);
  },
);
