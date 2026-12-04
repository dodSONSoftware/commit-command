import { Fragment, useMemo } from "react";
import { bytes } from "../stores/model";

import { lineHighlights, type TextRange } from "./lineHighlights";

type Line = {
  old?: number;
  next?: number;
  mark: string;
  text: string;
  highlights?: TextRange[];
};

function documentLines(patch: number[]): Line[] | string {
  if (patch.length > 1_000_000)
    return "This document is too large for inline view. Use Patch to review its changes.";
  const text = bytes(patch);
  if (text.startsWith("[non-UTF-8 bytes] "))
    return "Inline view is unavailable for this file encoding.";
  if (/^Binary files .* differ$/m.test(text))
    return "Inline view is unavailable for this binary file.";

  const rows: Line[] = [];
  let old = 0;
  let next = 0;
  let inHunk = false;
  for (const line of text.replace(/\n$/, "").split("\n")) {
    if (line.startsWith("diff --git ")) {
      if (inHunk) return "Use Patch to review this multi-part change.";
      continue;
    }
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (header) {
      old = Number(header[1]);
      next = Number(header[2]);
      inHunk = true;
    } else if (inHunk && !line.startsWith("\\")) {
      const mark = line[0] ?? " ";
      rows.push({
        old: mark === "+" ? undefined : old++,
        next: mark === "-" ? undefined : next++,
        mark,
        text: line.slice(1),
      });
      if (rows.length > 10_000)
        return "This document is too large for inline view. Use Patch to review its changes.";
    }
  }
  for (let i = 0; i < rows.length;) {
    if (rows[i].mark !== "-") {
      i++;
      continue;
    }
    const removed = i;
    while (rows[i]?.mark === "-") i++;
    const added = i;
    while (rows[i]?.mark === "+") i++;
    const pairs = Math.min(added - removed, i - added);
    for (let n = 0; n < pairs; n++) {
      const oldLine = rows[removed + n];
      const newLine = rows[added + n];
      [oldLine.highlights, newLine.highlights] = lineHighlights(
        oldLine.text,
        newLine.text,
      );
    }
  }
  return rows.length ? rows : "This change contains no text edits.";
}

export function HistoryDocument({ patch }: { patch: number[] }) {
  const content = useMemo(() => documentLines(patch), [patch]);
  if (typeof content === "string") return <p role="status">{content}</p>;
  return (
    <div
      className="history-document history-patch"
      tabIndex={0}
      role="region"
      aria-label="Document with inline changes"
    >
      <table>
        <thead className="sr-only">
          <tr>
            <th>Old line</th>
            <th>New line</th>
            <th>Change</th>
            <th>Text</th>
          </tr>
        </thead>
        <tbody>
          {content.map((line, i) => (
            <tr
              key={i}
              className={
                line.mark === "+"
                  ? "added"
                  : line.mark === "-"
                    ? "removed"
                    : undefined
              }
            >
              <td>{line.old}</td>
              <td>{line.next}</td>
              <td>{line.mark}</td>
              <td>
                {line.highlights?.length ? (
                  <>
                    {line.highlights.map(([start, end], j, ranges) => (
                      <Fragment key={start}>
                        {line.text.slice(j ? ranges[j - 1][1] : 0, start)}
                        <mark>{line.text.slice(start, end)}</mark>
                      </Fragment>
                    ))}
                    {line.text.slice(
                      line.highlights[line.highlights.length - 1][1],
                    )}
                  </>
                ) : (
                  line.text
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
