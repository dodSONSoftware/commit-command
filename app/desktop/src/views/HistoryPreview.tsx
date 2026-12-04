import { useMemo } from "react";
import { bytes } from "../stores/model";

export function HistoryPatch({ patch }: { patch: number[] }) {
  const content = useMemo(() => {
    const text = bytes(patch);
    if (!text)
      return "No textual changes to display. This may be a binary, mode-only, or empty change.";
    // Keep large patches selectable without creating thousands of extra DOM nodes.
    if (text.length > 120_000) return text;
    const runs: { kind: string; text: string }[] = [];
    let inHunk = false;
    for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
      if (line.startsWith("diff --git ")) inHunk = false;
      if (line.startsWith("@@")) inHunk = true;
      const kind = line.startsWith("@@")
        ? "hunk"
        : inHunk && line.startsWith("+")
          ? "addition"
          : inHunk && line.startsWith("-")
            ? "deletion"
            : "context";
      const last = runs.at(-1);
      if (last?.kind === kind) last.text += line;
      else runs.push({ kind, text: line });
    }
    return runs.map((run, i) => (
      <span key={i} className={`patch-${run.kind}`}>
        {run.text}
      </span>
    ));
  }, [patch]);
  return (
    <pre className="history-patch" tabIndex={0} aria-label="Commit diff">
      {content}
    </pre>
  );
}

export function HistoryModes({
  inline,
  singleFile,
  onChange,
}: {
  inline: boolean;
  singleFile: boolean;
  onChange: (inline: boolean) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Change view"
      className="history-preview-modes"
    >
      {(["Patch", "Inline"] as const).map((label) => {
        const isInline = label === "Inline";
        return (
          <button
            key={label}
            aria-pressed={isInline === inline}
            disabled={isInline && !singleFile}
            title={
              isInline && !singleFile
                ? "Select a file to view inline changes"
                : undefined
            }
            onClick={() => onChange(isInline)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
