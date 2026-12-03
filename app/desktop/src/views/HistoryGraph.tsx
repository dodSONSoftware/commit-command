import { useEffect, useMemo, useRef, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import { commitIdentity } from "./HistoryInspector";
import { bytes } from "../stores/model";
import {
  layoutPage,
  branchLayout,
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
  lane = row.lane,
  width,
  tips = [],
  index = 0,
  boundary = false,
  head = false,
  highlighted,
  onHighlight,
}: {
  row: GraphRow;
  drawing?: Drawing;
  lane?: number;
  width?: number;
  tips?: ReturnType<typeof branchLayout>["tips"];
  index?: number;
  boundary?: boolean;
  head?: boolean;
  highlighted?: number | null;
  onHighlight?: (path: number | null) => void;
}) {
  const author = bytes(row.commit.author)
    .replace(/\s*-?\d+ [+-]\d{4}$/, "")
    .trim();
  const name =
    author.split("<")[0].trim() || author.match(/<([^@>]+)/)?.[1] || "";
  const words = name.split(/[\s._-]+/u).filter(Boolean);
  const initials =
    [words[0], ...(words.length > 1 ? [words.at(-1)] : [])]
      .map((word) => Array.from(word ?? "")[0] ?? "")
      .join("")
      .toLocaleUpperCase() || "?";
  return (
    <svg
      className="commit-graph"
      width={
        width ??
        laneX(Math.max(row.lane, row.before.length - 1, row.after.length - 1)) +
          17
      }
      height={rowHeight}
      role="img"
      aria-label={
        boundary
          ? "Shallow history boundary"
          : `Commit with ${row.commit.parents.length} parents`
      }
    >
      <title>{author || "Unknown author"}</title>
      {tips.map(
        (tip, slot) =>
          index <= tip.index && (
            <line
              key={tip.oid}
              x1={laneX(slot)}
              x2={laneX(slot)}
              y1={0}
              y2={index === tip.index ? rowHeight / 2 : rowHeight}
              stroke={pathColor(slot)}
              strokeWidth={2}
              strokeDasharray="3 3"
            >
              <title>{tip.labels.join(", ")} branch tip</title>
            </line>
          ),
      )}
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
          d={`M${laneX(lane)} 26 v6 m-2 -2 l2 2 2 -2`}
          fill="none"
          stroke="currentColor"
          strokeDasharray="3 1"
        />
      )}
      <circle
        cx={laneX(lane)}
        cy={rowHeight / 2}
        r={9}
        fill={pathColor(drawing.color)}
        stroke={head ? "var(--text)" : pathColor(drawing.color)}
        strokeWidth={head ? 2 : 1}
      />
      <text
        className="commit-initials"
        x={laneX(lane)}
        y={rowHeight / 2}
        dy=".35em"
        textAnchor="middle"
      >
        {initials}
      </text>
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
  onSelect: (oid: string | null) => void;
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
        top:
          top < element.scrollTop
            ? top
            : Math.max(
                0,
                top + graphHeaderHeight + rowHeight - element.clientHeight,
              ),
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
  const [compact, setCompact] = useState(false);
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      search
        ? (page?.rows
            .filter(
              (r) =>
                r.commit.oid.hex.startsWith(search) ||
                commitIdentity(r.commit.author)
                  .toLowerCase()
                  .includes(search) ||
                bytes(r.commit.message).toLowerCase().includes(search) ||
                (refsByOid.get(r.commit.oid.hex) ?? []).some((ref) =>
                  ref.name.toLowerCase().includes(search),
                ),
            )
            .map((r) => r.commit.oid.hex) ?? [])
        : [],
    [search, page, refsByOid],
  );
  const matchIndex = matches.indexOf(selected ?? "");
  function stepMatch(direction: number) {
    if (!matches.length) return;
    const start = matchIndex < 0 && direction < 0 ? 0 : matchIndex;
    onSelect(matches[(start + direction + matches.length) % matches.length]);
  }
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
  const lanes = useMemo(() => {
    const names = new Map<string, string[]>();
    for (const ref of graph?.page.references ?? []) {
      if (
        !ref.name.startsWith("refs/heads/") ||
        (reference && reference !== "local" && reference !== ref.name)
      )
        continue;
      const labels = names.get(ref.oid.hex) ?? [];
      labels.push(ref.name.slice(11));
      names.set(ref.oid.hex, labels);
    }
    return branchLayout(graph?.page.rows ?? [], graph?.drawings ?? [], names);
  }, [graph, reference]);
  const graphWidth = Math.max(48, lanes.width);
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const drag = useRef<{ x: number; width: number } | null>(null);
  const visibleColumns = compact ? columns.slice(0, 2) : columns;
  const widths = visibleColumns.map((label, i) =>
    label === "Graph"
      ? Math.max(graphWidth, sizes.Graph ?? 0)
      : (sizes[label] ?? [graphWidth, 220, 104, 120, 82][i]),
  );
  const resize = (label: string, width: number) =>
    setSizes((current) => ({
      ...current,
      [label]: Math.max(label === "Graph" ? graphWidth : 48, Math.round(width)),
    }));
  return (
    <div className="history-list">
      <header className="history-toolbar">
        <h2>History</h2>
        <button
          type="button"
          aria-pressed={compact}
          onClick={() => setCompact(!compact)}
        >
          Compact columns
        </button>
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
      </header>
      <div className="history-query">
        <label>
          Reference scope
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

        <label>
          Find in loaded history
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Message, author, ref or SHA"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                stepMatch(event.shiftKey ? -1 : 1);
              }
              if (event.key === "Escape") setQuery("");
            }}
          />
        </label>
      </div>
      {search && (
        <div className="history-search-results">
          <span role="status">
            {matches.length
              ? matchIndex < 0
                ? `${matches.length} matches`
                : `${matchIndex + 1} of ${matches.length}`
              : "No matches in loaded commits"}
          </span>
          <button disabled={!matches.length} onClick={() => stepMatch(-1)}>
            Previous match
          </button>
          <button disabled={!matches.length} onClick={() => stepMatch(1)}>
            Next match
          </button>
        </div>
      )}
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
            {visibleColumns.map((label, i) => (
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
              {graph &&
                graph.page.rows
                  .slice(first, first + visibleRows + 16)
                  .map((row, offset) => (
                    <button
                      className={`commit-row ${matchSet.has(row.commit.oid.hex) ? "graph-match" : ""} ${selected === row.commit.oid.hex ? "selected" : ""}`}
                      style={{ height: rowHeight }}
                      aria-pressed={selected === row.commit.oid.hex}
                      data-oid={row.commit.oid.hex}
                      tabIndex={
                        selectedIndex >= 0
                          ? selected === row.commit.oid.hex
                            ? 0
                            : -1
                          : row === graph.page.rows[0]
                            ? 0
                            : -1
                      }
                      key={row.commit.oid.hex}
                      onClick={() => onSelect(selected === row.commit.oid.hex ? null : row.commit.oid.hex)}
                    >
                      <span className="history-lanes">
                        <GraphLines
                          row={row}
                          drawing={lanes.rows[first + offset]}
                          lane={lanes.rows[first + offset].lane}
                          width={graphWidth}
                          tips={lanes.tips}
                          index={first + offset}
                          highlighted={highlighted}
                          onHighlight={setHighlighted}
                          boundary={boundaries.has(row.commit.oid.hex)}
                          head={head === row.commit.oid.hex}
                        />
                      </span>
                      <span className="commit-row-text">
                        <span className="commit-decorations">
                          {head === row.commit.oid.hex && (
                            <span
                              className="history-head"
                              title="Current checkout"
                            >
                              HEAD
                            </span>
                          )}
                          {(refsByOid.get(row.commit.oid.hex) ?? []).map(
                            (r) => (
                              <span
                                key={r.name}
                                title={r.name}
                                style={{
                                  borderInlineStartColor: pathColor(
                                    lanes.rows[first + offset].color,
                                  ),
                                }}
                              >
                                {r.name.startsWith("refs/tags/") && "Tag · "}
                                {r.name.startsWith("refs/remotes/") &&
                                  "Remote · "}
                                {r.name.replace(
                                  /^refs\/(heads|tags|remotes)\//,
                                  "",
                                )}
                              </span>
                            ),
                          )}
                        </span>
                        <strong
                          title={bytes(row.commit.message).split("\n")[0]}
                        >
                          {bytes(row.commit.message).split("\n")[0] ||
                            "Untitled commit"}
                        </strong>
                      </span>
                      {!compact && (
                        <>
                          <time
                            title={new Date(
                              row.commit.committer_time * 1000,
                            ).toLocaleString()}
                          >
                            {new Date(
                              row.commit.committer_time * 1000,
                            ).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </time>
                          <span title={commitIdentity(row.commit.author)}>
                            {commitIdentity(row.commit.author).replace(
                              /\s+<[^>]*>$/,
                              "",
                            )}
                          </span>
                          <code title={row.commit.oid.hex}>
                            {row.commit.oid.hex.slice(0, 8)}
                          </code>
                        </>
                      )}
                    </button>
                  ))}
            </div>
          </div>
        </div>
      </div>
      <footer className="history-footer">
        <details className="graph-legend">
          <summary>Reading the graph</summary>
          <p>
            Dotted lanes lead to named local branch tips. Branches pointing to
            the same commit share a lane. Each circle shows the commit author’s
            initials. Follow a colored line down to its parent. A split below a
            dot shows a merge. The outlined dot marks HEAD, labels mark
            reference tips, and a dashed arrow marks the edge of a shallow
            clone.
          </p>
        </details>
        {current && (
          <details className="history-relations">
            <summary>Commit navigation</summary>
            <div>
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
            </div>
          </details>
        )}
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
      </footer>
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
