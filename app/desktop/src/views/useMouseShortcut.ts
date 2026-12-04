import { useEffect, useRef } from "react";

export function mouseShortcut(button: number) {
  const names = ["Primary", "Middle", "Secondary", "Back", "Forward"];
  return names[button]
    ? `Mouse · ${names[button]}`
    : `Mouse · Button ${button + 1}`;
}

// Claim the whole press so the webview cannot also click, open a menu, or navigate.
export function useMouseShortcut(handle: (event: MouseEvent) => boolean) {
  const claimed = useRef<number | null>(null);
  useEffect(() => {
    function consume(event: MouseEvent) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    function down(event: MouseEvent) {
      claimed.current = null;
      if (!event.defaultPrevented && handle(event)) {
        claimed.current = event.button;
        consume(event);
      }
    }
    function followup(event: MouseEvent) {
      if (
        event.button !== claimed.current ||
        (event.type === "click" && event.detail === 0)
      )
        return;
      consume(event);
      if (event.type === "click" || event.type === "auxclick")
        claimed.current = null;
    }
    window.addEventListener("mousedown", down, true);
    const followups = ["mouseup", "click", "auxclick", "contextmenu"] as const;
    for (const type of followups) window.addEventListener(type, followup, true);
    return () => {
      window.removeEventListener("mousedown", down, true);
      for (const type of followups)
        window.removeEventListener(type, followup, true);
    };
  }, [handle]);
}
