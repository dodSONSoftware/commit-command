import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Bridge } from "../services/bridge";
import { AiSettings } from "./AiSettings";
beforeEach(() => {
  localStorage.clear();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(cleanup);
function fixture(
  onUiScaleChange = vi
    .fn<(n: number) => Promise<void>>()
    .mockResolvedValue(undefined),
) {
  const bridge = {
    request: vi.fn().mockRejectedValue(new Error("Unavailable")),
  } as unknown as Bridge;
  render(
    <AiSettings
      bridge={bridge}
      workspace={null}
      disabled={false}
      uiScale={125}
      onUiScaleChange={onUiScaleChange}
    />,
  );
  return { user: userEvent.setup(), onUiScaleChange };
}
it("lists the settings sections, with keyboard navigation", async () => {
  const { user } = fixture();
  await user.click(screen.getByRole("button", { name: "Settings…" }));
  expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
    "Appearance",
    "AI",
    "Authentication profiles",
    "Workspaces",
  ]);
  await user.click(screen.getByRole("tab", { name: "AI" }));
  expect(screen.getByRole("heading", { name: "AI" })).toBeInTheDocument();
  await user.keyboard("{Home}");
  expect(screen.getByRole("tab", { name: "Appearance" })).toHaveFocus();
  expect(
    screen.queryByText(/AI profiles|advanced AI|configuration backups/i),
  ).toBeNull();
});
it("records, remembers and clears the Back shortcut", async () => {
  const { user } = fixture();
  const open = () => user.click(screen.getByRole("button", { name: "Settings…" }));
  const recorder = () => screen.getByRole("button", { name: "Set Back shortcut" });
  await open();
  expect(recorder()).toHaveTextContent("Unassigned");
  await user.click(recorder());
  fireEvent.keyDown(recorder(), { key: "[", metaKey: true });
  await user.click(screen.getByRole("button", { name: "Close settings" }));
  await open();
  expect(recorder()).toHaveTextContent("Command + [");
  await user.click(recorder());
  await user.keyboard("{Escape}");
  expect(recorder()).toHaveTextContent("Command + [");
  await user.click(screen.getByRole("button", { name: "Clear shortcut" }));
  expect(recorder()).toHaveTextContent("Unassigned");
});
it.each(["Primary", "Middle", "Secondary", "Back", "Forward"].map((name, button) => ({ name, button })))(
  "records and remembers the $name mouse button", async ({ name, button }) => {
    const { user } = fixture();
    const open = () => user.click(screen.getByRole("button", { name: "Settings…" }));
    const recorder = () => screen.getByRole("button", { name: "Set Back shortcut" });
    await open();
    await user.click(recorder());
    expect(recorder()).toHaveTextContent("mouse button");
    fireEvent.mouseDown(recorder(), { button });
    fireEvent.mouseUp(recorder(), { button });
    if (button === 0) fireEvent.click(recorder(), { button, detail: 1 });
    expect(recorder()).toHaveTextContent("Mouse · " + name);
    await user.click(screen.getByRole("button", { name: "Close settings" }));
    await open();
    expect(recorder()).toHaveTextContent("Mouse · " + name);
  },
);
it("changes scale live, resets, and reports a failed save", async () => {
  const { user, onUiScaleChange } = fixture();
  await user.click(screen.getByRole("button", { name: "Settings…" }));
  const slider = screen.getByRole("slider", { name: "UI scale" });
  fireEvent.input(slider, { target: { value: "150" } });
  await waitFor(() => expect(onUiScaleChange).toHaveBeenLastCalledWith(150));
  await user.click(
    screen.getByRole("button", { name: "Reset UI scale to 100%" }),
  );
  await waitFor(() => expect(onUiScaleChange).toHaveBeenLastCalledWith(100));
  onUiScaleChange.mockRejectedValueOnce(new Error("Scale save failed"));
  fireEvent.input(slider, { target: { value: "200" } });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Scale save failed",
  );
});
it("keeps errors in a top-level banner outside the scrolling settings content", async () => {
  const { user } = fixture();
  await user.click(screen.getByRole("button", { name: "Settings…" }));
  await user.click(screen.getByRole("tab", { name: "AI" }));
  const banner = await screen.findByRole("alert");
  expect(banner).toHaveClass("error", "settings-error-banner");
  expect(banner.closest(".settings-content")).toBeNull();
  expect(banner.parentElement).toBe(screen.getByRole("dialog"));
  expect(banner.previousElementSibling?.tagName).toBe("HEADER");
  await user.click(screen.getByRole("tab", { name: "AI" }));
  expect(screen.getByRole("alert")).toBe(banner);
});

