import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Bridge } from "../services/bridge";
import { RemoteInspector } from "./RemoteInspector";
afterEach(cleanup);
it("automatically inspects scoped local configuration and renders destinations as inert text", async () => {
  const request = vi.fn<Bridge["request"]>().mockResolvedValue({
    kind: "remotes",
    value: {
      branch: "refs/heads/main",
      config_digest: "d",
      credential_helper_configured: true,
      generation: "g",
      issues: ["No single configured upstream"],
      observed_at_ms: 0,
      proxy_configured: false,
      ssh_command_configured: false,
      tls_verification_disabled: false,
      remotes: [
        {
          name: "origin",
          fetch: [
            {
              display: "https://example.invalid/<img src=x>",
              transport: "https",
              credentials_hidden: true,
              restrictions: ["Embedded fields hidden"],
            },
          ],
          push: [],
          origins: [
            {
              scope: "local",
              file: { encoding: "utf8", value: "/tmp/repo/.git/config" },
            },
          ],
          fetch_refspec_count: 1,
          push_refspec_count: 0,
          issues: ["A mutation requires one unambiguous destination"],
        },
      ],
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
  const { container } = render(
    <RemoteInspector
      bridge={bridge}
      workspace="ws"
      worktree="repo"
      busy={false}
      act={async (action) => action()}
    />,
  );
  await screen.findByText("https://example.invalid/<img src=x>");
  expect(request).toHaveBeenCalledWith({
    kind: "remotes",
    workspace: "ws",
    worktree: "repo",
  });
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByText(/does not authorize/)).toBeInTheDocument();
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
  expect(
    screen.getByRole("region", { name: "Connection summary" }),
  ).toHaveTextContent("main");
});

it("requires an explicit remote and full branch before preparing a native network review", async () => {
  const request = vi.fn<Bridge["request"]>().mockImplementation(async (r) => {
    if (r.kind === "authentication_settings")
      return {
        kind: "authentication_settings",
        value: { profiles: [], assignments: [], revision: "0" },
      };
    if (r.kind === "remotes")
      return {
        kind: "remotes",
        value: {
          branch: "refs/heads/main",
          config_digest: "d",
          credential_helper_configured: false,
          generation: "g",
          issues: [],
          observed_at_ms: 0,
          proxy_configured: false,
          ssh_command_configured: false,
          tls_verification_disabled: false,
          remotes: [
            {
              name: "origin",
              fetch: [],
              push: [],
              origins: [],
              fetch_refspec_count: 1,
              push_refspec_count: 0,
              issues: [],
            },
          ],
        },
      };
    if (r.kind === "remote_observations")
      return { kind: "remote_observations", value: { items: [], next: null } };
    if (r.kind === "fetch_captures")
      return { kind: "fetch_captures", value: { items: [], next: null } };
    if (r.kind === "execute_reviewed_operation")
      return { kind: "executed", value: { result: {} } };
    return {
      kind: "review",
      value: {
        id: "review",
        epoch: 1,
        expires_at_ms: Date.now() + 600000,
        title: "Review observation",
        operation: "observe_branch",
        summary: "",
        content: "",
      },
    };
  });
  const bridge: Bridge = {
    epoch: 1,
    request,
    capabilities: async () => ({ writes_enabled: true }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: async () => {},
  };
  render(
    <RemoteInspector
      bridge={bridge}
      workspace="ws"
      worktree="repo"
      busy={false}
      enabled
      act={async (action) => action()}
    />,
  );
  await screen.findByRole("region", { name: "Connection summary" });
  const prepare = screen.getByRole("button", {
    name: "Review remote check",
  });
  fireEvent.change(screen.getByLabelText("Remote", { selector: "select" }), {
    target: { value: "origin" },
  });
  expect(prepare).toBeDisabled();
  fireEvent.click(screen.getByText("Advanced branch reference"));
  fireEvent.change(screen.getByLabelText("Full remote branch reference"), {
    target: { value: "refs/heads/release" },
  });
  fireEvent.click(prepare);
  fireEvent.click(
    await screen.findByRole("button", { name: "Observe branch" }),
  );
  await screen.findByText("No recorded observations for this repository.");
  expect(request).toHaveBeenCalledWith({
    kind: "review_remote_observation",
    workspace: "ws",
    worktree: "repo",
    remote: "origin",
    reference: "refs/heads/release",
  });
  expect(request).toHaveBeenCalledWith({
    kind: "remote_observations",
    workspace: "ws",
    worktree: "repo",
    offset: 0,
  });
  expect(
    request.mock.calls.every(([r]) =>
      [
        "remotes",
        "authentication_settings",
        "fetch_captures",
        "review_remote_observation",
        "remote_observations",
        "execute_reviewed_operation",
      ].includes(r.kind),
    ),
  ).toBe(true);
});

it("prepares a branch download only from a completed observation with an OID and keeps ordinary builds gated", async () => {
  const { fixtureEntry } = await import("../testdata");
  const plan = {
    id: "observed",
    workspace: "ws",
    worktree: "repo",
    metadata: fixtureEntry("repo", "repo").metadata,
    remote: "origin",
    reference: "refs/heads/main",
    destination: "https://example.invalid/repo.git",
    transport: "https" as const,
    config_digest: "digest",
    generation: "generation",
    created_at_ms: 0,
    tools: [],
    local_target: null,
    local_binding: null,
  };
  const oid = { format: "sha1" as const, hex: "a".repeat(40) };
  const request = vi.fn<Bridge["request"]>().mockImplementation(async (r) => {
    if (r.kind === "authentication_settings")
      return {
        kind: "authentication_settings",
        value: { profiles: [], assignments: [], revision: "0" },
      };
    if (r.kind === "remotes")
      return {
        kind: "remotes",
        value: {
          branch: "refs/heads/main",
          config_digest: "d",
          generation: "g",
          credential_helper_configured: false,
          ssh_command_configured: false,
          proxy_configured: false,
          tls_verification_disabled: false,
          issues: [],
          remotes: [],
          observed_at_ms: 0,
        },
      };
    if (r.kind === "remote_observations")
      return {
        kind: "remote_observations",
        value: {
          items: [
            { plan, phase: "complete", oid, observed_at_ms: 0, issue: null },
            {
              plan: { ...plan, id: "absent" },
              phase: "complete",
              oid: null,
              observed_at_ms: 0,
              issue: null,
            },
          ],
          next: null,
        },
      };
    if (r.kind === "push_preview")
      return {
        kind: "push_preview",
        value: {
          source_ref: "refs/heads/main",
          source_oid: oid,
          remote: "origin",
          destination: plan.destination,
          destination_ref: "refs/heads/main",
          observed_oid: oid,
          observation_id: plan.id,
          observed_at_ms: 0,
          generated_at_ms: 0,
          generation: "generation",
          config_digest: "digest",
          relation: "up_to_date",
          outgoing_count: 0,
          incoming_count: 0,
          outgoing: [],
          outgoing_truncated: false,
          source_gitlinks: [],
          outgoing_gitlinks: [],
          upstream_matches: false,
        },
      };
    if (r.kind === "fetch_captures")
      return {
        kind: "fetch_captures",
        value: {
          items: [
            {
              plan: {
                ...plan,
                id: "capture",
                expected_oid: oid,
                observation_id: "observed",
              },
              phase: "complete",
              artifact: {
                bundle_digest: "checksum",
                bundle_bytes: 100,
                object_count: 3,
                object_bytes: 200,
              },
              captured_at_ms: null,
              issue: null,
            },
          ],
          next: null,
        },
      };
    if (r.kind === "execute_reviewed_operation")
      return { kind: "executed", value: { result: {} } };
    if (
      r.kind === "review_fetch_capture" ||
      r.kind === "review_fetch_import" ||
      r.kind === "review_upstream_setup"
    )
      return {
        kind: "review",
        value: {
          id: "exact",
          epoch: 1,
          title: "Review",
          summary: "",
          content: "",
          expires_at_ms: Date.now() + 60_000,
          operation: (
            {
              review_fetch_capture: "download_branch",
              review_fetch_import: "import_branch",
              review_upstream_setup: "set_upstream",
            } as const
          )[r.kind],
        },
      };
    return { kind: "done" };
  });
  const bridge: Bridge = {
    epoch: 1,
    request,
    capabilities: async () => ({ writes_enabled: true }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: async () => {},
  };
  const props = {
    bridge,
    workspace: "ws",
    worktree: "repo",
    busy: false,
    act: async (action: () => Promise<void>) => action(),
  };
  const { rerender } = render(<RemoteInspector {...props} enabled />);
  fireEvent.click(screen.getByText("Previous branch checks and downloads"));
  const button = await screen.findByRole("button", {
    name: "Review branch download",
  });
  expect(
    screen.getAllByRole("button", { name: "Review branch download" }),
  ).toHaveLength(1);
  fireEvent.click(button);
  fireEvent.click(
    await screen.findByRole("button", { name: "Download branch" }),
  );
  await screen.findByText("capture");
  expect(request).toHaveBeenCalledWith({
    kind: "review_fetch_capture",
    workspace: "ws",
    worktree: "repo",
    observation: "observed",
  });
  expect(
    screen.getByText(
      /Downloading alone does not update the repository or tracking refs/,
    ),
  ).toBeInTheDocument();
  const upstreamButton = screen.getByRole("button", {
    name: "Review upstream setup",
  });
  fireEvent.click(upstreamButton);
  fireEvent.click(await screen.findByRole("button", { name: "Set upstream" }));
  await vi.waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      kind: "review_upstream_setup",
      workspace: "ws",
      worktree: "repo",
      observation: "observed",
    }),
  );
  const importButton = screen.getByRole("button", {
    name: "Review captured branch import",
  });
  fireEvent.click(importButton);
  fireEvent.click(
    await screen.findByRole("button", { name: "Import captured branch" }),
  );
  await vi.waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      kind: "review_fetch_import",
      workspace: "ws",
      worktree: "repo",
      capture: "capture",
    }),
  );
  rerender(<RemoteInspector {...props} enabled={false} />);
  expect(importButton).toBeDisabled();
  expect(upstreamButton).toBeDisabled();
  const previewButton = screen.getByRole("button", {
    name: "Inspect local push preview",
  });
  expect(previewButton).toBeEnabled();
  fireEvent.click(previewButton);
  await screen.findByRole("region", { name: "Local push comparison" });
  expect(request).toHaveBeenCalledWith({
    kind: "push_preview",
    workspace: "ws",
    worktree: "repo",
    observation: "observed",
  });
  rerender(<RemoteInspector {...props} worktree="other" enabled={false} />);
  expect(
    screen.queryByRole("region", { name: "Local push comparison" }),
  ).toBeNull();

  expect(
    screen.queryByRole("button", { name: "Review branch download" }),
  ).toBeNull();
  expect(
    request.mock.calls.every(([r]) =>
      [
        "remotes",
        "authentication_settings",
        "fetch_captures",
        "remote_observations",
        "review_fetch_capture",
        "execute_reviewed_operation",
        "review_fetch_import",
        "review_upstream_setup",
        "push_preview",
        "fetch_captures",
      ].includes(r.kind),
    ),
  ).toBe(true);
});

