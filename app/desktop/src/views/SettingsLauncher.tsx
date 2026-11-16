import { useEffect, useRef, useState } from "react";

/** Block the owner webview while the native owned dialog handles settings. */
export function SettingsLauncher({
  disabled,
  open,
  subscribe,
}: {
  subscribe?: (show: () => void) => Promise<() => void>;
  disabled: boolean;
  open: () => Promise<void>;
}) {
  const guard = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState("");
  const latest = useRef({ open, disabled });
  useEffect(() => {
    latest.current = { open, disabled };
  });
  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    void subscribe?.(() => {
      if (!latest.current.disabled) button.current?.click();
    })
      .then((remove) => {
        if (live) stop = remove;
        else remove();
      })
      .catch((error) => setError(String(error)));
    return () => {
      live = false;
      stop?.();
    };
  }, [subscribe]);
  async function launch() {
    setError("");
    guard.current?.showModal();
    try {
      await open();
    } catch (error) {
      setError(String(error));
    } finally {
      guard.current?.close();
      button.current?.focus();
    }
  }
  return (
    <>
      <button ref={button} disabled={disabled} onClick={() => void launch()}>
        Settings…
      </button>
      <dialog
        className="settings-owner-guard"
        aria-label="Settings is open"
        ref={guard}
        onCancel={(event) => {
          event.preventDefault();
          void open().catch((error) => setError(String(error)));
        }}
      >
        <span className="sr-only">
          Close Settings to return to the workspace.
        </span>
      </dialog>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