it("removes selected workspace definitions and can clear the rest directly", async () => {
  const user = userEvent.setup();
  const request = vi.fn(async (input: { kind: string }) => {
    if (input.kind === "workspaces")
      return {
        kind: "workspaces",
        value: {
          workspaces: ["alpha", "beta", "gamma"].map((id) => ({
            id,
            name: id,
            display_root: { encoding: "utf8", value: "/" + id },
          })),
        },
      };
    if (input.kind === "remove") return { kind: "done" };
    throw new Error("Unavailable");
  });
  const changed = vi.fn().mockResolvedValue(undefined);
  render(
    <AiSettings
      standalone
      bridge={{ request } as unknown as Bridge}
      disabled={false}
      workspace="alpha"
      onWorkspacesChanged={changed}
    />,
  );
  await user.click(screen.getByRole("tab", { name: "Workspaces" }));
  await user.click(await screen.findByLabelText("Select all"));
  await user.click(screen.getByLabelText(/beta/));
  await user.click(screen.getByRole("button", { name: "Remove selected" }));
  expect(screen.queryByLabelText(/alpha/)).toBeNull();
  expect(screen.queryByLabelText(/gamma/)).toBeNull();
  expect(screen.getByLabelText(/beta/)).not.toBeChecked();
  await user.click(
    screen.getByRole("button", { name: "Remove all saved workspaces" }),
  );
  expect(await screen.findByText("No saved workspaces.")).toBeInTheDocument();
  expect(
    request.mock.calls.filter(([r]) => r.kind === "remove").map(([r]) => r),
  ).toEqual(
    ["alpha", "gamma", "beta"].map((workspace) => ({
      kind: "remove",
      workspace,
    })),
  );
  expect(changed).toHaveBeenCalledTimes(2);
});
it("remembers the last pane, honors explicit navigation, and reports pane title changes", async () => {
  const request = vi.fn().mockRejectedValue(new Error("Unavailable"));
  const bridge = { request } as unknown as Bridge;
  const title = vi.fn();
  const first = render(
    <AiSettings
      standalone
      bridge={bridge}
      disabled={false}
      workspace={null}
      onSectionChange={title}
    />,
  );
  await userEvent.click(screen.getByRole("tab", { name: "Workspaces" }));
  expect(title).toHaveBeenLastCalledWith("workspaces");
  first.unmount();
  const second = render(
    <AiSettings standalone bridge={bridge} disabled={false} workspace={null} />,
  );
  expect(screen.getByRole("tab", { name: "Workspaces" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  second.unmount();
  render(
    <AiSettings
      standalone
      initialSection="appearance"
      bridge={bridge}
      disabled={false}
      workspace={null}
    />,
  );
  expect(screen.getByRole("tab", { name: "Appearance" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});
it("edits scale as a number, associates validation, and retries a failed automatic save", async () => {
  const save = vi
    .fn<(n: number) => Promise<void>>()
    .mockRejectedValueOnce(new Error("Scale save failed"))
    .mockResolvedValue(undefined);
  const { user } = fixture(save);
  await user.click(screen.getByRole("button", { name: "Settings…" }));
  const input = screen.getByRole("spinbutton", { name: "UI scale percentage" });
  fireEvent.change(input, { target: { value: "150" } });
  fireEvent.blur(input);
  await screen.findByText("Couldn’t save changes.");
  expect(input).toHaveAttribute("aria-invalid", "true");
  await user.click(screen.getByRole("button", { name: "Retry saving" }));
  await screen.findByText("Saved · Changes save automatically.");
  expect(save).toHaveBeenLastCalledWith(150);
  fireEvent.change(input, { target: { value: "201" } });
  fireEvent.blur(input);
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText(/Enter a scale from 75%/)).toBeVisible();
  expect(save).toHaveBeenCalledTimes(2);
});
it("waits for Appearance saves before closing and keeps failed changes available for retry", async () => {
  let fail!: (error: Error) => void;
  const save = vi
    .fn<(n: number) => Promise<void>>()
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    )
    .mockResolvedValue(undefined);
  const close = vi.fn();
  let flush = async () => true;
  render(
    <AiSettings
      standalone
      bridge={{ request: vi.fn() } as unknown as Bridge}
      initialSection="appearance"
      workspace={null}
      disabled={false}
      uiScale={100}
      onUiScaleChange={save}
      onRequestClose={close}
      onFlushReady={(callback) => {
        flush = callback;
      }}
    />,
  );
  fireEvent.input(screen.getByRole("slider", { name: "UI scale" }), {
    target: { value: "150" },
  });
  await screen.findByText("Saving…");
  await userEvent.click(screen.getByRole("button", { name: "Close settings" }));
  expect(close).not.toHaveBeenCalled();
  fail(new Error("Could not persist scale"));
  await screen.findByText("Couldn’t save changes.");
  expect(await flush()).toBe(false);
  expect(close).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Retry saving" }));
  await screen.findByText("Saved · Changes save automatically.");
  expect(await flush()).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: "Close settings" }));
  expect(close).toHaveBeenCalledOnce();
});
