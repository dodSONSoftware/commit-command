import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { Bridge } from "../services/bridge";
import type {
  Inspection,
  Observation,
  FetchCapture,
  PushPreview,
  Settings,
} from "../services/response.generated";
import { fixtureEntry } from "../testdata";
import { RemoteInspector } from "./RemoteInspector";
afterEach(cleanup);
const run = async (action: () => Promise<void>) => action();
const oid = { format: "sha1" as const, hex: "a".repeat(40) };
const entry = fixtureEntry("repo", "repo");
const inspection: Inspection = {
  branch: "refs/heads/main",
  upstream_remote: "origin",
  upstream_ref: "refs/heads/main",
  generation: "g",
  config_digest: "d",
  observed_at_ms: 0,
  credential_helper_configured: false,
  ssh_command_configured: false,
  proxy_configured: false,
  tls_verification_disabled: false,
  issues: [],
  remotes: [
    {
      name: "origin",
      fetch: [
        {
          display: "https://example.invalid/repo.git",
          transport: "https",
          credentials_hidden: false,
          restrictions: [],
        },
      ],
      push: [
        {
          display: "https://example.invalid/repo.git",
          transport: "https",
          credentials_hidden: false,
          restrictions: [],
        },
      ],
      origins: [],
      fetch_refspec_count: 1,
      push_refspec_count: 0,
      issues: [],
    },
  ],
};
const observation: Observation = {
  phase: "complete",
  oid,
  observed_at_ms: 0,
  issue: null,
  plan: {
    id: "check",
    workspace: "ws",
    worktree: "repo",
    metadata: entry.metadata,
    remote: "origin",
    reference: "refs/heads/main",
    destination: "https://example.invalid/repo.git",
    transport: "https",
    config_digest: "d",
    generation: "g",
    created_at_ms: 0,
    tools: [],
    local_target: null,
    local_binding: null,
  },
};
const capture: FetchCapture = {
  phase: "complete",
  captured_at_ms: 0,
  issue: null,
  plan: {
    ...observation.plan,
    id: "capture",
    observation_id: "check",
    expected_oid: oid,
  },
  artifact: {
    bundle_digest: "digest",
    bundle_bytes: 1,
    object_bytes: 1,
    object_count: 1,
  },
};
const preview: PushPreview = {
  config_digest: "d",
  generation: "g",
  destination: observation.plan.destination,
  destination_ref: observation.plan.reference,
  remote: "origin",
  source_ref: "refs/heads/main",
  source_oid: oid,
  observed_oid: oid,
  observation_id: "check",
  observed_at_ms: 0,
  generated_at_ms: 0,
  incoming_count: 0,
  outgoing_count: 1,
  outgoing: [],
  outgoing_truncated: false,
  outgoing_gitlinks: [],
  source_gitlinks: [],
  upstream_matches: true,
  relation: "fast_forward",
};
const settings: Settings = {
  revision: "r",
  assignments: [
    {
      workspace: "other",
      worktree: "repo",
      remote: "origin",
      profile: "wrong",
      destination: observation.plan.destination,
    },
    {
      workspace: "ws",
      worktree: "repo",
      remote: "origin",
      profile: "right",
      destination: observation.plan.destination,
    },
  ],
  profiles: [
    {
      id: "github",
      name: "GitHub",
      tools: [],
      policy: {
        kind: "https",
        helper: "/helper",
        account: "github",
        ca_file: null,
      },
    },
    {
      id: "right",
      name: "Test HTTPS",
      tools: [],
      policy: {
        kind: "https",
        helper: "/helper",
        account: "test",
        ca_file: null,
      },
    },
  ],
};
function host(
  options: {
    hasCheck?: boolean;
    hasCapture?: boolean;
    inspectionFails?: boolean;
    submodules?: boolean;
  } = {},
) {
  let fails = options.inspectionFails;
  const request = vi.fn<Bridge["request"]>(async (r) => {
    if (r.kind === "remotes") {
      if (fails) {
        fails = false;
        throw new Error("Local inspection failed");
      }
      return { kind: "remotes", value: inspection };
    }
    if (r.kind === "authentication_settings")
      return { kind: "authentication_settings", value: settings };
    if (r.kind === "remote_observations")
      return {
        kind: "remote_observations",
        value: { items: options.hasCheck ? [observation] : [], next: null },
      };
    if (r.kind === "fetch_captures")
      return {
        kind: "fetch_captures",
        value: { items: options.hasCapture ? [capture] : [], next: null },
      };
    if (r.kind === "push_preview")
      return {
        kind: "push_preview",
        value: {
          ...preview,
          outgoing_gitlinks: options.submodules
            ? [{ path: [97], oid, example_commit: oid, mappings: [] }]
            : [],
        },
      };
    if (
      r.kind === "review_push_publication" ||
      r.kind === "review_fetch_capture" ||
      r.kind === "review_fetch_import"
    )
      return {
        kind: "review",
        value: {
          id: "review",
          epoch: 1,
          operation:
            r.kind === "review_push_publication"
              ? "push"
              : r.kind === "review_fetch_capture"
                ? "download_branch"
                : "import_branch",
          title: "Exact operation review",
          summary: "",
          content: "",
          expires_at_ms: Date.now() + 60000,
        },
      };
    if (r.kind === "execute_reviewed_operation")
      return { kind: "executed", value: { result: { phase: "complete" } } };
    if (r.kind === "cancel_reviewed_operation") return { kind: "done" };
    throw new Error(`Unexpected request ${r.kind}`);
  });
  return { bridge: { request, epoch: 1 } as unknown as Bridge, request };
}
async function chooseBranch() {
  await screen.findByRole("region", { name: "Connection summary" });
  fireEvent.change(screen.getByLabelText("Remote", { selector: "select" }), {
    target: { value: "origin" },
  });
  fireEvent.change(screen.getByLabelText("Branch", { selector: "select" }), {
    target: { value: "refs/heads/main" },
  });
}
it("shows scoped assignments, a collapsed history and a direct keyboard-accessible authentication editor without contacting a server", async () => {
  const { bridge, request } = host({ hasCheck: true });
  render(
    <RemoteInspector
      bridge={bridge}
      workspace="ws"
      worktree="repo"
      busy={false}
      enabled
      act={run}
    />,
  );
  const card = await screen.findByRole("article", { name: "Remote origin" });
  expect(card).toHaveTextContent("Test HTTPS");
  expect(within(card).getByText("Fetch and push destination")).toBeVisible();
  const history = screen
    .getByText("Previous branch checks and downloads")
    .closest("details");
  expect(history).not.toHaveAttribute("open");
  const configure = within(card).getByRole("button", {
    name: /Configure authentication/,
  });
  configure.focus();
  await userEvent.keyboard("{Enter}");
  expect(
    await screen.findByRole("dialog", { name: "Authentication · origin" }),
  ).toBeVisible();
  expect(screen.queryByLabelText("Profile name")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Load profile…" }));
  expect(document.querySelector('input[type="file"]')).toBeNull();
  const chooser = screen.getByLabelText("Authentication profile");
  expect(chooser).toHaveValue("right");
  await userEvent.selectOptions(chooser, "github");
  expect(chooser).toHaveValue("github");
  expect(
    screen.getByRole("button", { name: "Review and assign profile" }),
  ).toBeEnabled();
  fireEvent.click(
    screen.getByRole("button", { name: "Done configuring authentication" }),
  );
  expect(configure).toHaveFocus();
  expect(
    request.mock.calls.every(([r]) =>
      [
        "remotes",
        "authentication_settings",
        "remote_observations",
        "fetch_captures",
      ].includes(r.kind),
    ),
  ).toBe(true);
});
it("replaces inspection loading with a retryable error and reloads only local information", async () => {
  const { bridge } = host({ inspectionFails: true });
  render(
    <RemoteInspector
      bridge={bridge}
      workspace="ws"
      worktree="repo"
      busy={false}
      act={run}
    />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Local inspection failed",
  );
  expect(screen.queryByText("Refreshing local information…")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Refresh remotes" }));
  await screen.findByRole("region", { name: "Connection summary" });
  expect(screen.queryByRole("alert")).toBeNull();
});
it("requires existing checks and captures for Fetch, keeps download and import separately reviewed, and disables unchanged Pull prerequisites", async () => {
  const { bridge, request } = host({ hasCheck: true, hasCapture: true });
  render(
    <RemoteInspector
      bridge={bridge}
      workspace="ws"
      worktree="repo"
      busy={false}
      enabled
      act={run}
      snapshot={{
        ...entry.status!,
        changes: [{ ...entry.status!.changes[0] }],
      }}
    />,
  );
  await screen.findByRole("region", { name: "Connection summary" });
  expect(screen.getByLabelText("Branch", { selector: "select" })).toHaveValue(
    "refs/heads/main",
  );
  fireEvent.click(screen.getByRole("button", { name: "Fetch…" }));
  fireEvent.click(screen.getByRole("button", { name: "Review download" }));
  await screen.findByRole("heading", { name: "Exact operation review" });
  expect(request).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: "execute_reviewed_operation" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Download branch" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Review import" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Review import" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Import captured branch" }),
  );
  await waitFor(() =>
    expect(
      request.mock.calls.filter(
        ([r]) => r.kind === "execute_reviewed_operation",
      ),
    ).toHaveLength(2),
  );
  expect(
    await screen.findByText(
      "Fetch complete. Local tracking is up to date with the imported commit.",
    ),
  ).toBeVisible();
  expect(request).toHaveBeenCalledWith({
    kind: "review_fetch_capture",
    workspace: "ws",
    worktree: "repo",
    observation: "check",
  });
  expect(request).toHaveBeenCalledWith({
    kind: "review_fetch_import",
    workspace: "ws",
    worktree: "repo",
    capture: "capture",
  });
  fireEvent.click(screen.getByRole("button", { name: "Pull…" }));
  expect(
    screen.getByRole("button", { name: "Pull fetched changes" }),
  ).toBeDisabled();
});
it("requires exact push approval and routes outgoing submodules to advanced planning", async () => {
  const { bridge, request } = host({ hasCheck: true });
  const props = {
    bridge,
    workspace: "ws",
    worktree: "repo",
    busy: false,
    enabled: true,
    act: run,
  };
  const { unmount } = render(<RemoteInspector {...props} />);
  await chooseBranch();
  fireEvent.click(screen.getByRole("button", { name: "Push…" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Compare outgoing commits" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Review push" }));
  await screen.findByRole("heading", { name: "Exact operation review" });
  expect(request).toHaveBeenCalledWith({
    kind: "review_push_publication",
    workspace: "ws",
    selection: {
      worktree: "repo",
      observation: "check",
      source_oid: oid,
      children: [],
    },
    hooks: "execute",
  });
  expect(request).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: "execute_reviewed_operation" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Push reviewed commit" }));
  await screen.findByText("Push result: complete");
  unmount();
  const next = host({ hasCheck: true, submodules: true });
  render(
    <RemoteInspector
      {...props}
      bridge={next.bridge}
      pushPlanning={<p>Existing dependency planner</p>}
    />,
  );
  await chooseBranch();
  fireEvent.click(screen.getByRole("button", { name: "Push…" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Compare outgoing commits" }),
  );
  await screen.findByText(/Outgoing commits contain submodule references/);
  expect(screen.queryByRole("button", { name: "Review push" })).toBeNull();
  expect(next.request).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: "review_push_publication" }),
  );
});

