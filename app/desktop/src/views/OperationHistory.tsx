import { WorkspacePageHeader } from "./WorkspacePageHeader";
import { VersionActionRecord } from "./VersionActionRecord";
import { useCallback, useEffect, useRef, useState } from "react";
import { publicationStatus } from "../services/publication";
import { value, type Bridge } from "../services/bridge";
import type { OperationAuditQuery } from "../services/request.generated";
import type {
  AuditEntry,
  OperationAuditPage,
  StoredWorktree,
} from "../services/response.generated";
import { bytes, pathText, repoName } from "../stores/model";
import { ObservationRecords } from "./ObservationHistory";
import { UpstreamRecord } from "./UpstreamRecord";
import { FetchImportRecords } from "./FetchImportHistory";
import { FetchCaptureRecords } from "./FetchCaptureHistory";

const kinds = [
  "pull",
  "stage",
  "unstage",
  "commit",
  "batch_commit",
  "remote_observation",
  "fetch_capture",
  "fetch_import",
  "upstream_setup",
  "push_check",
  "push_publication",
  "push_batch",
  "version_action",
] as const;
const operationName = (kind: string) =>
  kind === "fetch_capture"
    ? "branch download"
    : kind === "fetch_import"
      ? "captured branch import"
      : kind.replaceAll("_", " ");
const results = [
  "pending",
  "complete",
  "blocked",
  "cancelled",
  "interrupted",
  "needs_attention",
] as const;
const emptyQuery: OperationAuditQuery = {
  offset: 0,
  worktree: null,
  operation_kind: null,
  result: null,
  since_ms: null,
  until_ms: null,
};
const text = (value: string) =>
  bytes(Array.from(new TextEncoder().encode(value)));
