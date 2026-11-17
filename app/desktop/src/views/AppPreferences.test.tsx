import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { AppPreferencesProvider, RememberedTextarea } from "./AppPreferences";
import type { Bridge } from "../services/bridge";

afterEach(cleanup);

it("resizes repository and shared message fields independently and saves their scope", async () => {
  const request = vi.fn<Bridge["request"]>(async () => ({
    kind: "app_preferences",
    value: {
      textarea_heights: { bulk_message: 400 },
      generation_timeout_seconds: 60,
    },
  }));
  const bridge: Bridge = {
    request,
    epoch: 0,
    capabilities: async () => ({ writes_enabled: false }),
    writeStatus: async () => false,
    pick: async () => null,
    cancel: async () => {},
  };
  render(
    <AppPreferencesProvider bridge={bridge}>
      <RememberedTextarea
        field="bulk_message"
        scope="ws/alpha"
        aria-label="Alpha"
      />
      <RememberedTextarea
        field="bulk_message"
        scope="ws/beta"
        aria-label="Beta"
      />
      <RememberedTextarea
        field="bulk_message"
        scope="ws/shared"
        aria-label="Shared"
      />
    </AppPreferencesProvider>,
  );
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({ kind: "app_preferences" }),
  );
  const alpha = screen.getByLabelText("Alpha");
  const beta = screen.getByLabelText("Beta");
  const shared = screen.getByLabelText("Shared");
  alpha.style.height = "180px";
  fireEvent.pointerUp(window);
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      kind: "save_app_preference",
      change: {
        kind: "textarea_height",
        field: "bulk_message",
        scope: "ws/alpha",
        height: 180,
      },
    }),
  );
  expect(beta.style.height).toBe("");
  expect(shared.style.height).toBe("");
  beta.style.height = "260px";
  fireEvent.pointerUp(window);
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      kind: "save_app_preference",
      change: {
        kind: "textarea_height",
        field: "bulk_message",
        scope: "ws/beta",
        height: 260,
      },
    }),
  );
  expect(alpha.style.height).toBe("180px");
  expect(beta.style.height).toBe("260px");
  expect(shared.style.height).toBe("");
});
