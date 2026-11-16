import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import type {
  GitignoreDocument,
  IgnoredFiles as IgnoredPage,
  NativePath,
  StoredWorktree,
} from "../services/response.generated";
import { pathText } from "../stores/model";
import { pathKey } from "../stores/changeSelection";
import { RefreshingOverlay } from "./RefreshingOverlay";

export function IgnoredFiles({
  bridge,
  workspace,
  worktree,
  revision,
  busy,
  writeEnabled,
  act,
  onChanged,
  inspectedPath,
  onInspect,
}: {
  bridge: Bridge;
  workspace: string;
  worktree: string;
  revision: number;
  busy: boolean;
  writeEnabled: boolean;
  act: (action: () => Promise<void>) => Promise<void>;
  onChanged: (updated: StoredWorktree) => void;
  inspectedPath: NativePath | null;
  onInspect: (path: NativePath) => void;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState<IgnoredPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [document, setDocument] = useState<GitignoreDocument | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [editorLoading, setEditorLoading] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [working, setWorking] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const owner = useRef<symbol | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const editorButton = useRef<HTMLButtonElement>(null);
  const filterInput = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  useEffect(() => {
    if (!open) return;
    const current = ++generation.current;
    let live = true;
    const timer = window.setTimeout(
      () => {
        setLoading(true);
        setListError("");
        void bridge
          .request({
            kind: "ignored_files",
            workspace,
            worktree,
            cursor: null,
            filter,
          })
          .then((response) => {
            if (live && current === generation.current)
              setPage(value(response, "ignored_files"));
          })
          .catch((error: unknown) => {
            if (live) setListError(String(error));
          })
          .finally(() => {
            if (live) setLoading(false);
          });
      },
      filter ? 200 : 0,
    );
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [bridge, workspace, worktree, revision, open, filter, refresh]);
  useLayoutEffect(() => {
    if (!editing) return;
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [editing]);
  function closeEditor() {
    if (working) return;
    setEditing(false);
    editorButton.current?.focus();
  }
  async function readEditor() {
    setEditorLoading(true);
    setEditorError("");
    try {
      const doc = value(
        await bridge.request({ kind: "read_gitignore", workspace, worktree }),
        "gitignore_document",
      );
      setDocument(doc);
      setDraft(doc.content);
    } catch (error) {
      setEditorError(String(error));
    } finally {
      setEditorLoading(false);
    }
  }
  function change(
    label: string,
    action: (requestOwner: symbol) => Promise<StoredWorktree>,
    success: string,
    close = false,
  ) {
    const requestOwner = Symbol(label);
    owner.current = requestOwner;
    setWorking(label);
    setCancelling(false);
    setNotice("");
    setListError("");
    setEditorError("");
    void act(async () => {
      try {
        onChanged(await action(requestOwner));
        setRefresh((current) => current + 1);
        setNotice(success);
        if (close) setEditing(false);
      } catch (error) {
        if (close) setEditorError(String(error));
        else setListError(String(error));
      } finally {
        setWorking(null);
        owner.current = null;
        setCancelling(false);
      }
    });
  }
  function unignore(path: NativePath) {
    change(
      "Unignoring file…",
      async (requestOwner) =>
        value(
          await bridge.request(
            { kind: "unignore_path", workspace, worktree, path },
            requestOwner,
          ),
          "refreshed",
        ),
      `Unignored ${pathText(path)}. The file is available in Changed files.`,
    );
  }
  function save() {
    if (!document) return;
    change(
      "Saving .gitignore…",
      async (requestOwner) =>
        value(
          await bridge.request(
            {
              kind: "save_gitignore",
              workspace,
              worktree,
              content: draft,
              fingerprint: document.fingerprint,
            },
            requestOwner,
          ),
          "refreshed",
        ),
      "Saved .gitignore. File status has been refreshed.",
      true,
    );
  }
  async function loadMore() {
    if (page?.next == null) return;
    const current = generation.current;
    setLoading(true);
    setListError("");
    try {
      const next = value(
        await bridge.request({
          kind: "ignored_files",
          workspace,
          worktree,
          cursor: page.next,
          filter,
        }),
        "ignored_files",
      );
      if (current === generation.current)
        setPage((previous) => ({
          ...next,
          paths: [...(previous?.paths ?? []), ...next.paths],
        }));
    } catch (error) {
      if (current === generation.current) setListError(String(error));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }
  return (
    <details
      className="ignored-files"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        Ignored files
        {page ? ` (${page.paths.length}${page.complete ? "" : "+"})` : ""}
      </summary>
      <div className="ignored-editor-action">
        <button
          ref={editorButton}
          type="button"
          disabled={busy}
          onClick={() => {
            setEditing(true);
            void readEditor();
          }}
        >
          Edit .gitignore…
        </button>
        <small>
          Edit the repository’s root .gitignore. Nested ignore files may also
          contain rules.
        </small>
      </div>
      <p className="muted">
        Files excluded by Git ignore rules. Unignore restores a file to the
        changes list; it does not stage it.
      </p>
      <label>
        Find an ignored file
        <div className="ignored-search">
          <input
            ref={filterInput}
            aria-label="Find an ignored file"
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={filter}
            onChange={(event) => {
              setPage(null);
              setFilter(event.target.value);
            }}
          />
          <button
            type="button"
            aria-label="Clear ignored file filter"
            disabled={!filter}
            onClick={() => {
              setFilter("");
              filterInput.current?.focus();
            }}
          >
            ×
          </button>
        </div>
      </label>
      <button
        type="button"
        disabled={loading || busy}
        onClick={() => setRefresh((current) => current + 1)}
      >
        Refresh ignored files
      </button>
      {loading && <p role="status">Loading ignored files…</p>}
      {listError && (
        <div role="alert">
          <p>{listError}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => setRefresh((current) => current + 1)}
          >
            Retry ignored files
          </button>
        </div>
      )}
      {!loading && !listError && page?.paths.length === 0 && (
        <p role="status">
          {filter ? "No matching ignored files." : "No ignored files."}
        </p>
      )}
      <ul aria-label="Ignored file list">
        {page?.paths.map((path) => (
          <li
            key={JSON.stringify(path)}
            className={
              inspectedPath && pathKey(inspectedPath) === pathKey(path)
                ? "inspected"
                : undefined
            }
          >
            <button
              type="button"
              className="ignored-file-inspect"
              aria-current={
                inspectedPath && pathKey(inspectedPath) === pathKey(path)
                  ? "true"
                  : undefined
              }
              aria-label={`Inspect ignored file ${pathText(path)}`}
              onClick={() => onInspect(path)}
            >
              {pathText(path)}
            </button>
            <button
              type="button"
              disabled={busy || !writeEnabled || !!working}
              aria-label={`Unignore ${pathText(path)}`}
              onClick={() => unignore(path)}
            >
              Unignore
            </button>
          </li>
        ))}
      </ul>
      {page && !page.complete && (
        <button
          type="button"
          disabled={loading || busy}
          onClick={() => void loadMore()}
        >
          Load more ignored files
        </button>
      )}
      {notice && (
        <p className="ignored-notice" role="status">
          {notice}
        </p>
      )}
      <dialog
        ref={dialog}
        className="gitignore-editor"
        aria-label="Edit .gitignore"
        onCancel={(event) => {
          event.preventDefault();
          closeEditor();
        }}
      >
        <h2>Edit .gitignore</h2>
        <p>
          {document?.exists === false
            ? "Save creates a .gitignore in this repository."
            : "Edit the repository’s root .gitignore."}{" "}
          Changes stay in your working tree until committed.
        </p>
        {editorLoading ? (
          <p role="status">Loading .gitignore…</p>
        ) : (
          <label>
            .gitignore contents
            <textarea
              autoFocus
              spellCheck={false}
              autoComplete="off"
              rows={16}
              value={draft}
              maxLength={1024 * 1024}
              readOnly={!writeEnabled}
              disabled={!document}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
        )}
        {editorError && <p role="alert">{editorError}</p>}
        <div className="gitignore-editor-footer">
          <button
            type="button"
            disabled={editorLoading || !!working}
            onClick={() => void readEditor()}
            title="Reload replaces your unsaved draft with the file on disk"
          >
            Reload file
          </button>
          <button type="button" disabled={!!working} onClick={closeEditor}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={
              busy ||
              !writeEnabled ||
              !document ||
              editorLoading ||
              (document.exists && draft === document.content)
            }
            onClick={save}
          >
            Save
          </button>
        </div>
      </dialog>
      <RefreshingOverlay
        open={!!working}
        label="Updating ignore rules"
        message={working ?? "Updating ignore rules…"}
      >
        <button
          type="button"
          disabled={cancelling}
          onClick={() => {
            const requestOwner = owner.current;
            if (!requestOwner) return;
            setCancelling(true);
            void bridge.cancel(requestOwner).catch((error: unknown) => {
              setCancelling(false);
              setListError(String(error));
            });
          }}
        >
          {cancelling ? "Cancelling…" : "Cancel operation"}
        </button>
      </RefreshingOverlay>
    </details>
  );
}
