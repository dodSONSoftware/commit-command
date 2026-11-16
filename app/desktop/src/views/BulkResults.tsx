import { FinderLink } from "./FinderLink";
import type { Bridge } from "../services/bridge";
import type { BatchView } from "../services/response.generated";
import { pathText } from "../stores/model";
import { batchOutcome, bulkOutcomeLabel, needsBulkRecovery } from "./bulkModel";
const phases = {
  proposed: "Review prepared",
  executing: "Committing",
  complete: "Completed",
  blocked: "Blocked",
  partial_failure: "Stopped after a failure",
  cancelled: "Cancelled",
  needs_reauthorization: "Fresh review required",
  interrupted: "Interrupted",
};
export function BulkResults({
  bridge,
  workspace,
  view,
  current,
  busy,
  onRetry,
  onRecovery,
}: {
  bridge: Bridge;
  workspace: string;
  view: BatchView;
  current?: string | null;
  busy: boolean;
  onRetry: (ids: string[]) => void;
  onRecovery?: () => void;
}) {
  const { record, outcomes } = view;
  const committed = outcomes.filter((o) => o.published).length;
  const recovery = outcomes.some(needsBulkRecovery);
  const retry = record.items
    .filter((item) => {
      const outcome = batchOutcome(view, item);
      return !outcome?.published && !needsBulkRecovery(outcome);
    })
    .map((item) => item.worktree);
  const running = record.phase === "executing" || record.phase === "proposed";
  return (
    <article
      className="bulk-result"
      aria-label={`Batch ${phases[record.phase]}`}
    >
      <h3>
        {phases[record.phase]} ·{" "}
        <time dateTime={new Date(record.created_at_ms).toISOString()}>
          {new Date(record.created_at_ms).toLocaleString()}
        </time>
      </h3>
      <p role="status">
        {committed} of {record.items.length}{" "}
        {record.items.length === 1 ? "repository" : "repositories"} confirmed
        committed locally.
        {record.phase === "partial_failure" &&
          " Execution stopped at the first failure."}
        {record.phase === "cancelled" && " Completed commits were kept."}
      </p>
      {record.issue && <p role="alert">{record.issue.message}</p>}
      <ol>
        {record.items.map((item) => {
          const outcome = batchOutcome(view, item);
          return (
            <li key={item.worktree}>
              <strong>
                {pathText(item.path).split("/").filter(Boolean).at(-1)}
              </strong>
              <span
                className={`badge ${needsBulkRecovery(outcome) || item.issue ? "warning" : outcome?.published ? "success" : ""}`}
              >
                {bulkOutcomeLabel(
                  item,
                  outcome,
                  current,
                  record.phase === "executing",
                )}
              </span>
              <FinderLink
                bridge={bridge}
                workspace={workspace}
                worktree={item.worktree}
                path={item.path}
              />
              {item.issue && <p>{item.issue.message}</p>}
              {outcome?.reason && <p>{outcome.reason}</p>}
            </li>
          );
        })}
      </ol>
      {recovery && (
        <div role="alert">
          <p>
            Inspect Operation results and recovery before retrying any
            unconfirmed commit. Recovery items are excluded from retry
            selection.
          </p>
          <button
            type="button"
            disabled={busy || !onRecovery}
            onClick={onRecovery}
          >
            Open Operation results and recovery
          </button>
        </div>
      )}
      {!running && retry.length > 0 && (
        <button type="button" disabled={busy} onClick={() => onRetry(retry)}>
          Select {retry.length} unfinished{" "}
          {retry.length === 1 ? "repository" : "repositories"} for review
        </button>
      )}
      <details>
        <summary>Batch technical details</summary>
        <code>{record.id}</code>
        <p>Recorded state: {record.phase}</p>
      </details>
    </article>
  );
}
