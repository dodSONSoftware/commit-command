import userEvent from "@testing-library/user-event";
import { useState } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  act as reactAct,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import fencedDrafts from "./__fixtures__/bulk-ai-fenced-drafts.json";
import { BulkCommit } from "./BulkCommit";
import { initialBulkComposer } from "../stores/model";
import type { Bridge, BulkProgress, Payload } from "../services/bridge";
import type {
  BatchView,
  BulkComposerState,
  StoredWorktree,
} from "../services/response.generated";
import { fixtureEntry } from "../testdata";
afterEach(cleanup);
const run = (action: () => Promise<void>) => action();
const file = { encoding: "utf8" as const, value: "file.txt" };
const view = (phase: BatchView["record"]["phase"] = "complete"): BatchView => ({
  record: {
    version: 1,
    id: "batch-1",
    workspace: "ws",
    created_at_ms: 1,
    phase,
    items: [
      {
        worktree: "a",
        path: { encoding: "utf8", value: "/alpha" },
        operation: "one",
        dependencies: [],
      },
      {
        worktree: "b",
        path: { encoding: "utf8", value: "/beta" },
        operation: "two",
        dependencies: [],
      },
    ],
  },
  outcomes: [
    {
      operation_id: "one",
      phase: "complete",
      published: true,
      index_reconciled: true,
      post_processing: [],
    },
    {
      operation_id: "two",
      phase: "complete",
      published: true,
      index_reconciled: true,
      post_processing: [],
    },
  ],
});
function setup({
  selected = ["a", "b"],
  entries = [
    fixtureEntry("a", "alpha"),
    fixtureEntry("b", "beta"),
    fixtureEntry("c", "gamma"),
  ],
  enabled = true,
  initialComposer = initialBulkComposer,
  initialDrafts = { b: "Saved repository draft" },
  onRefresh,
}: {
  selected?: string[];
  entries?: StoredWorktree[];
  enabled?: boolean;
  initialComposer?: BulkComposerState;
  initialDrafts?: Record<string, string>;
  onRefresh?: () => Promise<void>;
} = {}) {
  let batches: BatchView[] = [];
  let progress: ((event: BulkProgress) => void) | undefined;
  const request = vi.fn<Bridge["request"]>(async (r) => {
    if (r.kind === "batches")
      return { kind: "batches", value: { items: batches, next: null } };
    if (r.kind === "cancel_reviewed_operation") return { kind: "done" };
    if (r.kind === "execute_reviewed_operation") {
      batches = [view()];
      return { kind: "executed", value: { result: batches[0] } };
    }
    if (r.kind === "review_batch")
      return {
        kind: "review",
        value: {
          id: "review",
          epoch: 1,
          expires_at_ms: Date.now() + 60000,
          operation: "bulk_commit",
          title: "Review bulk commit",
          summary: "",
          content: "Exact Core plan",
          bulk: {
            id: "batch-1",
            executable: true,
            items: r.selections.map((s) => ({
              worktree: s.worktree,
              path: {
                encoding: "utf8",
                value: `/${s.worktree === "a" ? "alpha" : "beta"}`,
              },
              branch: "main",
              message: s.message,
              selected: [
                {
                  path: file,
                  source: s.mode === "index_only" ? "index" : "working_tree",
                },
              ],
              hooks: s.hooks,
              signing: s.signing,
              dependencies: [],
            })),
          },
        },
      };
    throw new Error("Unexpected request");
  });
  const bridge: Bridge = {
    epoch: 1,
    request,
    capabilities: async () => ({ writes_enabled: enabled }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: vi.fn(async () => {}),
    repositoryPathAction: vi.fn(async () => {}),
    onBulkProgress: async (callback) => {
      progress = callback;
      return () => {
        progress = undefined;
      };
    },
  };
  const setSelected = vi.fn();
  const setDraft = vi.fn();
  const onRecovery = vi.fn();
  const onOpenChanges = vi.fn();
  const composers: BulkComposerState[] = [];
  function Harness() {
    const [selection, select] = useState(selected);
    const [drafts, saveDraft] = useState(initialDrafts);
    const [composer, save] = useState(initialComposer);
    return (
      <BulkCommit
        bridge={bridge}
        workspace="ws"
        entries={entries}
        selected={selection}
        drafts={drafts}
        composer={composer}
        setComposer={(change) =>
          save((current) => {
            const next =
              typeof change === "function" ? change(current) : change;
            composers.push(next);
            return next;
          })
        }
        setDraft={(id, text) => {
          setDraft(id, text);
          saveDraft((current) => ({ ...current, [id]: text }));
        }}
        setSelected={(ids) => {
          setSelected(ids);
          select(ids);
        }}
        enabled={enabled}
        busy={false}
        act={run}
        onRefresh={onRefresh}
        onRecovery={onRecovery}
        onOpenChanges={onOpenChanges}
      />
    );
  }
  const rendered = render(<Harness />);
  return {
    request,
    bridge,
    setSelected,
    setDraft,
    onRecovery,
    onOpenChanges,
    composers,
    rendered,
    emit: (event: BulkProgress) => progress?.(event),
    setBatches: (next: BatchView[]) => {
      batches = next;
    },
  };
}
const shared = (text = "Shared message") => {
  const summary = document.querySelector(
    ".bulk-shared-message",
  ) as HTMLDetailsElement;
  summary.open = true;
  const toggle = screen.getByRole("checkbox", {
    name: "Enable shared commit message",
  });
  if (!(toggle as HTMLInputElement).checked) fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText("Shared commit message"), {
    target: { value: text },
  });
};
const review = () =>
  fireEvent.click(
    screen.getByRole("button", { name: /^Review \d+ repositor/ }),
  );
