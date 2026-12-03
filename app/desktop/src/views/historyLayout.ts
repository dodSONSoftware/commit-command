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
export const laneX = (lane: number) => 17 + lane * 30;
export function pathColor(id: number) {
  return ["#087f93", "#8544bc", "#b93071", "#357952", "#986019"][id % 5];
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

// A local branch tip anchors a lane even when another branch fast-forwarded past it.
export function branchLayout(
  rows: GraphRow[],
  drawings: Drawing[],
  names: Map<string, string[]>,
) {
  const tips = rows.flatMap((row, index) => {
    const labels = names.get(row.commit.oid.hex);
    return labels ? [{ oid: row.commit.oid.hex, labels, index }] : [];
  });
  const owners = new Map(tips.map((tip, lane) => [tip.oid, lane]));
  let lastLane = Math.max(0, tips.length - 1);
  const styled = rows.map((row, index) => {
    const owner = owners.get(row.commit.oid.hex);
    const parent = row.commit.parents[0]?.hex;
    if (
      owner !== undefined &&
      parent &&
      !owners.has(parent) &&
      !row.before.some((id) => id.hex === parent) &&
      row.after.some((id) => id.hex === parent)
    )
      owners.set(parent, owner);
    const position = (oid: string, slot: number) =>
      owners.get(oid) ?? tips.length + slot;
    const lane = position(row.commit.oid.hex, row.lane);
    lastLane = Math.max(lastLane, lane);
    const segments = drawings[index].segments.map((segment) => {
      const fromId = row.before[segment.from].hex;
      const toId =
        segment.part === "incoming" ? fromId : row.after[segment.to].hex;
      const from = position(fromId, segment.from);
      const to = position(toId, segment.to);
      lastLane = Math.max(lastLane, from, to);
      return {
        ...segment,
        from,
        to,
        color: owners.get(toId) ?? tips.length + segment.color,
      };
    });
    return {
      lane,
      color: owner ?? tips.length + drawings[index].color,
      segments,
    };
  });
  return { rows: styled, tips, width: laneX(lastLane) + 17 };
}

export function route(s: Segment) {
  const x = laneX(s.from),
    target = laneX(s.to),
    middle = rowHeight / 2;
  const start = s.part === "parent" ? middle : 0,
    end = s.part === "incoming" ? middle : rowHeight;
  if (x === target) return `M${x} ${start} V${end}`;
  const bend = (start + end) / 2;
  return `M${x} ${start} C${x} ${bend} ${target} ${bend} ${target} ${end}`;
}
