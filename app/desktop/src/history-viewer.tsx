import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  NativeBridge,
  value,
  type HistoryViewerContext,
} from "./services/bridge";
import { useHistoryView } from "./views/useHistoryView";
import { HistoryDocument } from "./views/HistoryDocument";
import { HistoryModes, HistoryPatch } from "./views/HistoryPreview";
import "./styles/app.css";

declare global {
  interface Window {
    __COMMIT_COMMAND_HISTORY__: HistoryViewerContext & { epoch: number };
  }
}
const context = window.__COMMIT_COMMAND_HISTORY__;
const bridge = new NativeBridge();
bridge.epoch = context.epoch;
document.documentElement.dataset.theme = context.theme;

function Viewer() {
  const [inline, setInline] = useHistoryView(!!context.file);
  const [patch, setPatch] = useState<number[]>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    const { workspace, worktree, commit, file } = context;
    void bridge
      .request({
        kind: "diff",
        workspace,
        worktree,
        mode: inline
          ? {
              ...commit,
              kind: "historical_document",
              original_path: file?.original_path,
            }
          : commit,
        path: file?.path ?? null,
      })
      .then((result) => {
        const diff = value(result, "diff");
        if (live) setPatch(diff.patch);
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [inline, revision]);
  return (
    <main className="history-viewer">
      <header className="history-preview-heading">
        <h1>{context.title}</h1>
        <HistoryModes
          inline={inline}
          singleFile={!!context.file}
          onChange={(next) => {
            if (next !== inline) {
              setPatch(undefined);
              setError("");
              setInline(next);
            }
          }}
        />
        <button
          onClick={() =>
            void getCurrentWebviewWindow()
              .close()
              .catch((e) => setError(String(e)))
          }
        >
          Close
        </button>
      </header>
      {error ? (
        <div role="alert">
          {error}{" "}
          <button
            onClick={() => {
              setError("");
              setRevision(revision + 1);
            }}
          >
            Retry
          </button>
        </div>
      ) : patch ? (
        inline ? (
          <HistoryDocument patch={patch} />
        ) : (
          <HistoryPatch patch={patch} />
        )
      ) : (
        <p role="status">Loading changes…</p>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Viewer />);