it("starts with selection, synchronizes chooser changes, and supports removal without leaving Bulk Commit", async () => {
  const f = setup({ selected: [] });
  expect(screen.queryByLabelText("Shared commit message")).toBeNull();
  const dialog = screen.getByRole("region", {
    name: "Choose repositories to commit",
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Select alpha" }));
  expect(f.setSelected).toHaveBeenLastCalledWith(["a"]);
  expect(screen.getByLabelText("Shared commit message")).toBeTruthy();
  fireEvent.click(within(dialog).getByRole("button", { name: "Select alpha" }));
  expect(f.setSelected).toHaveBeenLastCalledWith([]);
});
it("opens the named repository from either title without changing selection", async () => {
  const f = setup({ selected: ["a", "b"] });
  for (const [name, id] of [
    ["alpha", "a"],
    ["beta", "b"],
  ]) {
    const titles = screen.getAllByRole("button", { name });
    expect(titles).toHaveLength(2);
    for (const title of titles) {
      fireEvent.click(title);
      expect(f.onOpenChanges).toHaveBeenLastCalledWith(id);
    }
  }
  expect(f.setSelected).not.toHaveBeenCalled();
});
it("explains conflicts, missing status, no changes and missing messages before review", async () => {
  const conflict = fixtureEntry("a", "alpha");
  conflict.status!.changes[0].conflict = true;
  const missing = fixtureEntry("b", "beta");
  missing.status = null;
  const clean = fixtureEntry("c", "gamma");
  clean.status!.changes = [];
  const f = setup({
    selected: ["a", "b", "c"],
    entries: [conflict, missing, clean],
  });
  expect(
    screen.getByRole("button", { name: "Review 3 repositories" }),
  ).toHaveClass("warning-shine");
  review();
  expect(document.activeElement).toHaveAccessibleName("Resolve conflicts for alpha");
  expect(screen.getAllByText("Conflicts").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Unavailable")[0]).toBeTruthy();
  expect(screen.getAllByText("No eligible changes")[0]).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open alpha Changes" }));
  expect(f.onOpenChanges).toHaveBeenCalledWith("a");
  expect(f.request.mock.calls.some(([r]) => r.kind === "review_batch")).toBe(
    false,
  );
});
it("appends the shared overview to local messages without replacing drafts", async () => {
  const f = setup();
  shared();
  expect(screen.getByLabelText("Repository message · beta")).toHaveValue(
    "Saved repository draft",
  );
  review();
  await screen.findByRole("dialog", { name: "Review bulk commit" });
  expect(f.request).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: "review_batch",
      selections: [
        expect.objectContaining({ worktree: "a", message: "Shared message" }),
        expect.objectContaining({
          worktree: "b",
          message: "Saved repository draft\n\nGlobal\nShared message\n",
        }),
      ],
    }),
  );
  expect(f.setDraft).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancel review" }));
});

