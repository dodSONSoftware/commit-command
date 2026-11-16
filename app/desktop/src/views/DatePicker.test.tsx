import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { DatePicker } from "./DatePicker";
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
function setup(value = "2026-11-10", min?: string, max?: string) {
  const changed = vi.fn();
  function Harness() {
    const [date, setDate] = useState(value);
    return (
      <DatePicker
        label="Start date"
        value={date}
        min={min}
        max={max}
        onChange={(day) => {
          changed(day);
          setDate(day);
        }}
      />
    );
  }
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Choose start date" }));
  return {
    changed,
    dialog: screen.getByRole("dialog"),
    trigger: screen.getByRole("button", { name: "Choose start date" }),
  };
}
it("distinguishes the selected calendar date from today without local-time date shifts", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-16T00:30:00Z"));
  const { changed, dialog } = setup();
  const selected = within(dialog).getByRole("button", {
    name: "Tuesday, November 10, 2026",
  });
  expect(selected).toHaveAttribute("aria-pressed", "true");
  expect(selected).toHaveFocus();
  const today = within(dialog).getByRole("button", {
    name: "Monday, November 16, 2026",
  });
  expect(today).toHaveAttribute("aria-current", "date");
  expect(today).toHaveAttribute("aria-pressed", "false");
  expect(within(dialog).getByText("Today (UTC): 2026-11-16")).toBeTruthy();
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(today);
  expect(changed).toHaveBeenCalledWith("2026-11-16");
  expect(screen.getByLabelText("Start date")).toHaveValue("2026-11-16");
});
it("supports keyboard month boundaries and chooses exactly the focused date", async () => {
  const { changed, dialog, trigger } = setup("2026-11-30");
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  const nextDay = within(dialog).getByRole("button", {
    name: "Tuesday, December 1, 2026",
  });
  expect(nextDay).toHaveFocus();
  expect(changed).not.toHaveBeenCalled();
  await userEvent.keyboard("{Enter}");
  expect(changed).toHaveBeenCalledWith("2026-12-01");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(trigger).toHaveFocus();
});
it("clamps Page Down to the last valid day in a leap-year month", () => {
  const { dialog } = setup("2024-01-31");
  fireEvent.keyDown(document.activeElement!, { key: "PageDown" });
  expect(
    within(dialog).getByRole("button", { name: "Thursday, February 29, 2024" }),
  ).toHaveFocus();
});
it("honors date bounds for mouse and keyboard and maintains a day tab stop after month navigation", () => {
  const { dialog } = setup("2026-11-10", "2026-11-10", "2026-12-16");
  expect(
    within(dialog).getByRole("button", { name: "Monday, November 9, 2026" }),
  ).toBeDisabled();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
  expect(
    within(dialog).getByRole("button", { name: "Tuesday, November 10, 2026" }),
  ).toHaveFocus();
  fireEvent.click(within(dialog).getByRole("button", { name: "Next month" }));
  expect(
    within(dialog).getByRole("button", { name: "Tuesday, December 1, 2026" }),
  ).toHaveAttribute("tabindex", "0");
  expect(
    within(dialog).getByRole("button", { name: "Thursday, December 17, 2026" }),
  ).toBeDisabled();
  expect(
    within(dialog).getByRole("button", { name: "Next month" }),
  ).toBeDisabled();
});
it("cancels without changing the selected date and restores focus", () => {
  const { dialog, changed, trigger } = setup();
  fireEvent.click(within(dialog).getByRole("button", { name: "Next month" }));
  fireEvent(dialog, new Event("cancel", { bubbles: false, cancelable: true }));
  expect(changed).not.toHaveBeenCalled();
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(trigger);
  expect(screen.getByRole("heading", { name: "November 2026" })).toBeTruthy();
});
it("keeps direct date-only editing available", () => {
  const changed = vi.fn();
  render(<DatePicker label="End date" value="2026-11-10" onChange={changed} />);
  fireEvent.change(screen.getByLabelText("End date"), {
    target: { value: "2026-11-15" },
  });
  expect(changed).toHaveBeenCalledWith("2026-11-15");
});