it("reviews a fetched upstream before executing Pull and shows its result", async () => {
  const request = vi.fn<Bridge["request"]>(async (r) => {
    if (r.kind === "authentication_settings")
      return {
        kind: "authentication_settings",
        value: { profiles: [], assignments: [], revision: "0" },
      };
    if (r.kind === "remotes")
      return {
        kind: "remotes",
        value: {
          branch: "refs/heads/main",
          upstream_remote: "origin",
          upstream_ref: "refs/heads/main",
          config_digest: "d",
          generation: "g",
          observed_at_ms: 0,
          remotes: [],
          issues: [],
          credential_helper_configured: false,
          ssh_command_configured: false,
          proxy_configured: false,
          tls_verification_disabled: false,
        },
      };
    if (r.kind === "remote_observations")
      return { kind: "remote_observations", value: { items: [], next: null } };
    if (r.kind === "fetch_captures")
      return { kind: "fetch_captures", value: { items: [], next: null } };
    if (r.kind === "review_pull")
      return {
        kind: "review",
        value: {
          id: "pull-review",
          epoch: 1,
          title: "Review Pull",
          summary: "main to origin/main",
          content: "Frozen commits",
          operation: "pull",
          expires_at_ms: Date.now() + 60000,
        },
      };
    return { kind: "executed", value: { result: { phase: "complete" } } };
  });
  render(
    <RemoteInspector
      bridge={{ request } as unknown as Bridge}
      workspace="ws"
      worktree="repo"
      busy={false}
      enabled
      act={async (action) => action()}
    />,
  );
  await screen.findByRole("region", { name: "Connection summary" });
  fireEvent.click(screen.getByRole("button", { name: "Pull…" }));
  fireEvent.click(screen.getByRole("button", { name: "Pull fetched changes" }));
  expect(
    await screen.findByRole("heading", { name: "Review Pull" }),
  ).toBeInTheDocument();
  expect(request).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: "execute_reviewed_operation" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Pull reviewed commit" }));
  expect(await screen.findByText("Pull result: complete")).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith({
    kind: "execute_reviewed_operation",
    operation: "pull",
    id: "pull-review",
  });
});
