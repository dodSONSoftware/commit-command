import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { UnifiedDiff } from "./UnifiedDiff";
afterEach(cleanup);
it("numbers context, removals and additions across hunks without changing patch text", () => {
  const patch =
    "diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -4,2 +8,2 @@\n same\n-old\n+new\n\\ No newline at end of file\n@@ -20 +30 @@\n-x\n+y\n";
  const { container } = render(<UnifiedDiff patch={patch} />);
  const context = container.querySelector(".diff-context")!;
  expect(context.textContent).toBe("48 same\n");
  expect(container.querySelector(".diff-deletion")?.textContent).toBe(
    "5-old\n",
  );
  expect(container.querySelector(".diff-addition")?.textContent).toBe(
    "9+new\n",
  );
  expect(
    [...container.querySelectorAll(".diff-line-text")]
      .map((line) => line.textContent)
      .join(""),
  ).toBe(patch);
  expect(screen.getByLabelText("Unified diff")).toBeVisible();
});
it("keeps binary, renamed and combined diff metadata readable without invented line numbers", () => {
  const patch =
    "diff --git a/old b/new\nrename from old\nrename to new\nBinary files a/old and b/new differ\n@@@ -1,1 -1,1 +1,1 @@@\n++combined";
  const { container } = render(<UnifiedDiff patch={patch} />);
  expect(container.querySelectorAll(".diff-addition")).toHaveLength(0);
  expect(
    [...container.querySelectorAll(".diff-line-number")].every(
      (line) => line.textContent === "",
    ),
  ).toBe(true);
  expect(screen.getByText("rename to new")).toBeVisible();
});
