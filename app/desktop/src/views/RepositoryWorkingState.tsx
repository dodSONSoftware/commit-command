import type { StoredWorktree } from "../services/response.generated";
import { matchesAttention, overviewStatus } from "../stores/model";
export function RepositoryWorkingState({ entry }: { entry: StoredWorktree }) {
  const counts = entry.status?.counts;
  const labels = counts
    ? [
        counts.conflicted ? `${counts.conflicted} conflicted` : "",
        counts.staged ? `${counts.staged} staged` : "",
        counts.unstaged ? `${counts.unstaged} unstaged` : "",
        counts.untracked ? `${counts.untracked} untracked` : "",
      ].filter(Boolean)
    : [];
  const label = overviewStatus(entry) ?? "Not checked";
  const tone = matchesAttention(entry, "issues")
    ? "warning"
    : matchesAttention(entry, "modified")
      ? "modified"
      : "success";
  return (
    <div className="working-state">
      <span className={`badge ${tone}`}>
        {label.charAt(0).toUpperCase() + label.slice(1)}
      </span>
      {labels.length > 0 && <small>{labels.join(" · ")}</small>}
      {entry.issue && <small className="issue">{entry.issue.message}</small>}
    </div>
  );
}
