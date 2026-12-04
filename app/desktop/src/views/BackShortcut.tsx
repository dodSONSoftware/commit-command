import { useState } from "react";

import { mouseShortcut, useMouseShortcut } from "./useMouseShortcut";

const storageKey = "commit-command.navigation.back";
export const readBackShortcut = () => localStorage.getItem(storageKey) ?? "";

export function shortcutFor(
  event: Pick<
    KeyboardEvent,
    "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "isComposing"
  >,
) {
  if (
    event.isComposing ||
    [
      "Meta",
      "Control",
      "Alt",
      "Shift",
      "Tab",
      "Escape",
      "Dead",
      "Process",
      "Unidentified",
      "CapsLock",
    ].includes(event.key)
  )
    return "";
  return [
    event.ctrlKey && "Ctrl",
    event.altKey && "Option",
    event.shiftKey && "Shift",
    event.metaKey && "Command",
    event.key === " "
      ? "Space"
      : event.key.length === 1
        ? event.key.toUpperCase()
        : event.key,
  ]
    .filter(Boolean)
    .join(" + ");
}

export function BackShortcut() {
  const [binding, setBinding] = useState(readBackShortcut);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  function save(value: string) {
    try {
      if (value) localStorage.setItem(storageKey, value);
      else localStorage.removeItem(storageKey);
      setBinding(value);
      setError("");
    } catch {
      setError("Could not save the Back shortcut on this computer.");
    }
    setRecording(false);
  }
  useMouseShortcut((event) => {
    if (!recording) return false;
    save(mouseShortcut(event.button));
    return true;
  });
  return (
    <fieldset>
      <legend>Navigation</legend>
      <button
        type="button"
        aria-label="Set Back shortcut"
        onClick={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(event) => {
          if (!recording || event.key === "Tab") return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Escape") return setRecording(false);
          const value = shortcutFor(event.nativeEvent);
          if (value && !event.repeat) save(value);
        }}
      >
        {recording
          ? "Press a key, shortcut, or mouse button… (Esc to cancel)"
          : "Back shortcut · " + (binding || "Unassigned")}
      </button>{" "}
      {binding && (
        <button type="button" onClick={() => save("")}>
          Clear shortcut
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
