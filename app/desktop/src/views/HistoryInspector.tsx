import { useEffect, useRef, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import type { Commit, Diff } from "../services/response.generated";
import { bytes, pathText } from "../stores/model";

import { HistoryPatch, HistoryModes } from "./HistoryPreview";
import { useHistoryView } from "./useHistoryView";
import { HistoryDocument } from "./HistoryDocument";

export function commitIdentity(raw: number[]) {
  return bytes(raw).replace(/ -?\d+ [+-]\d{4}$/, "") || "Unknown author";
}
const date = (seconds: number) => new Date(seconds * 1000).toLocaleString();
const changeLabel = (change: string) =>
  ({
    A: "Added",
    M: "Modified",
    D: "Deleted",
    R: "Renamed",
    C: "Copied",
    T: "Type changed",
    U: "Unmerged",
  })[change[0]] ?? change;

type Context = {
  bridge: Bridge;
  act: (action: () => Promise<void>) => Promise<void>;
  workspace: string;
  worktree: string;
};

export function HistoryInspector({
  bridge,
  act,
  workspace,
  worktree,
  oid,
  parent,
  onParent,
}: Context & {
  oid?: string | null;
  parent?: string | null;
  onParent: (parent: string) => void;
}) {
  const [commit, setCommit] = useState<Commit | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [copyStatus, setCopyStatus] = useState("");
  useEffect(() => {
    if (!oid) return;
    let live = true;
    void act(async () => {
      try {
        const result = value(
          await bridge.request({ kind: "commit", workspace, worktree, oid }),
          "commit",
        );
        if (live) setCommit(result);
      } catch (e) {
        if (live) setError(String(e));
      }
    });
    return () => {
      live = false;
    };
  }, [bridge, act, workspace, worktree, oid, revision]);
  if (!oid)
    return (
      <div className="history-inspector">
        <p>Select a commit for its exact message, parents and changes.</p>
      </div>
    );
  if (error)
    return (
      <div className="history-inspector">
        <p role="alert">Could not load commit: {error}</p>
        <button
          onClick={() => {
            setError("");
            setRevision(revision + 1);
          }}
        >
          Retry commit
        </button>
      </div>
    );
  if (!commit)
    return (
      <div className="history-inspector">
        <p role="status">Loading commit…</p>
      </div>
    );
  const message = bytes(commit.message);
  const newline = message.indexOf("\n");
  const selectedParent = parent
    ? commit.parents.find((p) => p.hex === parent)
    : commit.parents[0];
  return (
    <article className="history-inspector" aria-label="Commit details">
      <h2>{newline < 0 ? message : message.slice(0, newline)}</h2>
      {newline >= 0 && message.slice(newline).trim() && (
        <p className="commit-message-body">{message.slice(newline).trim()}</p>
      )}
      <dl className="commit-metadata">
        <dt>Author</dt>
        <dd>{commitIdentity(commit.author)}</dd>
        <dt>Authored</dt>
        <dd>{date(commit.author_time)}</dd>
        <dt>Commit</dt>
        <dd>
          <code>{commit.oid.hex.slice(0, 12)}</code>{" "}
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(commit.oid.hex);
                setCopyStatus("Commit ID copied");
              } catch {
                setCopyStatus(
                  "Could not copy. Select the full ID in Technical details to copy it.",
                );
              }
            }}
          >
            Copy full ID
          </button>
          <span role="status">{copyStatus}</span>
        </dd>
      </dl>
      <details>
        <summary>Technical details</summary>
        <dl className="commit-metadata">
          <dt>Committer</dt>
          <dd>{commitIdentity(commit.committer)}</dd>
          <dt>Committed</dt>
          <dd>{date(commit.committer_time)}</dd>
          <dt>Full commit ID</dt>
          <dd>
            <code>{commit.oid.hex}</code>
          </dd>
          <dt>Tree</dt>
          <dd>
            <code>{commit.tree.hex}</code>
          </dd>
          <dt>Parents</dt>
          <dd>
            {commit.parents.length
              ? commit.parents.map((p) => (
                  <div key={p.hex}>
                    <code>{p.hex}</code>
                  </div>
                ))
              : "None (initial commit)"}
          </dd>
          <dt>Raw author</dt>
          <dd>{bytes(commit.author)}</dd>
          <dt>Raw committer</dt>
          <dd>{bytes(commit.committer)}</dd>
        </dl>
      </details>
      <section className="history-comparison" aria-label="Commit comparison">
        <h3>Changes in this commit</h3>
        {commit.parents.length > 1 ? (
          <label>
            Compare with
            <select
              aria-label="Comparison parent"
              value={selectedParent?.hex ?? ""}
              onChange={(e) => onParent(e.target.value)}
            >
              {commit.parents.map((p, i) => (
                <option key={p.hex} value={p.hex}>
                  Parent {i + 1}
                  {i === 0 ? " (first parent)" : ""} · {p.hex.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="muted">
            {selectedParent
              ? `Compared with parent ${selectedParent.hex.slice(0, 8)}`
              : "Initial commit — compared with an empty tree."}
          </p>
        )}
        {parent && !selectedParent ? (
          <p role="alert">
            The saved comparison parent is not part of this commit. Choose a
            parent above.
          </p>
        ) : (
          <HistoryComparison
            key={`${commit.oid.hex}/${selectedParent?.hex ?? "root"}`}
            bridge={bridge}
            act={act}
            workspace={workspace}
            worktree={worktree}
            commit={commit}
            parent={selectedParent ?? null}
          />
        )}
      </section>
    </article>
  );
}

function HistoryComparison({
  bridge,
  act,
  workspace,
  worktree,
  commit,
  parent,
}: Context & { commit: Commit; parent: Commit["oid"] | null }) {
  const guard = useRef<HTMLDialogElement>(null);
  const [expandError, setExpandError] = useState("");
  const [comparison, setComparison] = useState<Diff | null>(null);
  const [fileDiff, setFileDiff] = useState<Diff | null>(null);
  const [selected, setSelected] = useState<Diff["files"][number] | null>(null);
  const path = selected?.path ?? null;
  const [inline, setInline] = useHistoryView(!!path);
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const [revision, setRevision] = useState(0);
  const [fileRevision, setFileRevision] = useState(0);
  useEffect(() => {
    let live = true;
    void act(async () => {
      try {
        const result = value(
          await bridge.request({
            kind: "diff",
            workspace,
            worktree,
            mode: { kind: "historical", commit: commit.oid, parent },
            path: null,
          }),
          "diff",
        );
        if (live) setComparison(result);
      } catch (e) {
        if (live) setError(String(e));
      }
    });
    return () => {
      live = false;
    };
  }, [bridge, act, workspace, worktree, commit, parent, revision]);
  useEffect(() => {
    if (!path) return;
    let live = true;
    void act(async () => {
      try {
        const result = value(
          await bridge.request({
            kind: "diff",
            workspace,
            worktree,
            mode: inline
              ? {
                  kind: "historical_document",
                  commit: commit.oid,
                  parent,
                  original_path: selected?.original_path,
                }
              : { kind: "historical", commit: commit.oid, parent },
            path,
          }),
          "diff",
        );
        if (live) {
          setFileDiff(result);
          setFileError("");
        }
      } catch (e) {
        if (live) setFileError(String(e));
      }
    });
    return () => {
      live = false;
    };
  }, [
    bridge,
    act,
    workspace,
    worktree,
    commit,
    parent,
    path,
    selected,
    inline,
    fileRevision,
  ]);
  if (error)
    return (
      <>
        <p role="alert">Could not load comparison: {error}</p>
        <button
          onClick={() => {
            setError("");
            setRevision(revision + 1);
          }}
        >
          Retry comparison
        </button>
      </>
    );
  if (!comparison) return <p role="status">Loading comparison…</p>;
  const expectedMode = inline ? "historical_document" : "historical";
  const shown = path
    ? fileDiff?.mode.kind === expectedMode
      ? fileDiff
      : null
    : comparison;
  const choose = (next: typeof selected) => {
    if (next === selected) return;
    setSelected(next);
    setFileDiff(null);
    setFileError("");
  };
  return (
    <>
      {!comparison.complete && (
        <p role="status">
          This comparison is partial. Some files or changes may be missing.
        </p>
      )}
      <nav className="history-files" aria-label="Files changed in commit">
        <button aria-pressed={!path} onClick={() => choose(null)}>
          All files ({comparison.files.length})
        </button>
        {comparison.files.map((file, i) => (
          <button
            key={i}
            aria-pressed={JSON.stringify(path) === JSON.stringify(file.path)}
            onClick={() => choose(file)}
          >
            <span>
              {pathText(file.path)}
              {file.original_path
                ? ` (from ${pathText(file.original_path)})`
                : ""}
            </span>{" "}
            <small>· {changeLabel(file.change)}</small>
          </button>
        ))}
      </nav>
      <div className="history-preview-heading">
        <h4>{path ? pathText(path) : "All changes"}</h4>
        <HistoryModes
          inline={inline}
          singleFile={!!path}
          onChange={(next) => {
            if (next === inline) return;
            setFileDiff(null);
            setFileError("");
            setInline(next);
          }}
        />
        {bridge.openHistoryViewer && (
          <button
            className="history-expand"
            aria-label="Expand document"
            title="Expand document"
            onClick={async () => {
              guard.current?.showModal();
              setExpandError("");
              try {
                await bridge.openHistoryViewer!({
                  workspace,
                  worktree,
                  commit: { kind: "historical", commit: commit.oid, parent },
                  file: selected,
                  title: path ? pathText(path) : "All changes",
                  theme: document.documentElement.dataset.theme ?? "system",
                });
              } catch (e) {
                setExpandError(String(e));
              } finally {
                guard.current?.close();
              }
            }}
          >
            <svg
              aria-hidden="true"
              width="15"
              height="15"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="M9 2h5v5M14 2l-5 5M7 14H2V9m0 5 5-5" />
            </svg>
          </button>
        )}
        <dialog
          ref={guard}
          className="settings-owner-guard"
          aria-label="Expanded document is open"
          onCancel={(e) => e.preventDefault()}
        >
          <span className="sr-only">
            Close the document window to return to History.
          </span>
        </dialog>
      </div>
      {expandError && <p role="alert">{expandError}</p>}
      {fileError ? (
        <>
          <p role="alert">Could not load file changes: {fileError}</p>
          <button
            onClick={() => {
              setFileError("");
              setFileRevision(fileRevision + 1);
            }}
          >
            Retry file changes
          </button>
        </>
      ) : shown ? (
        <>
          {path && !shown.complete && (
            <p role="status">File changes are partial.</p>
          )}
          {inline ? (
            <HistoryDocument patch={shown.patch} />
          ) : (
            <HistoryPatch patch={shown.patch} />
          )}
        </>
      ) : (
        <p role="status">Loading file changes…</p>
      )}
    </>
  );
}
