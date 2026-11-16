import { useEffect, useRef, useState } from "react";
import { value, type Bridge, type Payload } from "../services/bridge";
import { commitIdentity } from "./HistoryInspector";
import { bytes } from "../stores/model";
type GraphPage = Extract<Payload, { kind: "graph" }>["value"];
type GraphRow = GraphPage["rows"][number];

export function GraphLines({ row }: { row: GraphRow }) {
  const x = (lane: number) => 12 + lane * 18;
  const color = (lane: number) =>
    ["var(--blue)", "var(--green)", "var(--yellow)", "var(--purple)"][lane % 4];
  return (
    <svg
      className="commit-graph"
      width={Math.max(row.before.length, row.after.length, 1) * 18 + 12}
      height={64}
      aria-hidden="true"
    >
      {row.before.map((id, lane) => {
        const next = row.after.findIndex((p) => p.hex === id.hex);
        return lane === row.lane || next < 0 ? null : (
          <line
            key={id.hex}
            x1={x(lane)}
            y1={0}
            x2={x(next)}
            y2={64}
            stroke={color(lane)}
            strokeWidth={2}
          />
        );
      })}
      {!row.tip && (
        <line
          x1={x(row.lane)}
          y1={0}
          x2={x(row.lane)}
          y2={12}
          stroke={color(row.lane)}
          strokeWidth={2}
        />
      )}
      {row.commit.parents
        .filter((parent) => row.after.some((id) => id.hex === parent.hex))
        .map((parent) => (
          <line
            key={parent.hex}
            x1={x(row.lane)}
            y1={12}
            x2={x(row.after.findIndex((id) => id.hex === parent.hex))}
            y2={64}
            stroke={color(row.lane)}
            strokeWidth={2}
          />
        ))}
      <circle cx={x(row.lane)} cy={12} r={4} fill={color(row.lane)} />
    </svg>
  );
}
export function HistoryGraph({
  bridge,
  act,
  workspace,
  worktree,
  selected,
  head,
  reference,
  onReference,
  onRefresh,
  onSelect,
}: {
  bridge: Bridge;
  act: (action: () => Promise<void>) => Promise<void>;
  workspace: string;
  worktree: string;
  selected?: string | null;
  head?: string | null;
  reference: string;
  onReference: (reference: string) => void;
  onRefresh?: () => void;
  onSelect: (oid: string) => void;
}) {
  const [page, setPage] = useState<GraphPage | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [revision, setRevision] = useState(0);
  const [scroll, setScroll] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const selectedIndex =
    page?.rows.findIndex((r) => r.commit.oid.hex === selected) ?? -1;
  const focusTarget = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (selectedIndex < 0 || !viewport.current) return;
    const element = viewport.current;
    const top = selectedIndex * 64;
    if (
      top < element.scrollTop ||
      top + 64 > element.scrollTop + element.clientHeight
    ) {
      element.scrollTop = Math.max(
        0,
        top - Math.max(0, element.clientHeight - 64),
      );
      setScroll(element.scrollTop);
    }
  }, [selectedIndex]);
  useEffect(() => {
    if (!focusTarget.current) return;
    const button = viewport.current?.querySelector<HTMLButtonElement>(
      `[data-oid="${focusTarget.current}"]`,
    );
    if (button) {
      button.focus({ preventScroll: true });
      focusTarget.current = null;
    }
  });
  const first = Math.max(0, Math.floor(scroll / 64) - 8);

  const scope = reference
    ? { kind: "reference" as const, reference }
    : { kind: "local_branches" as const };
  useEffect(() => {
    let live = true;
    void act(async () => {
      await bridge
        .request({
          kind: "graph",
          workspace,
          worktree,
          scope: reference
            ? { kind: "reference", reference }
            : { kind: "local_branches" },
          cursor: null,
        })
        .then((data) => {
          if (live) {
            setPage(value(data, "graph"));
            setError("");
          }
        })
        .catch((e) => {
          if (live) setError(String(e));
        })
        .finally(() => {
          if (live) setBusy(false);
        });
    });
    return () => {
      live = false;
    };
  }, [bridge, workspace, worktree, reference, revision, act]);
  async function more() {
    if (!page?.next) return;
    setBusy(true);
    try {
      const next = value(
        await bridge.request({
          kind: "graph",
          workspace,
          worktree,
          scope,
          cursor: page.next,
        }),
        "graph",
      );
      if (!mounted.current) return;
      setPage({ ...next, rows: [...page.rows, ...next.rows] });
      setError("");
    } catch (e) {
      if (mounted.current) setError(String(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <div className="history-list">
      <div className="section-title">
        <h2>History</h2>
        <span className="muted">Commits stored on this computer</span>
      </div>
      <label>
        Show history for
        <select
          aria-label="History reference"
          value={reference}
          onChange={(e) => onReference(e.target.value)}
        >
          <option value="">All local branches</option>
          {page?.references
            .filter((r) => r.object_type === "commit" || r.peeled)
            .map((r) => (
              <option key={r.name} value={r.name}>
                {r.name.startsWith("refs/heads/")
                  ? `Branch · ${r.name.slice(11)}`
                  : r.name.startsWith("refs/tags/")
                    ? `Tag · ${r.name.slice(10)}`
                    : r.name.startsWith("refs/remotes/")
                      ? `Cached remote branch · ${r.name.slice(13)}`
                      : r.name}
              </option>
            ))}
        </select>
      </label>
      <button
        disabled={busy}
        onClick={() => {
          if (onRefresh) {
            onRefresh();
            return;
          }
          setBusy(true);
          setPage(null);
          setError("");
          setScroll(0);
          if (viewport.current) viewport.current.scrollTop = 0;
          setRevision(revision + 1);
        }}
      >
        {error ? "Retry history" : "Refresh history"}
      </button>
      {error && <p role="alert">{error}</p>}
      {page?.shallow_boundaries.length ? (
        <p className="muted">
          This is a shallow clone. Earlier commits may not be available locally.
        </p>
      ) : null}
      <div
        className="graph-viewport"
        ref={viewport}
        aria-label="Commit graph"
        onKeyDown={(event) => {
          if (
            !page?.rows.length ||
            !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
          )
            return;
          event.preventDefault();
          const current = page.rows.findIndex(
            (r) =>
              r.commit.oid.hex ===
              (event.target as HTMLElement).closest<HTMLButtonElement>(
                "[data-oid]",
              )?.dataset.oid,
          );
          const index =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? page.rows.length - 1
                : Math.max(
                    0,
                    Math.min(
                      page.rows.length - 1,
                      (current < 0 ? 0 : current) +
                        (event.key === "ArrowDown" ? 1 : -1),
                    ),
                  );
          const oid = page.rows[index].commit.oid.hex;
          focusTarget.current = oid;
          const top = index * 64;
          const element = event.currentTarget;
          if (
            top < element.scrollTop ||
            top + 64 > element.scrollTop + element.clientHeight
          ) {
            element.scrollTop = top;
            setScroll(top);
          }
          onSelect(oid);
        }}
        onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
      >
        <div
          style={{
            height: (page?.rows.length ?? 0) * 64,
            position: "relative",
          }}
        >
          <div style={{ position: "absolute", top: first * 64, width: "100%" }}>
            {page?.rows.slice(first, first + 40).map((row) => (
              <button
                className={`commit-row ${selected === row.commit.oid.hex ? "selected" : ""}`}
                aria-pressed={selected === row.commit.oid.hex}
                data-oid={row.commit.oid.hex}
                tabIndex={
                  selected
                    ? selected === row.commit.oid.hex
                      ? 0
                      : -1
                    : row === page.rows[0]
                      ? 0
                      : -1
                }
                key={row.commit.oid.hex}
                onClick={() => onSelect(row.commit.oid.hex)}
              >
                <GraphLines row={row} />
                <span className="commit-row-text">
                  <strong>
                    {bytes(row.commit.message).split("\n")[0] ||
                      "Untitled commit"}
                  </strong>
                  <small>
                    {commitIdentity(row.commit.author)} ·{" "}
                    {new Date(
                      row.commit.committer_time * 1000,
                    ).toLocaleDateString()}{" "}
                    · {row.commit.oid.hex.slice(0, 8)}
                  </small>
                  <span className="commit-decorations">
                    {head === row.commit.oid.hex && (
                      <span>HEAD · Current checkout</span>
                    )}
                    {page.references
                      .filter(
                        (r) => (r.peeled ?? r.oid).hex === row.commit.oid.hex,
                      )
                      .map((r) => (
                        <span key={r.name}>
                          {r.name.replace(/^refs\/(heads|tags|remotes)\//, "")}
                        </span>
                      ))}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
      {page?.next && (
        <button disabled={busy} onClick={() => void act(more)}>
          {busy ? "Loading older commits…" : "Load older commits"}
        </button>
      )}
      {page && (
        <p className="muted">
          {page.rows.length} commits loaded
          {page.next
            ? " · Older commits available"
            : " · End of available local history"}
        </p>
      )}
      {page?.rows.length === 0 && (
        <p>
          {reference
            ? "No local commits found for this reference."
            : "No local commits yet."}
        </p>
      )}
      {!page && !error && <p>Loading history…</p>}
    </div>
  );
}
