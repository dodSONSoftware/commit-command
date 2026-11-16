import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { RepositoryPaneDivider } from "./RepositoryPaneDivider";
afterEach(cleanup);
function Panes() {
  const [left, setLeft] = useState(25);
  const [right, setRight] = useState(28);
  return (
    <>
      <RepositoryPaneDivider
        label="File list width"
        value={left}
        onChange={setLeft}
      />
      <RepositoryPaneDivider
        label="Commit panel width"
        value={right}
        onChange={setRight}
        fromRight
      />
    </>
  );
}
it("resizes both panes by keyboard with bounded sizes and the correct right-hand direction", () => {
  render(<Panes />);
  const left = screen.getByRole("separator", { name: "File list width" });
  const right = screen.getByRole("separator", { name: "Commit panel width" });
  fireEvent.keyDown(left, { key: "ArrowRight" });
  expect(left).toHaveAttribute("aria-valuenow", "27");
  fireEvent.keyDown(right, { key: "ArrowRight" });
  expect(right).toHaveAttribute("aria-valuenow", "26");
  fireEvent.keyDown(left, { key: "Home" });
  fireEvent.keyDown(left, { key: "ArrowLeft" });
  expect(left).toHaveAttribute("aria-valuenow", "20");
  fireEvent.keyDown(right, { key: "End" });
  fireEvent.keyDown(right, { key: "ArrowLeft" });
  expect(right).toHaveAttribute("aria-valuenow", "40");
});
