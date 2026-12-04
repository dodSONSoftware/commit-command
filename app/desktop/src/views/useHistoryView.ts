import { useSyncExternalStore } from "react";

const key = "commit-command.history-view";
const changed = "commit-command-history-view-changed";
const readInline = () => localStorage.getItem(key) === "inline";

function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) notify();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(changed, notify);
  window.addEventListener("focus", notify);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(changed, notify);
    window.removeEventListener("focus", notify);
  };
}

function saveInline(inline: boolean) {
  localStorage.setItem(key, inline ? "inline" : "patch");
  // The browser sends storage events only to the other windows.
  window.dispatchEvent(new Event(changed));
}

export function useHistoryView(singleFile: boolean) {
  const prefersInline = useSyncExternalStore(subscribe, readInline);
  return [singleFile && prefersInline, saveInline] as const;
}
