import { createPortal } from "react-dom";
import type { ReactNode } from "react";

export function WorkspacePageHeader({
  target,
  children,
  className = "",
}: {
  target?: HTMLElement | null;
  children: ReactNode;
  className?: string;
}) {
  return target ? (
    createPortal(
      <div className={`workspace-page-header ${className}`}>{children}</div>,
      target,
    )
  ) : (
    <>{children}</>
  );
}
