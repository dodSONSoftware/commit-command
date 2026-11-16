function diffLines(patch: string) {
  let oldLine: number | null = null;
  let newLine: number | null = null;
  const lines = patch.split("\n");
  return lines.map((line, index) => {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    let kind = "metadata";
    let before: number | null = null;
    let after: number | null = null;
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      kind = "hunk";
    } else if (line.startsWith("diff ") || line.startsWith("@@@")) {
      oldLine = newLine = null;
    } else if (oldLine !== null && newLine !== null) {
      if (line.startsWith("+")) {
        kind = "addition";
        after = newLine++;
      } else if (line.startsWith("-")) {
        kind = "deletion";
        before = oldLine++;
      } else if (line.startsWith(" ")) {
        kind = "context";
        before = oldLine++;
        after = newLine++;
      }
    }
    return (
      <span key={index} className={`diff-line diff-${kind}`}>
        <span className="diff-line-number" aria-hidden="true">
          {before ?? ""}
        </span>
        <span className="diff-line-number" aria-hidden="true">
          {after ?? ""}
        </span>
        <span className="diff-line-text">
          {line}
          {index < lines.length - 1 ? "\n" : ""}
        </span>
      </span>
    );
  });
}

/** Preserve patch text and markers; line numbers are supplementary. */
export function UnifiedDiff({ patch }: { patch: string }) {
  return (
    <pre className="unified-diff" aria-label="Unified diff">
      {diffLines(patch)}
    </pre>
  );
}
