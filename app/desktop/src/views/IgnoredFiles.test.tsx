import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { IgnoredFiles } from "./IgnoredFiles";
import { fixtureEntry } from "../testdata";
import type { Bridge, Payload } from "../services/bridge";
import type { NativePath } from "../services/response.generated";
afterEach(cleanup);
function fixture() {
  let paths: NativePath[] = [
    { encoding: "utf8", value: ".DS_Store" },
    { encoding: "utf8", value: "build/output.log" },
  ];
  const request = vi.fn<Bridge["request"]>(
    async (request): Promise<Payload> => {
      switch (request.kind) {
        case "ignored_files":
          return {
            kind: "ignored_files",
            value: {
              paths: paths.filter(
                (path) =>
                  path.encoding === "utf8" &&
                  path.value.includes(request.filter),
              ),
              complete: true,
              next: null,
            },
          };
        case "unignore_path":
          paths = paths.filter(
            (path) => JSON.stringify(path) !== JSON.stringify(request.path),
          );
          return { kind: "refreshed", value: fixtureEntry("parent", "parent") };
        case "read_gitignore":
          return {
            kind: "gitignore_document",
            value: {
              content: "# local rules\n*.log\n",
              fingerprint: "initial",
              exists: true,
            },
          };
        case "save_gitignore":
          return { kind: "refreshed", value: fixtureEntry("parent", "parent") };
        default:
          throw new Error(`Unexpected request ${request.kind}`);
      }
    },
  );
  const bridge: Bridge = {
    epoch: 1,
    capabilities: async () => ({ writes_enabled: true }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: async () => {},
    request,
  };
  const onChanged = vi.fn();
  const onInspect = vi.fn();
  render(
    <IgnoredFiles
      bridge={bridge}
      workspace="ws"
      worktree="parent"
      revision={1}
      busy={false}
      writeEnabled
      act={async (action) => action()}
      onChanged={onChanged}
      inspectedPath={null}
      onInspect={onInspect}
    />,
  );
  return { request, onChanged, onInspect };
}
async function open() {
  await userEvent.click(
    screen.getByText(/^Ignored files$/, { selector: "summary" }),
  );
  await screen.findByRole("button", { name: "Unignore .DS_Store" });
}
it("starts collapsed, loads ignored files only when opened, filters them and unignores one file", async () => {
  const { request, onChanged } = fixture();
  expect(request).not.toHaveBeenCalled();
  expect(
    screen.getByRole("list", { name: "Ignored file list", hidden: true }),
  ).not.toBeVisible();
  await open();
  fireEvent.change(
    screen.getByRole("searchbox", { name: "Find an ignored file" }),
    { target: { value: "DS" } },
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Unignore build/output.log" }),
    ).toBeNull(),
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Unignore .DS_Store" }),
  );
  expect(await screen.findByText(/Unignored .DS_Store/)).toBeVisible();
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    {
      kind: "unignore_path",
      workspace: "ws",
      worktree: "parent",
      path: { encoding: "utf8", value: ".DS_Store" },
    },
    expect.any(Symbol),
  );
});
it("opens a raw editor and Cancel discards edits without writing", async () => {
  const { request } = fixture();
  await open();
  await userEvent.click(
    screen.getByRole("button", { name: "Edit .gitignore…" }),
  );
  const editor = await screen.findByRole("textbox", {
    name: ".gitignore contents",
  });
  expect(editor).toHaveValue("# local rules\n*.log\n");
  fireEvent.change(editor, { target: { value: "changed" } });
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog", { name: "Edit .gitignore" })).toBeNull();
  expect(
    request.mock.calls.some(([request]) => request.kind === "save_gitignore"),
  ).toBe(false);
});
it("saves the editor with the original fingerprint and refreshes file status", async () => {
  const { request, onChanged } = fixture();
  await open();
  await userEvent.click(
    screen.getByRole("button", { name: "Edit .gitignore…" }),
  );
  fireEvent.change(
    await screen.findByRole("textbox", { name: ".gitignore contents" }),
    { target: { value: "# edited\n*.tmp\n" } },
  );
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(
    await screen.findByText(
      "Saved .gitignore. File status has been refreshed.",
    ),
  ).toBeVisible();
  expect(request).toHaveBeenCalledWith(
    {
      kind: "save_gitignore",
      workspace: "ws",
      worktree: "parent",
      content: "# edited\n*.tmp\n",
      fingerprint: "initial",
    },
    expect.any(Symbol),
  );
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog", { name: "Edit .gitignore" })).toBeNull();
});
it("keeps the editor and draft after a stale-save failure", async () => {
  const { request, onChanged } = fixture();
  const original = request.getMockImplementation()!;
  request.mockImplementation(async (request, owner) => {
    if (request.kind === "save_gitignore")
      throw new Error(".gitignore changed outside this editor");
    return original(request, owner);
  });
  await open();
  await userEvent.click(
    screen.getByRole("button", { name: "Edit .gitignore…" }),
  );
  fireEvent.change(
    await screen.findByRole("textbox", { name: ".gitignore contents" }),
    { target: { value: "keep my draft" } },
  );
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    ".gitignore changed outside this editor",
  );
  expect(
    screen.getByRole("textbox", { name: ".gitignore contents" }),
  ).toHaveValue("keep my draft");
  expect(onChanged).not.toHaveBeenCalled();
});

it("inspects an ignored file without unignoring or writing it", async () => {
  const { request, onChanged, onInspect } = fixture();
  await open();
  await userEvent.click(
    screen.getByRole("button", { name: "Inspect ignored file .DS_Store" }),
  );
  expect(onInspect).toHaveBeenCalledWith({
    encoding: "utf8",
    value: ".DS_Store",
  });
  expect(request.mock.calls.every(([r]) => r.kind === "ignored_files")).toBe(
    true,
  );
  expect(onChanged).not.toHaveBeenCalled();
});