it("includes staged content and exact path exclusions in the reviewed request", async () => {
  const entry = fixtureEntry("a", "alpha");
  entry.status!.changes.push({
    ...entry.status!.changes[0],
    path: { encoding: "utf8", value: "second.txt" },
  });
  const f = setup({ selected: ["a"], entries: [entry] });
  shared();
  expect(
    screen.getByRole("button", { name: "Review 1 repository" }),
  ).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Content · alpha"), {
    target: { value: "index_only" },
  });
  fireEvent.click(screen.getByText("Included files · alpha · 2 of 2"));
  fireEvent.click(screen.getByRole("checkbox", { name: /^Include file.txt/ }));
  expect(screen.getByText("Included files · alpha · 1 of 2")).toBeTruthy();
  review();
  await screen.findByRole("dialog", { name: "Review bulk commit" });
  expect(f.request).toHaveBeenCalledWith({
    kind: "review_batch",
    workspace: "ws",
    selections: [
      {
        worktree: "a",
        message: "Shared message",
        mode: "index_only",
        excluded: [file],
        hooks: "execute",
        signing: "configured",
      },
    ],
  });
});
it("keeps advanced options collapsed and exact unmatched exclusions removable", async () => {
  const f = setup({ selected: ["a"] });
  shared();
  fireEvent.click(screen.getByText("Commit options · alpha"));
  fireEvent.change(screen.getByLabelText("Hooks · alpha"), {
    target: { value: "bypass_all" },
  });
  fireEvent.click(screen.getByText("Manage exact path exclusions · alpha"));
  fireEvent.change(screen.getByLabelText("Additional exclusion · alpha"), {
    target: { value: " modules/child " },
  });
  fireEvent.keyDown(screen.getByLabelText("Additional exclusion · alpha"), {
    key: "Enter",
  });
  expect(f.request.mock.calls.some(([r]) => r.kind === "review_batch")).toBe(
    false,
  );
  expect(f.composers.at(-1)?.configurations.a.excluded).toEqual([
    { encoding: "utf8", value: " modules/child " },
  ]);
  fireEvent.click(
    screen.getByRole("button", { name: /Remove exclusion .*modules\/child/ }),
  );
  expect(f.composers.at(-1)?.configurations.a.excluded).toEqual([]);
  expect(
    screen.getByText("Commit options · alpha · Overrides active"),
  ).toBeTruthy();
});
it.each([false, true])(
  "blocks execution when the authoritative review is missing or blocked (blocked=%s)",
  async (blocked) => {
    const f = setup();
    const original = f.request.getMockImplementation()!;
    f.request.mockImplementation(async (r) => {
      const data = await original(r);
      if (data.kind === "review") {
        if (blocked) {
          data.value.bulk!.executable = false;
          data.value.bulk!.items[0].issue = {
            kind: "invalid_request",
            message: "Fresh status has conflicts",
          };
        } else delete data.value.bulk;
      }
      return data;
    });
    shared();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /^Review 2 repositories$/ }),
      ).toBeEnabled(),
    );
    review();
    await screen.findByRole("dialog", { name: "Review bulk commit" });
    expect(
      screen.getByRole("button", { name: /Commit changes in/ }),
    ).toBeDisabled();
    expect(
      f.request.mock.calls.some(
        ([r]) => r.kind === "execute_reviewed_operation",
      ),
    ).toBe(false);
  },
);
it("shows structured Core content before enabling the exact execution action", async () => {
  const f = setup();
  shared();
  review();
  const dialog = await screen.findByRole("dialog", {
    name: "Review bulk commit",
  });
  expect(
    within(dialog).getByRole("region", { name: "Reviewed repositories" }),
  ).toBeTruthy();
  expect(
    within(dialog).getByText(
      /Saved repository draft\s+Global\s+Shared message/,
    ),
  ).toBeTruthy();
  fireEvent.click(within(dialog).getByText("Exact technical review"));
  expect(within(dialog).getByText("Exact Core plan")).toBeVisible();
  fireEvent.click(
    within(dialog).getByRole("button", {
      name: "Commit changes in 2 repositories",
    }),
  );
  await waitFor(() =>
    expect(f.request).toHaveBeenCalledWith(
      {
        kind: "execute_reviewed_operation",
        id: "review",
        operation: "bulk_commit",
      },
      expect.any(Symbol),
    ),
  );
  await screen.findByRole("region", { name: "Latest batch results" });
  expect(screen.getAllByText("Committed locally")).toHaveLength(2);
});
it("routes unconfirmed commits to recovery and selects only safe unfinished repositories", async () => {
  const f = setup();
  const result = view("partial_failure");
  result.record.items.push({
    worktree: "c",
    path: { encoding: "utf8", value: "/gamma" },
    operation: "three",
    dependencies: [],
  });
  result.outcomes[1] = {
    ...result.outcomes[1],
    phase: "uncertain_outcome",
    published: false,
    index_reconciled: false,
    reason: "<script>unknown</script>",
  };
  result.outcomes.push({
    operation_id: "three",
    phase: "blocked",
    published: false,
    index_reconciled: false,
    post_processing: [],
  });
  f.setBatches([result]);
  fireEvent.click(screen.getByRole("button", { name: "Refresh local status" }));
  await screen.findByText("Needs recovery · Commit unconfirmed");
  expect(document.querySelector("script")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Open Operation results and recovery" }),
  );
  expect(f.onRecovery).toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", {
      name: "Select 1 unfinished repository for review",
    }),
  );
  expect(f.setSelected).toHaveBeenLastCalledWith(["c"]);
});
it("shows scoped Core progress and sends cancellation only to the active execution owner", async () => {
  const f = setup();
  const original = f.request.getMockImplementation()!;
  let finish!: (data: Payload) => void;
  f.request.mockImplementation((r) =>
    r.kind === "execute_reviewed_operation"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : original(r),
  );
  shared();
  review();
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Commit changes in 2 repositories",
    }),
  );
  await waitFor(() => expect(finish).toBeDefined());
  const current = view("executing");
  current.outcomes[1] = {
    ...current.outcomes[1],
    phase: "proposed",
    published: false,
    index_reconciled: false,
  };
  reactAct(() => f.emit({ current: "b", view: current }));
  expect(screen.getByText("Committing…")).toBeTruthy();
  const foreign = view("complete");
  foreign.record.id = "different";
  reactAct(() => f.emit({ current: null, view: foreign }));
  expect(screen.getByText("Committing…")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Cancel remaining work" }),
  );
  expect(f.bridge.cancel).toHaveBeenCalledWith(expect.any(Symbol));
  f.setBatches([view()]);
  await reactAct(async () =>
    finish({ kind: "executed", value: { result: view() } }),
  );
  expect(
    screen.queryByRole("button", { name: "Cancel remaining work" }),
  ).toBeNull();
});
it("enforces the chooser limit and preserves readonly preparation", async () => {
  const entries = Array.from({ length: 21 }, (_, i) =>
    fixtureEntry(String(i), `repo-${i}`),
  );
  setup({
    selected: entries.slice(0, 20).map((e) => e.id),
    entries,
    enabled: false,
    initialDrafts: {},
  });
  expect(
    within(
      screen.getByRole("region", { name: "Choose repositories to commit" }),
    ).getByRole("button", {
      name: "Select repo-20",
    }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Review 20 repositories" }),
  ).toBeDisabled();
});

it("removes the shared overview from review when sharing is disabled", async () => {
  const f = setup({ selected: ["b"] });
  shared("Shared overview");
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Enable shared commit message" }),
  );
  review();
  await screen.findByRole("dialog", { name: "Review bulk commit" });
  expect(f.request).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: "review_batch",
      selections: [
        expect.objectContaining({
          worktree: "b",
          message: "Saved repository draft",
        }),
      ],
    }),
  );
  expect(f.setDraft).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancel review" }));
});

