import type { StoredWorktree } from "../services/response.generated";
import { pathText } from "../stores/model";

export function RepositoryIdentityRecovery({
  mode = "all",
  entries,
  drafts,
  busy,
  onOpenParent,
  onRescan,
  onOpen,
}: {
  mode?: "all" | "attention" | "history";
  entries: StoredWorktree[];
  drafts: { [id: string]: string };
  busy: boolean;
  onOpenParent: (entry: StoredWorktree) => void;
  onRescan: () => Promise<void>;
  onOpen: (entry: StoredWorktree) => void;
}) {
  const historical =
    mode === "attention" ? [] : entries.filter((e) => e.superseded_by);
  const unresolved = entries.filter(
    (e) =>
      mode !== "history" && !e.superseded_by && e.availability !== "available",
  );
  if (!historical.length && !unresolved.length) return null;
  return (
    <section
      className={
        unresolved.length
          ? "identity-recovery needs-attention"
          : `identity-recovery${mode === "history" ? " repository-history" : ""}`
      }
      aria-label="Repository identity recovery"
    >
      {unresolved.length === 0 ? (
        mode !== "history" && (
          <div>
            <h2>Repository history · No action needed</h2>
            <p>Previous repository records are available for reference.</p>
          </div>
        )
      ) : (
        <div>
          <h2>
            {unresolved.length === 1
              ? "1 repository location needs attention"
              : `${unresolved.length} repository locations need attention`}
          </h2>
          <p>
            Check that the listed folders exist and are accessible, then rescan.
            The scan leaves your Git files unchanged.
          </p>
          <ul>
            {unresolved.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="repository-folder-link path"
                  title="Open parent folder in Finder"
                  aria-label={`Open parent folder in Finder for ${pathText(e.metadata.root)}`}
                  onClick={() => onOpenParent(e)}
                >
                  {pathText(e.metadata.root)}
                </button>{" "}
                — {e.issue?.message ?? e.availability}
              </li>
            ))}
          </ul>
          <button disabled={busy} onClick={() => void onRescan()}>
            Rescan and review
          </button>
        </div>
      )}
      {historical.length > 0 && (
        <details>
          <summary>
            {mode === "history"
              ? "Repository history"
              : "Historical repository identities"}{" "}
            · {historical.length}
          </summary>
          <p>
            Rescan inspected a different identity at the same path. Historical
            entries are excluded from the active list. Drafts and operation
            history stay attached to their original identities; trust and
            approvals are never transferred.
          </p>
          {historical.map((old) => {
            const current = entries.find((e) => e.id === old.superseded_by);
            return (
              <article key={old.id}>
                <h3>{pathText(old.metadata.root)}</h3>
                <p>Historical identity: {old.id}</p>
                <p>Replacement identity: {old.superseded_by}</p>
                {current?.availability === "available" &&
                !current.superseded_by ? (
                  <button disabled={busy} onClick={() => onOpen(current)}>
                    Open inspected replacement
                  </button>
                ) : (
                  <p>
                    The previously inspected replacement is currently
                    unavailable. Rescan after resolving its location.
                  </p>
                )}
                {drafts[old.id] && (
                  <label>
                    Preserved historical draft (copy manually to recover)
                    <textarea readOnly value={drafts[old.id]} />
                  </label>
                )}
              </article>
            );
          })}
        </details>
      )}
    </section>
  );
}
