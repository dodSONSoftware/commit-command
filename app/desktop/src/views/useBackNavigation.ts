import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { DesktopState } from "../services/response.generated";
import {
  initialActivityState,
  repositoryView,
  updateTab,
} from "../stores/model";
import { readBackShortcut, shortcutFor } from "./BackShortcut";

import { mouseShortcut, useMouseShortcut } from "./useMouseShortcut";

function locationOf(nav: DesktopState) {
  const destination = nav.destination ?? "repositories";
  if (destination === "activity")
    return {
      destination,
      activity: {
        ...initialActivityState,
        period: "week",
        selected_day: null,
        ...nav.activity,
      },
    } as const;
  const tab =
    destination === "repositories" &&
    nav.tabs.find((t) => t.worktree === nav.active_tab);
  if (!tab) return { destination } as const;
  const view = repositoryView(nav);
  const detail =
    view === "history"
      ? {
          commit: tab.commit ?? null,
          parent: tab.parent ?? null,
          filter: tab.filter,
        }
      : view === "changes"
        ? { path: tab.path ?? null, source: tab.source }
        : {};
  return { destination, worktree: tab.worktree, view, detail } as const;
}
type Location = ReturnType<typeof locationOf>;

export function useBackNavigation(
  workspace: string | null,
  nav: DesktopState,
  setNav: Dispatch<SetStateAction<DesktopState>>,
  disabled: boolean,
) {
  const stack = useRef<Location[]>([]);
  const previous = useRef<{ workspace: string; location: Location } | null>(
    null,
  );
  const [activityRevision, setActivityRevision] = useState(0);
  const [available, setAvailable] = useState(false);
  useLayoutEffect(() => {
    const location = locationOf(nav);
    if (!workspace || previous.current?.workspace !== workspace)
      stack.current = [];
    else {
      if (
        JSON.stringify(location) !== JSON.stringify(previous.current.location)
      )
        stack.current.push(previous.current.location);
      stack.current = stack.current.filter(
        (stop) =>
          !stop.worktree || nav.tabs.some((t) => t.worktree === stop.worktree),
      );
    }
    while (
      stack.current.length &&
      JSON.stringify(stack.current[stack.current.length - 1]) ===
        JSON.stringify(location)
    )
      stack.current.pop();
    previous.current = workspace ? { workspace, location } : null;
    setAvailable(stack.current.length > 0);
  }, [workspace, nav]);

  function back() {
    if (!workspace || disabled || document.querySelector("dialog[open]"))
      return;
    const stop = stack.current.pop();
    if (!stop) return;
    previous.current = { workspace, location: stop };
    if (stop.activity) setActivityRevision((revision) => revision + 1);
    setNav((current) => {
      if (stop.worktree)
        return updateTab(
          {
            ...current,
            destination: "repositories",
            active_tab: stop.worktree,
          },
          stop.worktree,
          { view: stop.view, ...stop.detail },
        );
      if (stop.activity)
        return { ...current, destination: "activity", activity: stop.activity };
      return {
        ...current,
        destination: stop.destination,
        active_tab:
          stop.destination === "repositories" ? null : current.active_tab,
      };
    });
  }
  useMouseShortcut((event) => {
    if (
      !available ||
      disabled ||
      document.querySelector("dialog[open]") ||
      readBackShortcut() !== mouseShortcut(event.button)
    )
      return false;
    // A primary-button binding still leaves controls, editors, and links usable.
    if (
      event.button === 0 &&
      event.target instanceof Element &&
      event.target.closest(
        'button, a, input, select, textarea, label, summary, [role="button"], [role="tab"], [role="textbox"], [role="link"], [tabindex], [contenteditable="true"]',
      )
    )
      return false;
    back();
    return true;
  });
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (
        !available ||
        disabled ||
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        document.querySelector("dialog[open]") ||
        (event.target instanceof Element &&
          event.target.closest(
            'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]',
          ))
      )
        return;
      const binding = readBackShortcut();
      if (!binding || shortcutFor(event) !== binding) return;
      event.preventDefault();
      back();
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });
  return { back, activityRevision, available: available && !disabled };
}
