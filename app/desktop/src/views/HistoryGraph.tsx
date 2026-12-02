import { useEffect, useMemo, useRef, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import { commitIdentity } from "./HistoryInspector";
import { bytes } from "../stores/model";
import {
  layoutPage,
  route,
  rowHeight,
  laneX,
  pathColor,
  type Drawing,
  type GraphPage,
  type GraphRow,
} from "./historyLayout";
const columns = ["Graph", "Description", "Date", "Author", "Commit"] as const;
const graphHeaderHeight = 30;
export function GraphLines({
  row,
  drawing = layoutPage([row]).drawings[0],
  boundary = false,
  head = false,
  highlighted,
  onHighlight,
}: {
  row: GraphRow;
  drawing?: Drawing;
  boundary?: boolean;
  head?: boolean;
  highlighted?: number | null;
  onHighlight?: (path: number | null) => void;
}) {
  return (
    <svg
      className="commit-graph"
      width={laneX(Math.max(row.before.length, row.after.length, 1))}
      height={rowHeight}
      role="img"
      aria-label={
        boundary
          ? "Shallow history boundary"
          : `Commit with ${row.commit.parents.length} parents`
      }
    >
      {drawing.segments.map((s, i) => (
        <path
          key={i}
          d={route(s)}
          fill="none"
          stroke={pathColor(s.color)}
          strokeWidth={highlighted === s.color ? 3.5 : 2}
          onMouseEnter={() => onHighlight?.(s.color)}
          onMouseLeave={() => onHighlight?.(null)}
          strokeLinecap="round"
        >
          <title>
            {s.parentIndex === undefined
              ? "Ancestry path"
              : `Parent ${s.parentIndex + 1}: ${row.commit.parents[s.parentIndex].hex}`}
          </title>
        </path>
      ))}
      {boundary && (
        <path
          d={`M${laneX(row.lane)} 20 v9 m-4 -3 l4 4 4 -4`}
          fill="none"
          stroke="currentColor"
          strokeDasharray="3 1"
        />
      )}
      <circle
        cx={laneX(row.lane)}
        cy={rowHeight / 2}
        r={head ? 5 : 4}
        fill={head ? "var(--panel)" : pathColor(drawing.color)}
        stroke={pathColor(drawing.color)}
        strokeWidth={2}
      />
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
  const [graph, setGraph] = useState<
    (ReturnType<typeof layoutPage> & { page: GraphPage }) | null
  >(null);
  const page = graph?.page;
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const refreshDepth = useRef(0);
  const anchor = useRef<{ oid: string; inset: number } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [visibleRows, setVisibleRows] = useState(32);
  useEffect(() => {
    const element = viewport.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setVisibleRows(Math.ceil(element.clientHeight / rowHeight)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [revision, setRevision] = useState(0);
  const [scroll, setScroll] = useState(0);
  const rowIndices = useMemo(
    () => new Map(page?.rows.map((r, i) => [r.commit.oid.hex, i])),
    [page],
  );
  const selectedIndex = rowIndices.get(selected ?? "") ?? -1;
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
    const top = selectedIndex * rowHeight;
    if (
      top < element.scrollTop ||
      top + rowHeight + graphHeaderHeight >
        element.scrollTop + element.clientHeight
    ) {
      element.scrollTo({
        top: Math.max(0, top - Math.max(0, element.clientHeight - rowHeight)),
      });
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
  const first = Math.max(0, Math.floor(scroll / rowHeight) - 8);

  const scope = useMemo(
    () =>
      reference === "local"
        ? { kind: "local_branches" as const }
        : reference
          ? { kind: "reference" as const, reference }
          : { kind: "all_references" as const },
    [reference],
  );
  useEffect(() => {
    let live = true;
    void act(async () => {
      async function reload() {
        let cursor: GraphPage["next"] = null;
        const rows: GraphRow[] = [];
        let result: GraphPage;
        do {
          result = value(
            await bridge.request({
              kind: "graph",
              workspace,
              worktree,
              scope,
              cursor,
            }),
            "graph",
          );
          if (!live) return;
          rows.push(...result.rows);
          cursor = result.next;
        } while (cursor && rows.length < refreshDepth.current);
        setGraph({
          page: { ...result, rows },
          ...layoutPage(
            rows,
            new Set(result.shallow_boundaries.map((id) => id.hex)),
          ),
        });
        setError("");
      }
      await reload()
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
  }, [bridge, workspace, worktree, scope, revision, act]);
  async function more() {
    if (!graph || !page?.next) return;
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
      const addition = layoutPage(
        next.rows,
        new Set(next.shallow_boundaries.map((id) => id.hex)),
        graph.checkpoint,
      );
      setGraph({
        page: { ...next, rows: [...page.rows, ...next.rows] },
        drawings: [...graph.drawings, ...addition.drawings],
        checkpoint: addition.checkpoint,
      });
      setError("");
    } catch (e) {
      if (mounted.current) setError(String(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  const branches =
    page?.references.filter((r) => r.name.startsWith("refs/heads/")) ?? [];
  const boundaries = useMemo(
    () => new Set(page?.shallow_boundaries.map((id) => id.hex)),
    [page],
  );
  useEffect(() => {
    const target = anchor.current;
    if (!target || !page || !viewport.current) return;
    const index = page.rows.findIndex(
      (row) => row.commit.oid.hex === target.oid,
    );
    if (index >= 0)
      viewport.current.scrollTo({ top: index * rowHeight + target.inset });
    setScroll(viewport.current.scrollTop);
    anchor.current = null;
  }, [page]);
  const refsByOid = useMemo(() => {
    const index = new Map<string, GraphPage["references"]>();
    for (const ref of page?.references ?? []) {
      const oid = (ref.peeled ?? ref.oid).hex;
      const group = index.get(oid) ?? [];
      group.push(ref);
      index.set(oid, group);
    }
    return index;
  }, [page]);
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      search
        ? (page?.rows
            .filter(
              (r) =>
                r.commit.oid.hex.startsWith(search) ||
                bytes(r.commit.message)
                  .split("\n")[0]
                  .toLowerCase()
                  .includes(search) ||
                (refsByOid.get(r.commit.oid.hex) ?? []).some((ref) =>
                  ref.name.toLowerCase().includes(search),
                ),
            )
            .map((r) => r.commit.oid.hex) ?? [])
        : [],
    [search, page, refsByOid],
  );
  const current = page?.rows[selectedIndex]?.commit;
  const children = useMemo(
    () =>
      current
        ? page?.rows.filter((row) =>
            row.commit.parents.some((parent) => parent.hex === current.oid.hex),
          )
        : [],
    [page, current],
  );
  const matchSet = useMemo(() => new Set(matches), [matches]);
  const graphWidth = useMemo(
    () =>
      (page?.rows.reduce(
        (max, row) => Math.max(max, row.before.length, row.after.length),
        4,
      ) ?? 4) *
        18 +
      12,
    [page],
  );
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const drag = useRef<{ x: number; width: number } | null>(null);
  const widths = columns.map((label, i) =>
    label === "Graph"
      ? Math.max(graphWidth, sizes.Graph ?? 0)
      : (sizes[label] ?? [graphWidth, 300, 164, 150, 90][i]),
  );
  const resize = (label: string, width: number) =>
    setSizes((current) => ({
      ...current,
      [label]: Math.max(label === "Graph" ? graphWidth : 48, Math.round(width)),
    }));
  return (
    <div className="history-list">
      <div className="section-title">
        <h2>History</h2>
        <span className="muted">Commits stored on this computer</span>
      </div>
      {branches.length > 0 && (
        <div className="history-branches" aria-label="Local branches">
          <strong>Branches</strong>
          {branches.map((r) => (
            <button
              key={r.name}
              aria-pressed={reference === r.name}
              onClick={() => onReference(reference === r.name ? "" : r.name)}
            >
              {r.name.slice(11)}
            </button>
          ))}
        </div>
      )}
      <label>
        Show history for
        <select
          aria-label="History reference"
          value={reference}
          onChange={(e) => onReference(e.target.value)}
        >
          <option value="">All branches, tags and HEAD</option>
          <option value="local">Local branches only</option>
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
          onRefresh?.();
          refreshDepth.current = page?.rows.length ?? 0;
          const top = viewport.current?.scrollTop ?? 0;
          const oid = page?.rows[Math.floor(top / rowHeight)]?.commit.oid.hex;
          anchor.current = oid ? { oid, inset: top % rowHeight } : null;
          setBusy(true);
          setError("");
          setRevision(revision + 1);
        }}
      >
        {error ? "Retry history" : "Refresh history"}
      </button>
      <div className="graph-tools">
        <label>
          Find in loaded history
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Commit ID, subject or ref"
          />
        </label>
        {search && (
          <button
            disabled={!matches.length}
            onClick={() =>
              onSelect(
                matches[(matches.indexOf(selected ?? "") + 1) % matches.length],
              )
            }
          >
            Next match ({matches.length})
          </button>
        )}
        {current && (
          <>
            <button
              onClick={() =>
                void act(() => navigator.clipboard.writeText(current.oid.hex))
              }
            >
              Copy commit ID
            </button>
            {current.parents.map((p, i) => (
              <button
                key={i}
                disabled={!rowIndices.has(p.hex)}
                onClick={() => onSelect(p.hex)}
              >
                Parent {i + 1}
              </button>
            ))}
            {children?.map((r) => (
              <button
                key={r.commit.oid.hex}
                onClick={() => onSelect(r.commit.oid.hex)}
              >
                Child {r.commit.oid.hex.slice(0, 8)}
              </button>
            ))}
          </>
        )}
      </div>
      <details className="graph-legend">
        <summary>Reading the graph</summary>
        <p>
          Each dot is a commit. Follow a colored line down to its parent. A
          split below a dot shows a merge. The outlined dot marks HEAD, labels
          mark reference tips, and a dashed arrow marks the edge of a shallow
          clone.
        </p>
      </details>
      {busy && page && <p role="status">Updating history…</p>}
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
          const top = index * rowHeight;
          const element = event.currentTarget;
          if (
            top < element.scrollTop ||
            top + rowHeight + graphHeaderHeight >
              element.scrollTop + element.clientHeight
          ) {
            element.scrollTop = top;
            setScroll(top);
          }
          onSelect(oid);
        }}
        onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
      >
        <div
          className="history-matrix"
          style={{
            minWidth: widths.reduce((total, width) => total + width, 0),
            gridTemplateColumns: widths
              .map((width, i) =>
                i === 1 && !sizes.Description
                  ? `minmax(${width}px,1fr)`
                  : `${width}px`,
              )
              .join(" "),
          }}
        >
          <div
            className="history-columns"
            style={{ height: graphHeaderHeight }}
          >
            {columns.map((label, i) => (
              <span key={label}>
                {label}
                <span
                  className="history-resizer"
                  role="separator"
                  tabIndex={0}
                  aria-label={`Resize ${label} column`}
                  aria-orientation="vertical"
                  aria-valuemin={48}
                  aria-valuenow={widths[i]}
                  onPointerDown={(e) => {
                    drag.current = {
                      x: e.clientX,
                      width:
                        e.currentTarget.parentElement!.getBoundingClientRect()
                          .width,
                    };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (
                      drag.current &&
                      e.currentTarget.hasPointerCapture(e.pointerId)
                    )
                      resize(
                        label,
                        drag.current.width + e.clientX - drag.current.x,
                      );
                  }}
                  onLostPointerCapture={() => {
                    drag.current = null;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                      e.preventDefault();
                      e.stopPropagation();
                      resize(
                        label,
                        e.currentTarget.parentElement!.getBoundingClientRect()
                          .width + (e.key === "ArrowLeft" ? -16 : 16),
                      );
                    }
                  }}
                />
              </span>
            ))}
          </div>
          <div
            className="history-rows"
            style={{
              height: (page?.rows.length ?? 0) * rowHeight,
              position: "relative",
            }}
          >
            <div
              style={{
                gridTemplateColumns: "inherit",
                position: "absolute",
                top: first * rowHeight,
                width: "100%",
              }}
            >
              {page?.rows
                .slice(first, first + visibleRows + 16)
                .map((row, offset) => (
                  <button
                    className={`commit-row ${matchSet.has(row.commit.oid.hex) ? "graph-match" : ""} ${selected === row.commit.oid.hex ? "selected" : ""}`}
                    style={{ height: rowHeight }}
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
                    <span className="history-lanes">
                      <GraphLines
                        row={row}
                        drawing={graph?.drawings[first + offset]}
                        highlighted={highlighted}
                        onHighlight={setHighlighted}
                        boundary={boundaries.has(row.commit.oid.hex)}
                        head={head === row.commit.oid.hex}
                      />
                    </span>
                    <span className="commit-row-text">
                      <span className="commit-decorations">
                        {head === row.commit.oid.hex && (
                          <span>HEAD · Current checkout</span>
                        )}
                        {(refsByOid.get(row.commit.oid.hex) ?? []).map((r) => (
                          <span key={r.name}>
                            {r.name.replace(
                              /^refs\/(heads|tags|remotes)\//,
                              "",
                            )}
                          </span>
                        ))}
                      </span>
                      <strong title={bytes(row.commit.message).split("\n")[0]}>
                        {bytes(row.commit.message).split("\n")[0] ||
                          "Untitled commit"}
                      </strong>
                    </span>
                    <time>
                      {new Date(
                        row.commit.committer_time * 1000,
                      ).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                    <span title={commitIdentity(row.commit.author)}>
                      {commitIdentity(row.commit.author)}
                    </span>
                    <code title={row.commit.oid.hex}>
                      {row.commit.oid.hex.slice(0, 8)}
                    </code>
                  </button>
                ))}
            </div>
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
