import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CopyFileName } from "./CopyFileName";
afterEach(cleanup);
it("copies the displayed filename exactly and announces success", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(<CopyFileName name="nested/doc-1.txt" />);
  fireEvent.click(
    screen.getByRole("button", { name: "Copy filename nested/doc-1.txt" }),
  );
  expect(await screen.findByText("Filename copied")).toBeVisible();
  expect(writeText).toHaveBeenCalledWith("nested/doc-1.txt");
});
it("reports clipboard failure", async () => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) },
  });
  render(<CopyFileName name="doc-1.txt" />);
  fireEvent.click(
    screen.getByRole("button", { name: "Copy filename doc-1.txt" }),
  );
  expect(await screen.findByText(/Could not copy filename/)).toBeVisible();
});