it("keeps picker cards compact and opens Finder paths in preparation, review and results", async () => {
  const f = setup();
  fireEvent.click(
    screen.getAllByRole("button", { name: "/tmp/project/alpha" })[0],
  );
  expect(f.bridge.repositoryPathAction).toHaveBeenLastCalledWith(
    { workspace: "ws", worktree: "a" },
    "open",
  );
  let dialog = screen.getByRole("region", {
    name: "Choose repositories to commit",
  });
  fireEvent.click(screen.getByRole("button", { name: "/tmp/project/beta" }));
  expect(f.bridge.repositoryPathAction).toHaveBeenLastCalledWith(
    { workspace: "ws", worktree: "b" },
    "open",
  );
  expect(
    within(dialog).getByRole("button", { name: "Select beta" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(within(dialog).queryByText("/tmp/project/beta")).toBeNull();
  expect(
    within(dialog).getByRole("button", { name: "Select beta" }),
  ).toHaveAttribute("title", "/tmp/project/beta");
  shared();
  review();
  dialog = await screen.findByRole("dialog", { name: "Review bulk commit" });
  fireEvent.click(within(dialog).getByRole("button", { name: "/beta" }));
  expect(f.bridge.repositoryPathAction).toHaveBeenLastCalledWith(
    { workspace: "ws", worktree: "b" },
    "open",
  );
  fireEvent.click(
    within(dialog).getByRole("button", {
      name: "Commit changes in 2 repositories",
    }),
  );
  await screen.findByRole("article", { name: "Batch Completed" });
  fireEvent.click(
    within(screen.getByRole("article", { name: "Batch Completed" })).getByRole(
      "button",
      { name: "/alpha" },
    ),
  );
  expect(f.bridge.repositoryPathAction).toHaveBeenLastCalledWith(
    { workspace: "ws", worktree: "a" },
    "open",
  );
});
it("reports Finder failures beside the path", async () => {
  const f = setup();
  vi.mocked(f.bridge.repositoryPathAction!).mockRejectedValue(
    new Error("Folder is unavailable"),
  );
  fireEvent.click(
    screen.getAllByRole("button", { name: "/tmp/project/alpha" })[0],
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Could not open folder in Finder: Error: Folder is unavailable",
  );
});

it("distinguishes no selection from no changes, and does not report unchecked repositories as clean", () => {
  const clean = fixtureEntry("a", "alpha");
  clean.status!.changes = [];
  const first = setup({ selected: [], entries: [clean] });
  expect(
    screen.getByRole("heading", { name: "Nothing to commit" }),
  ).toBeVisible();
  expect(screen.getByText("0 repositories selected for commit")).toBeVisible();
  expect(screen.getByText(/No commits are needed/)).toBeVisible();
  first.rendered.unmount();
  const second = setup({ selected: [], entries: [fixtureEntry("b", "beta")] });
  expect(
    screen.getByRole("heading", { name: "No repositories selected" }),
  ).toBeVisible();
  expect(
    screen.getByRole("heading", {
      name: "1 repository has uncommitted changes",
    }),
  ).toBeVisible();
  second.rendered.unmount();
  clean.status = null;
  setup({ selected: [], entries: [clean] });
  expect(
    screen.queryByRole("heading", { name: "Nothing to commit" }),
  ).toBeNull();
  expect(
    screen.getByText(/Refresh local status to check unavailable or unchecked/),
  ).toBeVisible();
});
it("selects cards by mouse and keyboard without checkboxes and identifies changed and clean counts", async () => {
  const clean = fixtureEntry("b", "beta");
  clean.status!.changes = [];
  const f = setup({
    selected: [],
    entries: [fixtureEntry("a", "alpha"), clean],
  });
  const dialog = screen.getByRole("region", {
    name: "Choose repositories to commit",
  });
  expect(within(dialog).queryByRole("checkbox")).toBeNull();
  const alpha = within(dialog).getByRole("button", { name: "Select alpha" });
  expect(alpha).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(alpha);
  expect(alpha).toHaveAttribute("aria-pressed", "true");
  expect(f.setSelected).toHaveBeenLastCalledWith(["a"]);
  alpha.focus();
  await userEvent.keyboard(" ");
  expect(alpha).toHaveAttribute("aria-pressed", "false");
  expect(f.setSelected).toHaveBeenLastCalledWith([]);
  expect(within(dialog).getByText("1 changed file")).toHaveClass("changed");
  expect(within(dialog).getByText("0 changed files")).toHaveClass("clean");
});

it("keeps repository selection inline and applies changes immediately", () => {
  const f = setup({ selected: ["a"] });
  const picker = screen.getByRole("region", {
    name: "Choose repositories to commit",
  });
  expect(
    screen.queryByRole("button", { name: "Choose repositories…" }),
  ).toBeNull();
  expect(
    screen.queryByRole("dialog", { name: "Choose repositories to commit" }),
  ).toBeNull();
  fireEvent.click(within(picker).getByRole("button", { name: "Select beta" }));
  expect(f.setSelected).toHaveBeenLastCalledWith(["a", "b"]);
  fireEvent.click(within(picker).getByRole("button", { name: "Select alpha" }));
  expect(f.setSelected).toHaveBeenLastCalledWith(["b"]);
});

it("shows workspace health even with selected repositories and disables AI Assist until configured", async () => {
  setup();
  expect(
    screen.getByRole("status", { name: "Workspace commit status" }),
  ).toHaveClass("changed");
  expect(
    screen.getByRole("heading", {
      name: "3 repositories have uncommitted changes",
    }),
  ).toBeVisible();
  const buttons = screen.getAllByRole("button", { name: "AI Assist" });
  expect(buttons).toHaveLength(3);
  await waitFor(() =>
    expect(buttons.every((button) => button.hasAttribute("disabled"))).toBe(
      true,
    ),
  );
  for (const button of buttons) {
    expect(button).toHaveAttribute("type", "button");
    await waitFor(() =>
      expect(button).toHaveAttribute(
        "title",
        expect.stringContaining("Settings"),
      ),
    );
  }
  expect(screen.queryByLabelText("AI context repository")).toBeNull();
  expect(
    screen.getByText(
      /AI Assist drafts a separate commit message for each selected repository/,
    ),
  ).toBeVisible();
});

function mockAiJobs(
  request: ReturnType<typeof setup>["request"],
  drafts: (id: string) => {
    message: { subject: string; body: string };
    draft_text?: string | null;
    progress?: { message: string };
  },
) {
  const original = request.getMockImplementation()!;
  let active = "";
  request.mockImplementation(async (r) => {
    if (r.kind === "effective_ai_settings")
      return {
        kind: "effective_ai_settings",
        value: {
          connection: {
            id: "c",
            revision: "r",
            name: "Local",
            provider: "compatible",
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
    if (r.kind === "preview_ai_context")
      return {
        kind: "ai_context",
        value: {
          snapshot_fingerprint: "s",
          generation: "g",
          bundle: {
            payload: "",
            fingerprint: "c",
            complete: true,
            accounting: [],
            warnings: [],
          },
        },
      };
    if (
      r.kind === "review_bulk_ai_messages" ||
      r.kind === "review_ai_messages"
    ) {
      active = r.kind === "review_bulk_ai_messages" ? "global" : r.worktree;
      return {
        kind: "executed",
        value: {
          result: null,
          ai_job_id: active,
          ai_request_fingerprint: active,
        },
      };
    }
    if (r.kind === "ai_jobs") {
      const draft = drafts(active);
      return {
        kind: "ai_jobs",
        value: [
          {
            id: active,
            phase: "complete",
            progress: draft.progress,
            review: {
              fingerprint: active,
              endpoint: "http://localhost/",
              route: "/chat",
              model: "test",
              purpose: "assisted_messages",
              request_bytes: 2,
              authentication: "none",
              unencrypted: true,
            },
            result: {
              kind: "candidates",
              value: {
                draft_text: draft.draft_text,
                model: "test",
                elapsed_ms: 1,
                context_fingerprint: "c",
                snapshot_fingerprint: "s",
                context_complete: true,
                warnings: [],
                candidates: [
                  {
                    valid: true,
                    validation_errors: [],
                    unreported_chunks: [],
                    candidate: {
                      message: draft.message,
                      rationale: "",
                      summary: "",
                      concerns: [],
                      covered_chunks: [],
                    },
                  },
                ],
              },
            },
          },
        ],
      };
    }
    return original(r);
  });
}

it("shows the unfenced shared and repository AI drafts in all three message boxes", async () => {
  const f = setup({ selected: ["a", "b"], initialDrafts: {} });
  mockAiJobs(f.request, (id) => {
    const draft = Object.entries(fencedDrafts).find(([key]) => key === id)?.[1];
    if (!draft) throw new Error("Unexpected AI job " + id);
    return { ...draft, progress: { message: draft.raw } };
  });
  shared("");
  fireEvent(window, new Event("focus"));
  const assist = screen.getAllByRole("button", { name: "AI Assist" })[0];
  await waitFor(() => expect(assist).toBeEnabled());
  fireEvent.click(assist);
  await waitFor(() => {
    expect(screen.getByRole("textbox", { name: "Shared commit message" })).toHaveValue(
      "docs: update notes\n\nDocument the `review` workflow.\n",
    );
    expect(screen.getByRole("textbox", { name: "Repository message · alpha" })).toHaveValue(
      "docs: update alpha\n\nExplain `alpha` usage.",
    );
    expect(screen.getByRole("textbox", { name: "Repository message · beta" })).toHaveValue(
      "docs: update beta\n\nDescribe `beta` setup.",
    );
  });
});

it.each([false, true])(
  "generates local drafts with sharing enabled=%s without committing",
  async (sharing) => {
    const f = setup({ selected: ["a", "b"], initialDrafts: {} });
    mockAiJobs(f.request, (id) => ({
      message: { subject: id + " subject", body: id === "b" ? "b body" : "" },
      draft_text: id === "b" ? "b subject\nb body\n\nGlobal\nSigned: example" : undefined,
    }));
    if (sharing) shared("");
    fireEvent.change(screen.getByLabelText("Content · alpha"), {
      target: { value: "index_only" },
    });
    fireEvent(window, new Event("focus"));
    const assist = screen.getAllByRole("button", { name: "AI Assist" })[0];
    await waitFor(() => expect(assist).toBeEnabled());
    fireEvent.click(assist);
    const combined = (id: string) =>
      id === "b"
        ? "b subject\nb body\n\nGlobal\nSigned: example"
        : "a subject\n";
    await waitFor(() =>
      expect(f.setDraft).toHaveBeenCalledWith("b", combined("b")),
    );
    expect(screen.getByLabelText("Shared commit message")).toHaveValue(
      sharing
        ? "global subject\n\nBulk commit covering 2 selected files across 2 repositories.\n"
        : "",
    );
    expect(f.setDraft).toHaveBeenCalledWith("a", combined("a"));
    expect(
      f.request.mock.calls.flatMap(([r]) =>
        r.kind === "review_ai_messages" ? [r.worktree] : [],
      ),
    ).toEqual(["a", "b"]);
    expect(
      f.request.mock.calls.some(([r]) => r.kind === "review_bulk_ai_messages"),
    ).toBe(sharing);
    expect(
      f.request.mock.calls.some(
        ([r]) =>
          r.kind === "review_batch" || r.kind === "execute_reviewed_operation",
      ),
    ).toBe(false);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Review 2 repositories" }),
      ).toBeEnabled(),
    );
    review();
    await waitFor(() =>
      expect(f.request).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "review_batch",
          selections: ["a", "b"].map((id) =>
            expect.objectContaining({
              worktree: id,
              message: sharing
                ? `${combined(id).trimEnd()}\n\nGlobal\nglobal subject\n\nBulk commit covering 2 selected files across 2 repositories.\n`
                : combined(id).trimEnd(),
            }),
          ),
        }),
      ),
    );
  },
);

it("clears the entire inline selection across search filters", () => {
  const f = setup();
  expect(
    screen.getByText(/Previous batches/).closest("details"),
  ).not.toHaveAttribute("open");
  const dialog = screen.getByRole("region", {
    name: "Choose repositories to commit",
  });
  const search = within(dialog).getByRole("textbox", {
    name: "Find a repository",
  });
  expect(search).toHaveAttribute("autocomplete", "off");
  expect(search).toHaveAttribute("autocorrect", "off");
  expect(search).toHaveAttribute("spellcheck", "false");
  fireEvent.change(search, { target: { value: "gamma" } });
  expect(
    within(dialog).queryByRole("button", { name: "Select alpha" }),
  ).toBeNull();
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Clear selection" }),
  );
  expect(within(dialog).getByText(/0 selected · Maximum 20/)).toBeVisible();
  expect(f.setSelected).toHaveBeenLastCalledWith([]);
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Clear repository search" }),
  );
  expect(search).toHaveValue("");
  expect(search).toHaveFocus();
  expect(
    within(dialog).getByRole("button", { name: "Select alpha" }),
  ).toHaveAttribute("aria-pressed", "false");
  expect(
    within(dialog).getByRole("button", { name: "Select beta" }),
  ).toHaveAttribute("aria-pressed", "false");
  expect(
    within(dialog).getByRole("button", { name: "Clear selection" }),
  ).toBeDisabled();
});
it("clears only the repository message and disables Clear for an empty draft", async () => {
  const f = setup();
  await waitFor(() =>
    expect(
      screen.queryByRole("dialog", { name: "Loading batch results" }),
    ).toBeNull(),
  );
  shared("Shared draft stays");
  const clear = screen.getByRole("button", {
    name: "Clear Repository message · beta",
  });
  fireEvent.click(clear);
  expect(f.setDraft).toHaveBeenLastCalledWith("b", "");
  expect(screen.getByLabelText("Repository message · beta")).toHaveValue("");
  expect(clear).toBeDisabled();
  expect(screen.getByLabelText("Shared commit message")).toHaveValue(
    "Shared draft stays",
  );
});
it("shows a preparing overlay while waiting for Core and removes it for the exact review", async () => {
  const f = setup();
  await waitFor(() =>
    expect(
      screen.queryByRole("dialog", { name: "Loading batch results" }),
    ).toBeNull(),
  );
  const original = f.request.getMockImplementation()!;
  let finish!: (data: Payload) => void;
  f.request.mockImplementation((r) =>
    r.kind === "review_batch"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : original(r),
  );
  shared();
  review();
  const overlay = await screen.findByRole("dialog", {
    name: "Preparing commit review",
  });
  expect(within(overlay).getByRole("status")).toHaveTextContent(
    "Preparing commit review…",
  );
  expect(
    within(overlay).getByRole("button", { name: "Cancel current operation" }),
  ).toBeEnabled();
  const request = f.request.mock.calls.find(
    ([r]) => r.kind === "review_batch",
  )![0];
  await reactAct(async () => finish(await original(request)));
  await screen.findByRole("dialog", { name: "Review bulk commit" });
  expect(
    screen.queryByRole("dialog", { name: "Preparing commit review" }),
  ).toBeNull();
  expect(
    f.request.mock.calls.some(([r]) => r.kind === "execute_reviewed_operation"),
  ).toBe(false);
});

