import { useEffect, useMemo, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import type { Commit, Diff, NativePath } from "../services/response.generated";
import { bytes, pathText } from "../stores/model";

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
            key={selectedParent?.hex ?? "root"}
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

function HistoryPatch({ patch }: { patch: number[] }) {
  const content = useMemo(() => {
    const text = bytes(patch);
    if (!text)
      return "No textual changes to display. This may be a binary, mode-only, or empty change.";
    // Keep large patches selectable without creating thousands of extra DOM nodes.
    if (text.length > 120_000) return text;
    const runs: { kind: string; text: string }[] = [];
    let inHunk = false;
    for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
      if (line.startsWith("diff --git ")) inHunk = false;
      if (line.startsWith("@@")) inHunk = true;
      const kind = line.startsWith("@@")
        ? "hunk"
        : inHunk && line.startsWith("+")
          ? "addition"
          : inHunk && line.startsWith("-")
            ? "deletion"
            : "context";
      const last = runs.at(-1);
      if (last?.kind === kind) last.text += line;
      else runs.push({ kind, text: line });
    }
    return runs.map((run, i) => (
      <span key={i} className={`patch-${run.kind}`}>
        {run.text}
      </span>
    ));
  }, [patch]);
  return (
    <pre className="history-patch" tabIndex={0} aria-label="Commit diff">
      {content}
    </pre>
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
  const [comparison, setComparison] = useState<Diff | null>(null);
  const [fileDiff, setFileDiff] = useState<Diff | null>(null);
  const [path, setPath] = useState<NativePath | null>(null);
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
            mode: { kind: "historical", commit: commit.oid, parent },
            path,
          }),
          "diff",
        );
        if (live) setFileDiff(result);
      } catch (e) {
        if (live) setFileError(String(e));
      }
    });
    return () => {
      live = false;
    };
  }, [bridge, act, workspace, worktree, commit, parent, path, fileRevision]);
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
  const shown = path ? fileDiff : comparison;
  const choose = (next: NativePath | null) => {
    setPath(next);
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
            onClick={() => choose(file.path)}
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
      <h4>{path ? pathText(path) : "All changes"}</h4>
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
          <HistoryPatch patch={shown.patch} />
        </>
      ) : (
        <p role="status">Loading file changes…</p>
      )}
    </>
  );
}
