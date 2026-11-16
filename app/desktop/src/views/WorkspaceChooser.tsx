import { useId, useRef } from "react";
import type { Workspace } from "../services/response.generated";
import { pathText } from "../stores/model";

export function WorkspaceChooser({
  workspaces,
  active,
  disabled,
  onChoose,
  onOpen,
  onManage,
}: {
  workspaces: Workspace[];
  active: string | null;
  disabled: boolean;
  onChoose: (id: string) => Promise<void>;
  onOpen: () => Promise<void>;
  onManage: () => Promise<void>;
}) {
  const description = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = workspaces.find((workspace) => workspace.id === active);
  return (
    <>
      <button
        ref={trigger}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-label="Choose workspace"
        aria-describedby={description}
        title={current ? pathText(current.display_root) : undefined}
        onClick={() => dialog.current?.showModal()}
      >
        {current?.name ?? "Choose workspace…"}
      </button>
      <span id={description} className="sr-only">
        {current
          ? `Current workspace ${current.name}, ${pathText(current.display_root)}`
          : "No workspace selected"}
      </span>
      <dialog
        ref={dialog}
        className="workspace-chooser"
        aria-labelledby="workspace-chooser-title"
        onClose={() => trigger.current?.focus()}
      >
        <h2 id="workspace-chooser-title">Choose a workspace</h2>
        <div className="workspace-choice-list">
          {workspaces.map((workspace) => (
            <button
              key={workspace.id}
              aria-current={workspace.id === active ? "true" : undefined}
              onClick={() => {
                dialog.current?.close();
                void onChoose(workspace.id);
              }}
            >
              <strong>
                {workspace.name}
                {workspace.id === active && " · Current"}
              </strong>
              <span>{pathText(workspace.display_root)}</span>
            </button>
          ))}
          {workspaces.length === 0 && (
            <p>Open a folder to save your first workspace.</p>
          )}
        </div>
        <footer>
          <button
            onClick={() => {
              dialog.current?.close();
              void onOpen();
            }}
          >
            Open folder…
          </button>
          <button
            onClick={() => {
              dialog.current?.close();
              void onManage();
            }}
          >
            Manage workspaces…
          </button>
          <button autoFocus onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </footer>
      </dialog>
    </>
  );
}
