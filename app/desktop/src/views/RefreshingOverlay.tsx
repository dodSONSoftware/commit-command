import { useLayoutEffect, useRef, type ReactNode } from "react";

export function RefreshingOverlay({
  open,
  label,
  message = "Refreshing…",
  children,
}: {
  open: boolean;
  label: string;
  message?: string;
  children?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (open) element?.showModal();
    return () => element?.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="refreshing-overlay"
      aria-label={label}
      onCancel={(event) => event.preventDefault()}
    >
      <div role="status" aria-live="polite">
        <span className="workspace-spinner" aria-hidden="true" />
        {message}
      </div>
      {children}
    </dialog>
  );
}
