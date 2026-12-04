import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthenticationSettings } from "./AuthenticationSettings";
import type { Bridge } from "../services/bridge";
import type { Settings } from "../services/response.generated";
afterEach(cleanup);
function setup(
  enabled = true,
  settings: Settings = { revision: "one", profiles: [], assignments: [] },
  picker?: Bridge["pickAuthenticationFile"],
  manager = false,
) {
  const request = vi.fn<Bridge["request"]>(async (r) =>
    r.kind === "authentication_settings"
      ? { kind: "authentication_settings", value: settings }
      : {
          kind: "review",
          value: {
            id: "r",
            epoch: 1,
            expires_at_ms: Date.now() + 600000,
            title: "Review",
            summary: "",
            content: "",
          },
        },
  );
  const bridge: Bridge = {
    epoch: 1,
    request,
    pickAuthenticationFile: picker,
    capabilities: async () => ({ writes_enabled: enabled }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: async () => {},
  };
  render(
    <AuthenticationSettings
      manager={manager}
      bridge={bridge}
      workspace="workspace"
      worktree="worktree"
      remotes={["origin"]}
      busy={false}
      enabled={enabled}
      act={async (action) => action()}
    />,
  );
  return request;
}
it("proposes only nonsecret profile fields, without network or credential requests", async () => {
  const request = setup();
  await screen.findByText("No saved authentication profiles.");
  fireEvent.change(screen.getByLabelText("Profile name"), {
    target: { value: "Gitea" },
  });
  fireEvent.change(screen.getByLabelText("Credential helper executable"), {
    target: { value: "/tools/helper" },
  });
  fireEvent.change(screen.getByLabelText("Nonsecret account"), {
    target: { value: "account" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Review profile settings" }),
  );
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      kind: "review_authentication",
      change: {
        kind: "save",
        id: null,
        name: "Gitea",
        policy: {
          kind: "https",
          helper: "/tools/helper",
          account: "account",
          ca_file: null,
        },
      },
    }),
  );
  expect(request.mock.calls.map(([r]) => r.kind)).toEqual([
    "authentication_settings",
    "review_authentication",
    "authentication_settings",
  ]);
  expect(document.querySelector('input[type="password"]')).toBeNull();
});
it("requires explicit remote and profile selection and keeps assigned profiles from deletion", async () => {
  const request = setup(true, {
    revision: "one",
    profiles: [
      {
        id: "p",
        name: "<img src=x>",
        policy: {
          kind: "https",
          helper: "/tools/helper",
          account: "account",
          ca_file: null,
        },
        tools: [],
      },
    ],
    assignments: [
      {
        workspace: "workspace",
        worktree: "worktree",
        remote: "origin",
        destination: "https://example.invalid/repo.git",
        profile: "p",
      },
    ],
  });
  const assignment = screen.getByRole("button", {
    name: "Review remote assignment",
  });
  await screen.findByText(/Assigned origin/);
  expect(assignment).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Review delete <img src=x>" }),
  ).toBeDisabled();
  expect(document.querySelector("img")).toBeNull();
  fireEvent.change(screen.getByLabelText("Remote for authentication"), {
    target: { value: "origin" },
  });
  fireEvent.change(screen.getByLabelText("Authentication profile"), {
    target: { value: "p" },
  });
  fireEvent.click(assignment);
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      kind: "review_authentication",
      change: {
        kind: "assign",
        workspace: "workspace",
        worktree: "worktree",
        remote: "origin",
        profile: "p",
      },
    }),
  );
});
it("ordinary read-only builds can inspect settings without proposing changes", async () => {
  const request = setup(false);
  await screen.findByText("No saved authentication profiles.");
  expect(
    screen.getByRole("button", { name: "Review profile settings" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Review remote assignment" }),
  ).toBeDisabled();
  expect(request).toHaveBeenCalledTimes(1);
});

it("local suggestions require an explicit choice and never select an account or remote", async () => {
  const request = setup();
  await screen.findByText("No saved authentication profiles.");
  request.mockImplementation(async (r) =>
    r.kind === "authentication_choices"
      ? {
          kind: "authentication_choices",
          value: {
            helpers: [{ label: "macOS Keychain", path: "/tools/keychain" }],
            public_identities: [],
            known_hosts: null,
            agent_socket: null,
            notes: ["No credentials queried"],
          },
        }
      : {
          kind: "authentication_settings",
          value: { revision: "one", profiles: [], assignments: [] },
        },
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Find local authentication tools" }),
  );
  await screen.findByText("No credentials queried");
  expect(screen.getByLabelText("Credential helper executable")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Discovered credential helper"), {
    target: { value: "/tools/keychain" },
  });
  expect(screen.getByLabelText("Credential helper executable")).toHaveValue(
    "/tools/keychain",
  );
  expect(screen.getByLabelText("Nonsecret account")).toHaveValue("");
  expect(
    screen.getByRole("button", { name: "Review remote assignment" }),
  ).toBeDisabled();
  expect(request.mock.calls.map(([r]) => r.kind)).toEqual([
    "authentication_settings",
    "authentication_choices",
  ]);
});
it("native file selection changes only the draft and cancellation preserves its current path", async () => {
  const picker = vi
    .fn<NonNullable<Bridge["pickAuthenticationFile"]>>()
    .mockResolvedValueOnce("/tools/helper's file")
    .mockResolvedValueOnce(null);
  const request = setup(
    true,
    { revision: "one", profiles: [], assignments: [] },
    picker,
  );
  await screen.findByText("No saved authentication profiles.");
  const browse = screen.getByRole("button", {
    name: "Browse credential helper executable…",
  });
  fireEvent.click(browse);
  await waitFor(() =>
    expect(screen.getByLabelText("Credential helper executable")).toHaveValue(
      "/tools/helper's file",
    ),
  );
  fireEvent.click(browse);
  await waitFor(() => expect(picker).toHaveBeenCalledTimes(2));
  expect(screen.getByLabelText("Credential helper executable")).toHaveValue(
    "/tools/helper's file",
  );
  expect(picker).toHaveBeenCalledWith("helper");
  expect(request).toHaveBeenCalledTimes(1);
});

it("shows a newly saved profile without reopening authentication settings", async () => {
  const request = setup();
  await screen.findByText("No saved authentication profiles.");
  request.mockResolvedValueOnce({ kind: "executed", value: { result: {} } });
  request.mockResolvedValueOnce({
    kind: "authentication_settings",
    value: {
      revision: "two",
      assignments: [],
      profiles: [
        {
          id: "new",
          name: "Local Gitea tests",
          tools: [],
          policy: {
            kind: "https",
            helper: "/tools/helper",
            account: "testadmin",
            ca_file: null,
          },
        },
      ],
    },
  });
  fireEvent.change(screen.getByLabelText("Profile name"), {
    target: { value: "Local Gitea tests" },
  });
  fireEvent.change(screen.getByLabelText("Credential helper executable"), {
    target: { value: "/tools/helper" },
  });
  fireEvent.change(screen.getByLabelText("Nonsecret account"), {
    target: { value: "testadmin" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Review profile settings" }),
  );
  expect(
    await screen.findByRole("heading", { name: "Local Gitea tests" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("No saved authentication profiles.")).toBeNull();
});

it("guides a saved SSH profile through agent recovery, assignment and a separate connection check", async () => {
  const settings: Settings = {
    revision: "one",
    assignments: [],
    profiles: [
      {
        id: "gitea",
        name: "Gitea test",
        tools: [],
        policy: {
          kind: "ssh",
          known_hosts: "/fixture/known_hosts",
          public_identity: "/fixture/test.pub",
          agent_socket: "/fixture/agent.sock",
        },
      },
    ],
  };
  const check = vi.fn();
  let agentReady = false;
  const request = vi.fn<Bridge["request"]>(async (r) => {
    if (r.kind === "authentication_settings")
      return {
        kind: "authentication_settings",
        value: structuredClone(settings),
      };
    if (r.kind === "review_authentication") {
      if (r.change.kind === "save") agentReady = true;
      if (r.change.kind === "assign") {
        if (!agentReady)
          throw new Error(
            "io: The SSH agent socket is missing. Start the agent that holds this key, then review and save the SSH profile.",
          );
        settings.assignments = [
          {
            workspace: "ws",
            worktree: "repo",
            remote: "origin",
            profile: "gitea",
            destination: "ssh://git@localhost/repo.git",
          },
        ];
      }
      return { kind: "done" };
    }
    throw new Error("Unexpected request");
  });
  render(
    <AuthenticationSettings
      bridge={{
        epoch: 1,
        request,
        capabilities: async () => ({ writes_enabled: true }),
        writeStatus: async () => false,
        pick: async () => null,
        cancel: async () => {},
      }}
      workspace="ws"
      worktree="repo"
      remotes={["origin"]}
      initialRemote="origin"
      transport="ssh"
      enabled
      busy={false}
      act={async (f) => f()}
      onCheckUpstream={check}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Load profile…" }));
  expect(document.querySelector('input[type="file"]')).toBeNull();
  await waitFor(() =>
    expect(screen.getByLabelText("Authentication profile")).toHaveValue(
      "gitea",
    ),
  );
  expect(screen.queryByLabelText("Credential helper executable")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Review and assign profile" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "/fixture/agent.sock",
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit Gitea test" }));
  expect(screen.getByLabelText(/SSH agent socket/)).toHaveValue(
    "/fixture/agent.sock",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Review profile settings" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Review and assign profile" }),
  );
  const verify = await screen.findByRole("button", {
    name: "Check upstream now",
  });
  expect(check).not.toHaveBeenCalled();
  fireEvent.click(verify);
  expect(check).toHaveBeenCalledOnce();
});

it.each(["/agent", ""])(
  "imports and reviews SSH profiles with socket %j",
  async (agent_socket) => {
    const request = setup(true, undefined, undefined, true);
    await screen.findByText("No saved authentication profiles.");
    expect(screen.queryByLabelText("Remote for authentication")).toBeNull();
    const profile = {
      name: "Imported SSH",
      policy: {
        kind: "ssh",
        known_hosts: "/known",
        public_identity: "/key.pub",
        agent_socket,
      },
    };
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: {
        files: [{ size: 200, text: async () => JSON.stringify(profile) }],
      },
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Profile name")).toHaveValue("Imported SSH"),
    );
    expect(
      request.mock.calls.some(([r]) => r.kind === "review_authentication"),
    ).toBe(false);
    fireEvent.click(
      screen.getByRole("button", { name: "Review profile settings" }),
    );
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith({
        kind: "review_authentication",
        change: { kind: "save", id: null, ...profile },
      }),
    );
  },
);