it("combines selection, branch, counts and readiness in a single card per repository", () => {
  const f = setup();
  shared();
  const picker = screen.getByRole("region", {
    name: "Choose repositories to commit",
  });
  const alpha = within(picker)
    .getByRole("button", { name: "Select alpha" })
    .closest(".bulk-chooser-row")!;
  expect(alpha).toHaveTextContent("main");
  expect(alpha).toHaveTextContent("staged");
  expect(alpha).toHaveTextContent("unstaged");
  expect(alpha).toHaveTextContent("untracked");
  expect(alpha).toHaveTextContent("Ready");
  expect(screen.queryByRole("button", { name: "Remove alpha" })).toBeNull();
  expect(document.querySelector(".bulk-selected-row")).toBeNull();
  fireEvent.click(within(picker).getByRole("button", { name: "Select alpha" }));
  expect(f.setSelected).toHaveBeenLastCalledWith(["b"]);
});
it("unchecks one repository from its message card and updates the picker", () => {
  const f = setup();
  fireEvent.click(screen.getByRole("button", { name: "Uncheck alpha" }));
  expect(f.setSelected).toHaveBeenLastCalledWith(["b"]);
  expect(screen.getByRole("button", { name: "Select alpha" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(screen.queryByRole("button", { name: "Uncheck alpha" })).toBeNull();
});
it("allows removing a selected repository that is missing from the inventory", () => {
  const f = setup({ selected: ["missing"], entries: [] });
  const missing = screen.getByRole("button", {
    name: "Select unavailable repository missing",
  });
  expect(missing).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(missing);
  expect(f.setSelected).toHaveBeenLastCalledWith([]);
});

it.each([
  "complete",
  "partial_failure",
  "cancelled",
  "interrupted",
  "needs_reauthorization",
  "blocked",
] as const)(
  "clears repository card selection only after a completed batch (phase: %s)",
  async (phase) => {
    const f = setup();
    const original = f.request.getMockImplementation()!;
    f.request.mockImplementation(async (request) => {
      if (request.kind === "execute_reviewed_operation") {
        const result = view(phase);
        f.setBatches([result]);
        return { kind: "executed", value: { result } };
      }
      return original(request);
    });
    shared("Keep the shared draft");
    review();
    const dialog = await screen.findByRole("dialog", {
      name: "Review bulk commit",
    });
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Commit changes in 2 repositories",
      }),
    );
    const labels = {
      complete: "Completed",
      partial_failure: "Stopped after a failure",
      cancelled: "Cancelled",
      interrupted: "Interrupted",
      needs_reauthorization: "Fresh review required",
      blocked: "Blocked",
    };
    await screen.findByRole("article", { name: `Batch ${labels[phase]}` });
    if (phase === "complete") {
      await waitFor(() => expect(f.setSelected).toHaveBeenLastCalledWith([]));
      expect(
        screen.getByRole("button", { name: "Select alpha" }),
      ).toHaveAttribute("aria-pressed", "false");
      expect(
        screen.getByRole("button", { name: "Select beta" }),
      ).toHaveAttribute("aria-pressed", "false");
      expect(
        screen.queryByRole("button", { name: /^Review \d+ repositor/ }),
      ).toBeNull();
      expect(
        screen.getByRole("region", { name: "Latest batch results" }),
      ).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Select alpha" }));
      expect(screen.getByLabelText("Shared commit message")).toHaveValue(
        "Keep the shared draft",
      );
    } else {
      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "Review bulk commit" }),
        ).toBeNull(),
      );
      expect(f.setSelected).not.toHaveBeenCalled();
      expect(
        screen.getByRole("button", { name: "Select alpha" }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(
        screen.getByRole("button", { name: "Select beta" }),
      ).toHaveAttribute("aria-pressed", "true");
    }
  },
);

