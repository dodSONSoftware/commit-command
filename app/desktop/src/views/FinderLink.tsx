import { useState } from "react";
import type { Bridge } from "../services/bridge";
import type { NativePath } from "../services/response.generated";
import { pathText } from "../stores/model";

export function FinderLink({
  bridge,
  workspace,
  worktree,
  path,
}: {
  bridge: Bridge;
  workspace: string;
  worktree?: string;
  path: NativePath;
}) {
  const [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className="repository-folder-link path"
        title="Open folder in Finder"
        onClick={() => {
          setError("");
          void (async () => {
            try {
              if (!bridge.repositoryPathAction)
                throw new Error("Finder actions are unavailable in this build");
              await bridge.repositoryPathAction(
                { workspace, worktree },
                "open",
              );
            } catch (error) {
              setError(`Could not open folder in Finder: ${String(error)}`);
            }
          })();
        }}
      >
        {pathText(path)}
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