export function OperationHistory({
  bridge,
  workspace,
  workspaceName,
  headerDock,
  entries,
  busy,
  act,
  revision,
  enabled = false,
}: {
  enabled?: boolean;
  bridge: Bridge;
  workspace: string;
  workspaceName?: string;
  headerDock?: HTMLElement | null;
  entries: StoredWorktree[];
  busy: boolean;
  act: (action: () => Promise<void>) => Promise<void>;
  revision: number;
}) {
  const [page, setPage] = useState<OperationAuditPage | null>(null);
  const [kind, setKind] = useState<OperationAuditQuery["operation_kind"]>(null);
  const [result, setResult] = useState<OperationAuditQuery["result"]>(null);
  const [worktree, setWorktree] = useState("");
  const [since, setSince] = useState("");
  const [until, setUntil] = useState("");
  const applied = useRef<OperationAuditQuery>(emptyQuery);
  const [appliedFilters, setAppliedFilters] = useState({
    kind,
    result,
    worktree,
    since,
    until,
  });
  const filtersPending =
    kind !== appliedFilters.kind ||
    result !== appliedFilters.result ||
    worktree !== appliedFilters.worktree ||
    since !== appliedFilters.since ||
    until !== appliedFilters.until;
  const [applying, setApplying] = useState(false);
  const sequence = useRef(0);
  const load = useCallback(
    async (query: OperationAuditQuery) => {
      const request = ++sequence.current;
      if (!query.offset) setPage(null);
      const data = value(
        await bridge.request({ kind: "operation_audit", workspace, query }),
        "operation_audit",
      );
      if (request === sequence.current)
        setPage((previous) =>
          query.offset && previous
            ? { items: [...previous.items, ...data.items], next: data.next }
            : data,
        );
      return request === sequence.current;
    },
    [bridge, workspace],
  );
  useEffect(() => {
    const requests = sequence;
    void act(async () => {
      await load({ ...applied.current, offset: 0 });
    });
    return () => {
      ++requests.current;
    };
  }, [act, load, revision]);
  const recover = (operation: string) =>
    void act(async () => {
      await bridge.request({ kind: "review_recovery", workspace, operation });
    });
  return (
    <section>
      <WorkspacePageHeader target={headerDock}>
        <header className="activity-header">
          <div>
            <h1>Operation results</h1>
            {workspaceName && <strong>{workspaceName}</strong>}
            <p className="muted">
              Review recorded operations and their results across this
              workspace.
            </p>
          </div>
          <button
            disabled={busy}
            onClick={() =>
              void act(async () => {
                await load({ ...applied.current, offset: 0 });
              })
            }
          >
            Refresh
          </button>
        </header>
        <form
          className="activity-filters"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || applying || !filtersPending) return;
            const query: OperationAuditQuery = {
              offset: 0,
              operation_kind: kind,
              result,
              worktree: worktree || null,
              since_ms: since ? Date.parse(`${since}T00:00:00Z`) : null,
              until_ms: until ? Date.parse(`${until}T23:59:59.999Z`) : null,
            };
            setApplying(true);
            void act(async () => {
              try {
                if (await load(query)) {
                  applied.current = query;
                  setAppliedFilters({ kind, result, worktree, since, until });
                }
              } finally {
                setApplying(false);
              }
            });
          }}
        >
          <label>
            Operation type
            <select
              aria-label="Audit operation type"
              value={kind ?? ""}
              onChange={(e) =>
                setKind(kinds.find((kind) => kind === e.target.value) ?? null)
              }
            >
              <option value="">All types</option>
              {kinds.map((kind) => (
                <option key={kind} value={kind}>
                  {operationName(kind)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Result
            <select
              aria-label="Audit result"
              value={result ?? ""}
              onChange={(e) =>
                setResult(
                  results.find((result) => result === e.target.value) ?? null,
                )
              }
            >
              <option value="">All results</option>
              {results.map((result) => (
                <option key={result} value={result}>
                  {result.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label>
            Repository
            <select
              aria-label="Audit repository"
              value={worktree}
              onChange={(e) => setWorktree(e.target.value)}
            >
              <option value="">Entire workspace</option>
              {entries.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {repoName(entry)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Since UTC
            <input
              aria-label="Audit since"
              type="date"
              value={since}
              onChange={(e) => setSince(e.target.value)}
            />
          </label>
          <label>
            Until UTC
            <input
              aria-label="Audit until"
              type="date"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
            />
          </label>
          <button
            className={
              filtersPending && !busy && !applying ? "action-shine" : undefined
            }
            disabled={busy || applying || !filtersPending}
          >
            Apply audit filters
          </button>
        </form>
        <p className="operations-explanation">
          Viewing results does not run operations or contact a server. Results
          describe recorded outcomes. Interrupted reviews carry no authority.
          Needs attention includes partial batches, unresolved publication,
          reconciliation and post-processing failures; inspect exact details
          below. Remote OIDs describe past server observations, not current
          synchronization.
        </p>
      </WorkspacePageHeader>
      <div className="operations">
        {page?.items.length === 0 && (
          <p>No recorded operations match these filters.</p>
        )}
        {page?.items.map((item) => (
          <section
            className="operation-card"
            key={`${item.operation_kind}:${item.id}`}
            aria-label={`${operationName(item.operation_kind)} · ${item.id}`}
          >
            <h2>
              {operationName(item.operation_kind)} ·{" "}
              {item.result.replaceAll("_", " ")}
            </h2>
            <p className="operation-card-meta">
              <code>{item.id}</code> ·{" "}
              <time>{new Date(item.created_at_ms).toISOString()}</time>
            </p>
            {item.record.kind === "local" && (
              <LocalRecord record={item.record.value} onRecover={recover} />
            )}
            {item.record.kind === "remote_observation" && (
              <ObservationRecords items={[item.record.value]} />
            )}
            {item.record.kind === "fetch_capture" && (
              <FetchCaptureRecords items={[item.record.value]} />
            )}
            {item.record.kind === "version_action" && (
              <VersionActionRecord
                item={item.record.value}
                bridge={bridge}
                workspace={workspace}
                enabled={enabled}
                busy={busy}
                act={act}
              />
            )}
            {item.record.kind === "push_batch" && (
              <article aria-label="Guided push queue record">
                <h3>Guided push queue · {item.record.value.phase}</h3>
                <p>
                  Planning data grants no authority. Each publication has its
                  own independent exact review and outcome. Stopped or
                  interrupted queues require fresh planning; history never
                  resumes them.
                </p>
                {item.record.value.items.map((progress) => {
                  const entry = entries.find((e) => e.id === progress.worktree);
                  return (
                    <p key={progress.worktree}>
                      {entry ? pathText(entry.display_path) : progress.worktree}{" "}
                      · {progress.phase.replaceAll("_", " ")}
                      {progress.publication && (
                        <>
                          {" "}
                          · <code>{progress.publication}</code>
                        </>
                      )}
                    </p>
                  );
                })}
                {item.record.value.issue && (
                  <p role="alert">{text(item.record.value.issue.message)}</p>
                )}
              </article>
            )}
            {item.record.kind === "push_publication" && (
              <PushPublicationRecord
                bridge={bridge}
                workspace={workspace}
                item={item.record.value}
                busy={busy}
                act={act}
              />
            )}
            {item.record.kind === "push_check" && (
              <article aria-label="Pre-push hook check record">
                <h3>Pre-push check · {item.record.value.phase}</h3>
                <p>
                  {item.record.value.plan.preview.destination} ·{" "}
                  {item.record.value.plan.preview.destination_ref}
                </p>
                <p>
                  {item.record.value.plan.preview.source_ref} ·{" "}
                  {item.record.value.source_oid.hex}
                </p>
                <p>
                  Hook policy: {item.record.value.plan.hooks} · hook passed:{" "}
                  {String(item.record.value.hook_passed)}
                </p>
                <p>
                  No publication was started by this check. Separately approved
                  publication has its own record. This check grants no push
                  authority. Interrupted hooks are never replayed; inspect
                  effects before a fresh review.
                </p>
                {item.record.value.issue && (
                  <p role="alert">{item.record.value.issue}</p>
                )}
              </article>
            )}
            {item.record.kind === "pull" && (
              <article aria-label="Pull record">
                <h3>Pull · {item.record.value.phase.replaceAll("_", " ")}</h3>
                <p>
                  {item.record.value.plan.branch} ←{" "}
                  {item.record.value.plan.tracking_ref}
                </p>
                <p>
                  {item.record.value.plan.old} → {item.record.value.plan.target}
                </p>
              </article>
            )}
            {item.record.kind === "upstream_setup" && (
              <UpstreamRecord
                item={item.record.value}
                busy={busy}
                onRecover={(operation) =>
                  void act(async () => {
                    await bridge.request({
                      kind: "review_upstream_recovery",
                      workspace,
                      operation,
                    });
                  })
                }
              />
            )}
            {item.record.kind === "fetch_import" && (
              <FetchImportRecords
                items={[item.record.value]}
                busy={busy}
                onRecover={(operation) =>
                  void act(async () => {
                    await bridge.request({
                      kind: "review_fetch_import_recovery",
                      workspace,
                      operation,
                    });
                  })
                }
              />
            )}
            {item.record.kind === "batch" && (
              <article>
                <span
                  className={`badge ${item.record.value.record.phase === "complete" ? "success" : "warning"}`}
                >
                  {item.record.value.record.phase.replaceAll("_", " ")}
                </span>
                <p>
                  Batch phase:{" "}
                  {item.record.value.record.phase.replaceAll("_", " ")}. A
                  partial batch may include published commits; inspect each
                  item.
                </p>
                {item.record.value.record.issue && (
                  <p role="alert">
                    {text(item.record.value.record.issue.message)}
                  </p>
                )}
                {item.record.value.record.items.map((entry) => (
                  <p key={entry.worktree}>
                    {pathText(entry.path)} ·{" "}
                    {entry.operation ?? "No operation prepared"}
                    {entry.issue && ` · ${text(entry.issue.message)}`}
                  </p>
                ))}
                {item.record.value.outcomes.map((outcome) => (
                  <p key={outcome.operation_id}>
                    {outcome.operation_id} ·{" "}
                    {outcome.phase.replaceAll("_", " ")} ·{" "}
                    {publicationStatus(outcome)} · Index reconciled:{" "}
                    {String(outcome.index_reconciled)}
                    {outcome.reason && ` · ${text(outcome.reason)}`}
                  </p>
                ))}
              </article>
            )}
          </section>
        ))}
        {page?.next != null && (
          <button
            disabled={busy}
            onClick={() =>
              void act(async () => {
                await load({ ...applied.current, offset: page.next! });
              })
            }
          >
            Load more results
          </button>
        )}
      </div>
    </section>
  );
}

function LocalRecord({
  record,
  onRecover,
}: {
  record: AuditEntry;
  onRecover: (operation: string) => void;
}) {
  const op = record.outcome;
  return (
    <article>
      <span
        className={`badge ${op.phase === "complete" ? "success" : "warning"}`}
      >
        {op.phase.replaceAll("_", " ")}
      </span>
      <p>{text(record.subject)}</p>
      <p
        role={op.phase === "blocked" ? "alert" : undefined}
        className={op.phase === "blocked" ? "error" : undefined}
      >
        {op.phase === "blocked"
          ? `${record.kind === "stage" ? "Files were not staged" : record.kind === "unstage" ? "Files were not unstaged" : "Commit was not created"}. ${text(op.reason ?? "The operation failed.")}`
          : op.phase === "complete"
            ? record.kind === "stage"
              ? "Files staged successfully."
              : record.kind === "unstage"
                ? "Files unstaged successfully."
                : "Commit created successfully."
            : text(
                op.reason ??
                  "The operation did not finish. Inspect its details before retrying.",
              )}
      </p>
      <details>
        <summary>Technical details</summary>
        {record.events.map((event, i) => (
          <p key={i}>
            {new Date(event.at_ms).toLocaleString()} · {event.phase} ·
            Published: {String(event.published)}
          </p>
        ))}
        {!record.events_complete && (
          <p>Phase history exceeds the display limit.</p>
        )}
        <p>
          {op.reason
            ? text(op.reason)
            : op.published
              ? "Commit published; inspect reconciliation and post-processing below."
              : "No commit publication recorded."}
        </p>
        <p>
          {publicationStatus(op)} · Index reconciled:{" "}
          {String(op.index_reconciled)}
        </p>
        {op.new_head && <code>{op.new_head}</code>}
        {op.post_processing.map((result, i) => (
          <p key={i}>{text(result)}</p>
        ))}
      </details>
      {![
        "complete",
        "blocked",
        "published_with_post_processing_failure",
        "cancelled_before_publication",
        "needs_reauthorization",
        "proposed",
        "approved",
      ].includes(op.phase) && (
        <button onClick={() => onRecover(op.operation_id)}>
          Inspect guarded recovery
        </button>
      )}
    </article>
  );
}

function PushPublicationRecord({
  bridge,
  workspace,
  item,
  busy,
  act,
}: {
  bridge: Bridge;
  workspace: string;
  item: import("../services/response.generated").PushPublication;
  busy: boolean;
  act: (action: () => Promise<void>) => Promise<void>;
}) {
  const [observations, setObservations] = useState<
    import("../services/response.generated").Observation[]
  >([]);
  const [observation, setObservation] = useState("");
  const unresolved = [
    "unconfirmed",
    "interrupted",
    "publishing",
    "checking",
    "preparing",
  ].includes(item.phase);
  return (
    <article aria-label="Push publication record">
      <h3>Exact push · {item.phase}</h3>
      <p>
        {item.plan.check.preview.destination} ·{" "}
        {item.plan.check.preview.destination_ref}
      </p>
      <p>
        Approved source: <code>{item.plan.check.preview.source_oid.hex}</code>
      </p>
      <p>
        Expected previous tip:{" "}
        <code>{item.plan.check.preview.observed_oid.hex}</code>
      </p>
      <p>
        {item.published
          ? "Verified publication completed."
          : item.may_have_published
            ? "Publication may have occurred. Inspect fresh destination evidence before any new approval."
            : "No publication completion recorded."}
      </p>
      {item.remote_state && (
        <p>
          Observed destination: {item.remote_state.replaceAll("_", " ")}. This
          records the observed state and does not prove which actor changed it.
        </p>
      )}
      {item.issue && <p role="alert">{text(item.issue.message)}</p>}
      {unresolved && (
        <>
          <p>
            First approve a fresh destination observation in Remotes. Recovery
            records that evidence only; it never retries a push or hook.
          </p>
          <button
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const page = value(
                  await bridge.request({
                    kind: "remote_observations",
                    workspace,
                    worktree: item.plan.check.worktree,
                    offset: 0,
                  }),
                  "remote_observations",
                );
                setObservations(
                  page.items.filter((v) => v.phase === "complete"),
                );
                setObservation("");
              })
            }
          >
            Load destination observations
          </button>
          <label>
            Recovery observation
            <select
              disabled={busy}
              value={observation}
              onChange={(e) => setObservation(e.target.value)}
            >
              <option value="">Choose fresh observation</option>
              {observations.map((v) => (
                <option key={v.plan.id} value={v.plan.id}>
                  {v.plan.remote} · {v.plan.reference} ·{" "}
                  {v.observed_at_ms
                    ? new Date(v.observed_at_ms).toISOString()
                    : "Unknown time"}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={busy || !observation}
            onClick={() =>
              void act(async () => {
                await bridge.request({
                  kind: "review_push_publication_recovery",
                  workspace,
                  operation: item.plan.id,
                  observation,
                });
              })
            }
          >
            Review publication recovery
          </button>
        </>
      )}
    </article>
  );
}
