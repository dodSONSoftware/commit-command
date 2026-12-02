import type { Payload } from "../services/bridge";
export type GraphPage = Extract<Payload, { kind: "graph" }>["value"];
export type GraphRow = GraphPage["rows"][number];
export type Segment = {
  from: number;
  to: number;
  part: "through" | "incoming" | "parent";
  color: number;
  parentIndex?: number;
};
export type Drawing = { color: number; segments: Segment[] };
export const rowHeight = 34;
export const laneX = (lane: number) => 10 + lane * 16;
export function pathColor(id: number) {
  return [
    "var(--blue)",
    "var(--purple)",
    "var(--green)",
    "var(--yellow)",
    "var(--red)",
  ][id % 5];
}

// Core owns lane placement. Track identity follows pending OIDs across slot moves.
export function layoutPage(
  rows: GraphRow[],
  boundaries: ReadonlySet<string> = new Set(),
  checkpoint = { colors: new Map<string, number>(), serial: 0 },
) {
  let { colors, serial } = checkpoint;
  const drawings = rows.map((row) => {
    const color = colors.get(row.commit.oid.hex) ?? serial++;
    const next = new Map<string, number>();
    const slots = new Map(row.after.map((id, index) => [id.hex, index]));
    const segments: Segment[] = [];
    row.before.forEach((id, from) => {
      if (from === row.lane) return;
      const to = slots.get(id.hex);
      if (to === undefined) return;
      const path = colors.get(id.hex) ?? serial++;
      next.set(id.hex, path);
      segments.push({ from, to, part: "through", color: path });
    });
    if (!row.tip)
      segments.push({ from: row.lane, to: row.lane, part: "incoming", color });
    if (!boundaries.has(row.commit.oid.hex))
      row.commit.parents.forEach((id, parentIndex) => {
        const to = slots.get(id.hex);
        if (to === undefined) return;
        const path = next.get(id.hex) ?? (parentIndex === 0 ? color : serial++);
        next.set(id.hex, path);
        segments.push({
          from: row.lane,
          to,
          part: "parent",
          color: path,
          parentIndex,
        });
      });
    colors = next;
    return { color, segments };
  });
  return { drawings, checkpoint: { colors, serial } };
}

export function route(s: Segment) {
  const x = laneX(s.from),
    target = laneX(s.to),
    middle = rowHeight / 2;
  const start = s.part === "parent" ? middle : 0,
    end = s.part === "incoming" ? middle : rowHeight;
  if (x === target) return `M${x} ${start} V${end}`;
  return `M${x} ${start} V${middle} C${x} ${rowHeight - 5} ${target} ${middle + 5} ${target} ${end}`;
}
