import { useLayoutEffect, useRef, useState } from "react";
import { pathText } from "../stores/model";
import { BulkReview } from "./BulkReview";
import { value, type Bridge } from "../services/bridge";
import type { Request } from "../services/request.generated";
import type {
  ReviewDisplay,
  ReviewedOperation,
} from "../services/response.generated";

const labels: Record<ReviewedOperation, string> = {
  commit: "Commit changes",
  pull: "Pull reviewed commit",
  bulk_commit: "Commit reviewed changes",
  push: "Push reviewed commit",
  pre_push_check: "Run pre-push check",
  observe_branch: "Observe branch",
  download_branch: "Download branch",
  import_branch: "Import captured branch",
  set_upstream: "Set upstream",
};
const operations = {
  propose: "commit",
  review_pull: "pull",
  review_batch: "bulk_commit",
  review_push_publication: "push",
  review_push_batch_item: "push",
  review_push_check: "pre_push_check",
  review_remote_observation: "observe_branch",
  review_fetch_capture: "download_branch",
  review_fetch_import: "import_branch",
  review_upstream_setup: "set_upstream",
} as const satisfies Partial<Record<Request["kind"], ReviewedOperation>>;

export function useOperationReview(bridge: Bridge, scope: string) {
  const dialog = useRef<HTMLDialogElement>(null);
  const context = useRef<AbortController | null>(null);
  const decision = useRef<((execute: boolean) => void) | null>(null);
  const [display, setDisplay] = useState<ReviewDisplay | null>(null);
  const [pushResult, setPushResult] = useState<{
    scope: string;
    message: string;
  } | null>(null);
  useLayoutEffect(() => {
    const active = new AbortController();
    context.current = active;
    return () => {
      active.abort();
      decision.current?.(false);
    };
  }, [bridge, scope]);

  useLayoutEffect(() => {
    if (!display) return;
    const element = dialog.current!;
    element.showModal();
    const expiry = window.setTimeout(
      () => decision.current?.(false),
      Math.max(0, display.expires_at_ms - Date.now()),
    );
    return () => {
      window.clearTimeout(expiry);
      element.close();
    };
  }, [display]);

  async function review(
    request: Extract<Request, { kind: keyof typeof operations }>,
    callbacks?: { onExecuting?: (plan: ReviewDisplay) => void; owner?: symbol },
  ) {
    const active = context.current;
    if (!active || active.signal.aborted) return;
    setPushResult(null);
    const plan = value(await bridge.request(request), "review");
    const operation = operations[request.kind];
    if (plan.operation !== operation)
      throw new Error("Unexpected operation in prepared review");
    let execute = false;
    if (
      !active.signal.aborted &&
      !decision.current &&
      plan.expires_at_ms > Date.now()
    ) {
      execute = await new Promise<boolean>((resolve) => {
        decision.current = (answer) => {
          decision.current = null;
          setDisplay(null);
          resolve(answer);
        };
        setDisplay(plan);
      });
    }
    if (!execute || active.signal.aborted) {
      await bridge.request({
        kind: "cancel_reviewed_operation",
        id: plan.id,
        operation,
      });
      return;
    }
    callbacks?.onExecuting?.(plan);
    const execution: Extract<Request, { kind: "execute_reviewed_operation" }> =
      {
        kind: "execute_reviewed_operation",
        id: plan.id,
        operation,
      };
    const outcome = value(
      await (callbacks?.owner
        ? bridge.request(execution, callbacks.owner)
        : bridge.request(execution)),
      "executed",
    ).result;
    if (
      (operation === "push" || operation === "pull") &&
      !active.signal.aborted &&
      outcome &&
      typeof outcome === "object" &&
      "phase" in outcome
    ) {
      const issue =
        "issue" in outcome &&
        outcome.issue &&
        typeof outcome.issue === "object" &&
        "message" in outcome.issue
          ? String(outcome.issue.message)
          : "";
      setPushResult({
        scope,
        message: `${operation === "pull" ? "Pull" : "Push"} result: ${String(outcome.phase).replaceAll("_", " ")}${issue ? ". " + issue : ""}`,
      });
    }
    return { outcome };
  }

  const reviewDialog = (
    <>
      {pushResult?.scope === scope && <p role="status">{pushResult.message}</p>}
      {display && display.operation && (
        <dialog
          className={`operation-review${display.operation === "bulk_commit" ? " bulk-operation-review" : ""}`}
          data-operation={display.operation}
          ref={dialog}
          aria-label={display.title}
          onCancel={(event) => {
            event.preventDefault();
            decision.current?.(false);
          }}
        >
          <h2>{display.title}</h2>
          <div className="review-content" tabIndex={0}>
            {display.operation !== "bulk_commit" &&
              display.operation !== "commit" &&
              (display.operation === "pull" ||
              display.operation === "import_branch" ? (
                <p className="review-summary">{display.summary}</p>
              ) : (
                <pre>{display.summary}</pre>
              ))}
            {display.operation === "commit" ? (
              <>
                {display.commit ? (
                  <article className="single-commit-review">
                    <p>
                      <strong>
                        {display.commit.branch.replace(/^refs\/heads\//, "")}
                      </strong>{" "}
                      · {pathText(display.commit.worktree)}
                    </p>
                    <h3>Commit message</h3>
                    <pre>{display.commit.message}</pre>
                    <h3>Included files · {display.commit.selected.length}</h3>
                    <ul>
                      {display.commit.selected.map((selection) => (
                        <li
                          key={`${selection.source}:${pathText(selection.path)}`}
                        >
                          <code>{pathText(selection.path)}</code> ·{" "}
                          {selection.source === "index"
                            ? "Staged content"
                            : "Working file content"}
                        </li>
                      ))}
                    </ul>
                    <p>
                      Hooks{" "}
                      {display.commit.hooks === "execute"
                        ? "enabled"
                        : "disabled"}{" "}
                      ·{" "}
                      {display.commit.signer
                        ? `Signed with ${display.commit.signer}`
                        : "Unsigned commit"}
                    </p>
                    <p>
                      This creates a local commit. It does not push to a server.
                    </p>
                  </article>
                ) : (
                  <p role="alert">
                    Structured commit review is unavailable. Cancel and prepare
                    a fresh review.
                  </p>
                )}
                <details>
                  <summary>Included changes and technical details</summary>
                  <pre>{display.content}</pre>
                </details>
              </>
            ) : display.operation === "bulk_commit" ? (
              <>
                {display.bulk ? (
                  <BulkReview
                    plan={display.bulk}
                    bridge={bridge}
                    workspace={scope}
                  />
                ) : (
                  <p role="alert">
                    Structured review is unavailable. Cancel and prepare a fresh
                    review.
                  </p>
                )}
                <details>
                  <summary>Exact technical review</summary>
                  <pre>{display.content}</pre>
                </details>
              </>
            ) : display.operation === "pull" ||
              display.operation === "import_branch" ? (
              <details>
                <summary>Exact technical review</summary>
                <pre>{display.content}</pre>
              </details>
            ) : (
              <pre>{display.content}</pre>
            )}
          </div>
          <footer>
            <button
              type="button"
              autoFocus
              onClick={() => decision.current?.(false)}
            >
              Cancel review
            </button>
            <button
              type="button"
              className={
                display.operation === "bulk_commit" ||
                display.operation === "commit"
                  ? "primary action-shine"
                  : "primary"
              }
              disabled={
                (display.operation === "commit" &&
                  (!display.commit?.selected.length ||
                    !display.commit.message.trim())) ||
                (display.operation === "bulk_commit" &&
                  (!display.bulk?.executable ||
                    !display.bulk.items.length ||
                    display.bulk.items.some(
                      (item) => item.issue || !item.selected.length,
                    )))
              }
              onClick={() =>
                decision.current?.(
                  Date.now() < display.expires_at_ms &&
                    (display.operation !== "commit" ||
                      Boolean(
                        display.commit?.selected.length &&
                        display.commit.message.trim(),
                      )) &&
                    (display.operation !== "bulk_commit" ||
                      (!!display.bulk?.executable &&
                        display.bulk.items.length > 0 &&
                        display.bulk.items.every(
                          (item) => !item.issue && item.selected.length > 0,
                        ))),
                )
              }
            >
              {display.operation === "bulk_commit"
                ? `Commit changes in ${display.bulk?.items.length ?? 0} ${display.bulk?.items.length === 1 ? "repository" : "repositories"}`
                : labels[display.operation]}
            </button>
          </footer>
        </dialog>
      )}
    </>
  );
  return { review, reviewDialog, reviewing: display !== null };
}
