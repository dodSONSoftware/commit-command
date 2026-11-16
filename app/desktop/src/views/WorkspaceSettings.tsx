import { useEffect, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import type { Workspace } from "../services/response.generated";
import { FinderLink } from "./FinderLink";

export function WorkspaceSettings({
  bridge,
  currentWorkspace,
  onChanged,
  trackChange,
}: {
  bridge: Bridge;
  currentWorkspace?: string | null;
  trackChange: (change: Promise<void>) => void;
  onChanged?: () => Promise<void>;
}) {
  const [rows, setRows] = useState<Workspace[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const [active, setActive] = useState<string | null>(currentWorkspace ?? null);
  useEffect(() => {
    let live = true;
    bridge
      .request({ kind: "workspaces" })
      .then((data) => {
        if (live) {
          const saved = value(data, "workspaces");
          setRows(saved.workspaces);
          setActive(currentWorkspace ?? saved.active ?? null);
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [bridge, retry, currentWorkspace]);

  async function remove(ids: string[]) {
    setBusy(true);
    setError("");
    setNotice("");
    let removed = 0;
    try {
      for (const workspace of ids) {
        await bridge.request({ kind: "remove", workspace });
        removed++;
        setRows(
          (current) => current?.filter((row) => row.id !== workspace) ?? null,
        );
        setSelected((current) => current.filter((id) => id !== workspace));
      }
    } catch (e) {
      setError(String(e));
    } finally {
      try {
        await onChanged?.();
      } catch (e) {
        setError((previous) =>
          [previous, String(e)].filter(Boolean).join("\n"),
        );
      }
      setBusy(false);
      if (removed)
        setNotice(
          `Removed ${removed} saved workspace ${removed === 1 ? "entry" : "entries"}. Folders remain on disk.`,
        );
    }
  }
  async function createSeparate() {
    if (selected.length !== 1 || !name.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await bridge.request({
        kind: "create_separate_workspace",
        workspace: selected[0],
        name: name.trim(),
      });
      const saved = value(
        await bridge.request({ kind: "workspaces" }),
        "workspaces",
      );
      setRows(saved.workspaces);
      setSelected([]);
      setNotice(`Created ${name.trim()}. Your current workspace stays open.`);
      setName("");
      await onChanged?.();
    } catch (error) {
      setError(String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Saved workspaces">
      <h3>Saved workspaces</h3>
      <p>
        Remove entries from the workspace chooser. Your folders and Git
        repositories stay on disk.
      </p>
      {error && (
        <div>
          <p role="alert">{error}</p>
          {rows === null && (
            <button onClick={() => setRetry((value) => value + 1)}>
              Retry loading workspaces
            </button>
          )}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">Updating saved workspaces…</p>}
      {rows === null ? (
        !error && <p role="status">Loading workspaces…</p>
      ) : rows.length === 0 ? (
        <p>No saved workspaces.</p>
      ) : (
        <fieldset className="workspace-list-settings" disabled={busy}>
          <legend>Choose workspaces</legend>
          <label>
            <input
              type="checkbox"
              checked={selected.length === rows.length}
              ref={(input) => {
                if (input)
                  input.indeterminate =
                    selected.length > 0 && selected.length < rows.length;
              }}
              onChange={(e) =>
                setSelected(e.target.checked ? rows.map((row) => row.id) : [])
              }
            />
            Select all
          </label>
          <div className="workspace-settings-cards">
            {rows.map((row) => (
              <article
                key={row.id}
                className={`workspace-setting-row${selected.includes(row.id) ? " selected" : ""}`}
              >
                <label>
                  <input
                    type="checkbox"
                    aria-label={`Select ${row.name}`}
                    checked={selected.includes(row.id)}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...selected, row.id]
                          : selected.filter((id) => id !== row.id),
                      )
                    }
                  />
                  <strong>{row.name}</strong>
                </label>
                {row.id === active && (
                  <span className="badge">Current workspace</span>
                )}
                <FinderLink
                  bridge={bridge}
                  workspace={row.id}
                  path={row.display_root}
                />
              </article>
            ))}
          </div>
          <div className="workspace-settings-actions">
            <p role="status">
              {selected.length} of {rows.length} selected
            </p>
            <button
              disabled={!selected.length}
              onClick={() => trackChange(remove(selected))}
            >
              Remove selected
            </button>
            <button
              onClick={() => trackChange(remove(rows.map((row) => row.id)))}
            >
              Remove all saved workspaces
            </button>
          </div>
          <details>
            <summary>Create a separate workspace for the same folder</summary>
            <p>
              Select one workspace above and enter a name. The new workspace has
              its own settings, tabs, and drafts.
            </p>
            <label>
              New workspace name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={512}
              />
            </label>
            <button
              disabled={selected.length !== 1 || !name.trim()}
              onClick={() => trackChange(createSeparate())}
            >
              Create separate workspace
            </button>
          </details>
        </fieldset>
      )}
    </section>
  );
}
