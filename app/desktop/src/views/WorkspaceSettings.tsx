import { useEffect, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import type { Workspace } from "../services/response.generated";
import { pathText } from "../stores/model";

export function WorkspaceSettings({
  bridge,
  onChanged,
  trackChange,
}: {
  bridge: Bridge;
  trackChange: (change: Promise<void>) => void;
  onChanged?: () => Promise<void>;
}) {
  const [rows, setRows] = useState<Workspace[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    bridge
      .request({ kind: "workspaces" })
      .then((data) => {
        if (live) setRows(value(data, "workspaces").workspaces);
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [bridge]);

  async function remove(ids: string[]) {
    setBusy(true);
    setError("");
    try {
      for (const workspace of ids) {
        await bridge.request({ kind: "remove", workspace });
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
    }
  }
  return (
    <section aria-label="Saved workspaces">
      <h3>Saved workspaces</h3>
      <p>
        Remove entries from the workspace dropdown. Your folders and Git
        repositories stay on disk.
      </p>
      {error && <p role="alert">{error}</p>}
      {rows === null ? (
        !error && <p>Loading workspaces…</p>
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
          {rows.map((row) => (
            <label key={row.id}>
              <input
                type="checkbox"
                checked={selected.includes(row.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, row.id]
                      : selected.filter((id) => id !== row.id),
                  )
                }
              />
              {row.name} · {pathText(row.display_root)}
            </label>
          ))}
          <button
            disabled={!selected.length}
            onClick={() => trackChange(remove(selected))}
          >
            Remove selected
          </button>
          <button
            onClick={() => trackChange(remove(rows.map((row) => row.id)))}
          >
            Clear all
          </button>
        </fieldset>
      )}
    </section>
  );
}