it("disables the entire exchange card without remotes and enables it after a configured remote is refreshed", async () => {
  const { bridge, request } = host();
  const original = request.getMockImplementation()!;
  let configured = false;
  request.mockImplementation(async (r) =>
    r.kind === "remotes" && !configured
      ? {
          kind: "remotes",
          value: {
            ...inspection,
            remotes: [],
            upstream_remote: null,
            upstream_ref: null,
          },
        }
      : original(r),
  );
  const onResults = vi.fn();
  render(
    <RemoteInspector
      bridge={bridge}
      workspace="ws"
      worktree="repo"
      busy={false}
      enabled
      act={run}
      onOperationResults={onResults}
    />,
  );
  await screen.findByRole("heading", { name: "No remote configured" });
  const card = screen.getByRole("region", { name: "Remote tasks" });
  expect(card).toHaveAttribute("aria-disabled", "true");
  const controls = card.querySelector("fieldset")!;
  expect(controls).toBeDisabled();
  expect(controls).toHaveAttribute("inert");
  for (const control of controls.querySelectorAll(
    "button, input, select, textarea",
  ))
    expect(control).toBeDisabled();
  await userEvent.click(within(card).getByRole("button", { name: "Fetch…" }));
  await userEvent.click(
    within(card).getByRole("button", { name: "View Operation results" }),
  );
  expect(onResults).not.toHaveBeenCalled();
  expect(request.mock.calls.some(([r]) => r.kind.startsWith("review_"))).toBe(
    false,
  );
  expect(screen.getByRole("button", { name: "Refresh remotes" })).toBeEnabled();
  configured = true;
  await userEvent.click(
    screen.getByRole("button", { name: "Refresh remotes" }),
  );
  await screen.findByRole("article", { name: "Remote origin" });
  expect(card).toHaveAttribute("aria-disabled", "false");
  expect(controls).not.toBeDisabled();
  expect(controls).not.toHaveAttribute("inert");
  expect(within(card).getByRole("button", { name: "Fetch…" })).toBeEnabled();
});
