import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { HistoryInspector } from "./HistoryInspector";
import type { Bridge, Payload } from "../services/bridge";
import type { Commit, NativePath } from "../services/response.generated";
afterEach(cleanup);
const encode = (s: string) => Array.from(new TextEncoder().encode(s));
const oid = { format: "sha1" as const, hex: "1".repeat(40) };
const parent = { ...oid, hex: "2".repeat(40) };
const second = { ...oid, hex: "3".repeat(40) };
const file: NativePath = { encoding: "utf8", value: "one.txt" };
const commit: Commit = {
  oid,
  tree: oid,
  parents: [],
  author: encode("Tester <test@example.invalid> 1 +0000"),
  committer: encode("Tester <test@example.invalid> 1 +0000"),
  author_time: 1,
  committer_time: 1,
  message: encode("Subject\n\nMessage body"),
};
function setup(parents: Commit["parents"] = [], allPatch = "All patches") {
  const request = vi.fn<Bridge["request"]>(async (r) => {
    if (r.kind === "commit")
      return { kind: "commit", value: { ...commit, parents } };
    if (r.kind === "diff")
      return {
        kind: "diff",
        value: {
          complete: true,
          files: [
            { path: file, change: "A", old_mode: "000000", new_mode: "100644" },
          ],
          generation: "g",
          observed_at_ms: 1,
          mode: r.mode,
          patch: encode(r.path ? "File patch" : allPatch),
        },
      };
    throw new Error("Unexpected request");
  });
  const bridge: Bridge = {
    epoch: 1,
    request,
    capabilities: async () => ({ writes_enabled: true }),
    writeStatus: async () => true,
    pick: async () => null,
    cancel: async () => {},
  };
  const run = (action: () => Promise<void>) => action();
  function Harness() {
    const [comparisonParent, setParent] = useState<string | null>(null);
    return (
      <HistoryInspector
        bridge={bridge}
        act={run}
        workspace="ws"
        worktree="wt"
        oid={oid.hex}
        parent={comparisonParent}
        onParent={setParent}
      />
    );
  }
  return { request, Harness };
}
it("shows structured metadata and scopes file diffs while retaining the complete file list", async () => {
  const { request, Harness } = setup();
  render(<Harness />);
  await screen.findByText("All patches");
  expect(screen.getByRole("heading", { name: "Subject" })).toBeTruthy();
  expect(screen.getByText("Message body")).toBeTruthy();
  expect(
    screen.getByText(/Initial commit — compared with an empty tree/),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "one.txt · Added" }));
  await screen.findByText("File patch");
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      kind: "diff",
      path: file,
      mode: { kind: "historical", commit: oid, parent: null },
    }),
  );
  expect(
    screen.getByRole("button", { name: "one.txt · Added" }),
  ).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "All files (1)" }));
  await screen.findByText("All patches");
});
it("changes merge parents before loading the new comparison and discards late file responses", async () => {
  const { request, Harness } = setup([parent, second]);
  const original = request.getMockImplementation()!;
  let finish!: (p: Payload) => void;
  request.mockImplementation((r) =>
    r.kind === "diff" && r.path
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : original(r),
  );
  render(<Harness />);
  await screen.findByText("All patches");
  fireEvent.click(screen.getByRole("button", { name: "one.txt · Added" }));
  await waitFor(() => expect(finish).toBeDefined());
  expect(screen.queryByText("All patches")).toBeNull();
  fireEvent.change(screen.getByLabelText("Comparison parent"), {
    target: { value: second.hex },
  });
  await screen.findByText("All patches");
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      mode: { kind: "historical", commit: oid, parent: second },
      path: null,
    }),
  );
  await act(async () =>
    finish({
      kind: "diff",
      value: {
        complete: true,
        files: [],
        generation: "g",
        observed_at_ms: 1,
        mode: { kind: "historical", commit: oid, parent },
        patch: encode("Stale file patch"),
      },
    }),
  );
  expect(screen.queryByText("Stale file patch")).toBeNull();
});
it("offers local retry and reports incomplete comparisons", async () => {
  const { request, Harness } = setup();
  const original = request.getMockImplementation()!;
  let fail = true;
  request.mockImplementation(async (r) => {
    if (r.kind === "diff" && fail) {
      fail = false;
      throw new Error("Read failed");
    }
    const result = await original(r);
    if (result.kind === "diff") result.value.complete = false;
    return result;
  });
  render(<Harness />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Retry comparison" }));
  await screen.findByText("All patches");
  expect(screen.getByText(/This comparison is partial/)).toBeTruthy();
});
it("copies the full object ID and reports clipboard failure without losing details", async () => {
  const { Harness } = setup();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(<Harness />);
  await screen.findByText("All patches");
  fireEvent.click(screen.getByRole("button", { name: "Copy full ID" }));
  await screen.findByText("Commit ID copied");
  expect(writeText).toHaveBeenCalledWith(oid.hex);
  writeText.mockRejectedValue(new Error("Denied"));
  fireEvent.click(screen.getByRole("button", { name: "Copy full ID" }));
  await screen.findByText(/Could not copy/);
});

it("colors unified diff hunks while preserving patch text and file headers", async () => {
  const patch = "--- a/file\n+++ b/file\n@@ -1 +1 @@\n-old\n+new\n";
  const { Harness } = setup([], patch);
  render(<Harness />);
  const diff = await screen.findByLabelText("Commit diff");
  expect(diff.textContent).toBe(patch);
  expect(diff.querySelector(".patch-addition")?.textContent).toBe("+new\n");
  expect(diff.querySelector(".patch-deletion")?.textContent).toBe("-old\n");
  expect(diff.querySelector(".patch-hunk")?.textContent).toBe("@@ -1 +1 @@\n");
});