it("starts sharing closed, disabled and empty", () => {
  setup();
  const details = document.querySelector(".bulk-shared-message")!;
  expect(details).not.toHaveAttribute("open");
  expect(screen.getByLabelText("Shared commit message")).toHaveValue("");
  expect(screen.getByLabelText("Shared commit message")).toBeDisabled();
  expect(document.querySelector(".bulk-ai-toolbar")).not.toBeNull();
});

it("excludes a legacy Global section while sharing is disabled", async () => {
  const f = setup({
    selected: ["b"],
    initialDrafts: { b: "Local subject\n\nLocal body\n\nGlobal\nOld overview" },
  });
  review();
  await screen.findByRole("dialog", { name: "Review bulk commit" });
  expect(f.request).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: "review_batch",
      selections: [
        expect.objectContaining({ message: "Local subject\n\nLocal body" }),
      ],
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel review" }));
});

it("collapses the repository chooser while keeping its readiness summary visible", async () => {
  setup();
  const details = screen.getByLabelText("Selected repositories");
  const summary = within(details).getByText("Repositories").closest("summary")!;
  expect(details).toHaveAttribute("open");
  expect(summary).toHaveTextContent("2 selected · 1 ready · 1 missing a message");
  await userEvent.click(summary);
  expect(details).not.toHaveAttribute("open");
  expect(screen.getByLabelText("Find a repository")).not.toBeVisible();
  expect(summary).toBeVisible();
  await userEvent.click(summary);
  expect(screen.getByLabelText("Find a repository")).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Clear selection" }),
  );
  expect(summary).toHaveTextContent("0 selected · 0 ready · 0 missing a message");
});

it("jumps from a missing message to its editor and reviews both ready repositories", async () => {
  const f = setup();
  const picker = screen.getByRole("region", { name: "Choose repositories to commit" });
  await userEvent.click(within(picker).getByRole("button", { name: "Add message for alpha" }));
  const editor = screen.getByLabelText("Repository message · alpha");
  expect(editor).toHaveFocus();
  await userEvent.type(editor, "Finish alpha");
  expect(screen.getByRole("button", { name: "Review 2 repositories" })).toHaveClass("action-shine");
  expect(screen.getByLabelText("Selected repositories").querySelector("summary")).toHaveTextContent("2 selected · 2 ready");
  review();
  await screen.findByRole("dialog", { name: "Review bulk commit" });
  expect(f.request).toHaveBeenCalledWith(expect.objectContaining({ kind: "review_batch", selections: [
    expect.objectContaining({ worktree: "a", message: "Finish alpha" }),
    expect.objectContaining({ worktree: "b", message: "Saved repository draft" }),
  ] }));
});
