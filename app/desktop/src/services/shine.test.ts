import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

it("uses one frame callback and inherited offsets for existing and new controls", async () => {
  const request = vi.fn().mockReturnValue(1);
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.spyOn(performance, "now").mockReturnValue(0);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
  }));
  await import("./shine");
  expect(request).toHaveBeenCalledTimes(1);
  const frame = request.mock.calls[0][0] as FrameRequestCallback;
  frame(1200);
  expect(document.documentElement.style.getPropertyValue("--button-shine-offset")).toBe("0%");
  expect(document.documentElement.style.getPropertyValue("--shine-offset")).toBe("-100%");
  frame(2400);
  expect(
    document.documentElement.style.getPropertyValue("--shine-offset"),
  ).toBe("0%");
  expect(
    document.documentElement.style.getPropertyValue("--shine-text-offset"),
  ).toBe("50%");
  const control = document.createElement("button");
  document.body.append(control);
  expect(request).toHaveBeenCalledTimes(3);
  frame(4000);
  expect(
    document.documentElement.style.getPropertyValue("--shine-offset"),
  ).toBe("-100%");
  control.remove();
});

it("does not start the page pulse when reduced motion is requested", async () => {
  const request = vi.fn();
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
  }));
  await import("./shine");
  expect(request).not.toHaveBeenCalled();
});
