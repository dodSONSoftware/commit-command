import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { WorkspaceSettings } from "./WorkspaceSettings";
import { fixtureWorkspace } from "../testdata";
import type { Bridge, Payload } from "../services/bridge";
import type { Request } from "../services/request.generated";

afterEach(cleanup);
it("creates an explicitly named separate workspace from Settings without activating it", async () => {
  const requests: Request[] = [];
  let separate = false;
  const onChanged = vi.fn(async () => {});
  const bridge: Bridge = {
    epoch: 1,
    capabilities: async () => ({ writes_enabled: true }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: async () => {},
    request: async (request): Promise<Payload> => {
      requests.push(request);
      if (request.kind === "create_separate_workspace") {
        separate = true;
        return { kind: "done" };
      }
      if (request.kind === "workspaces")
        return {
          kind: "workspaces",
          value: {
            active: "ws",
            workspaces: [
              fixtureWorkspace,
              ...(separate
                ? [
                    {
                      ...fixtureWorkspace,
                      id: "separate",
                      name: "Release work",
                    },
                  ]
                : []),
            ],
            recovery: [],
            fetch_import_recovery: [],
            upstream_recovery: [],
          },
        };
      throw new Error(`Unexpected request ${request.kind}`);
    },
  };
  render(
    <WorkspaceSettings
      bridge={bridge}
      onChanged={onChanged}
      trackChange={(change) => {
        void change;
      }}
    />,
  );
  await userEvent.click(
    await screen.findByRole("checkbox", { name: /Fixture workspace/ }),
  );
  await userEvent.click(
    screen.getByText("Create a separate workspace for the same folder"),
  );
  await userEvent.type(
    screen.getByRole("textbox", { name: "New workspace name" }),
    "Release work",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Create separate workspace" }),
  );
  expect(await screen.findByText(/Created Release work/)).toBeVisible();
  expect(requests).toContainEqual({
    kind: "create_separate_workspace",
    workspace: "ws",
    name: "Release work",
  });
  expect(requests.some((request) => request.kind === "activate")).toBe(false);
  await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
});
it("identifies the current workspace, counts selections and opens its saved folder in Finder", async () => {
  const folder = vi.fn(async () => {});
  const bridge = {
    repositoryPathAction: folder,
    request: vi.fn(async () => ({
      kind: "workspaces",
      value: { active: "ws", workspaces: [fixtureWorkspace] },
    })),
  } as unknown as Bridge;
  render(<WorkspaceSettings bridge={bridge} trackChange={() => {}} />);
  expect(await screen.findByText("Current workspace")).toBeVisible();
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Select Fixture workspace" }),
  );
  expect(screen.getByText("1 of 1 selected")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "/tmp/project" }));
  expect(folder).toHaveBeenCalledWith(
    { workspace: "ws", worktree: undefined },
    "open",
  );
  expect(
    screen.getByRole("button", { name: "Remove all saved workspaces" }),
  ).toBeEnabled();
});
