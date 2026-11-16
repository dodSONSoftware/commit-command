import { FinderLink } from "./FinderLink";
import type { Bridge } from "../services/bridge";
import type { BatchReview } from "../services/response.generated";
import { bytes, pathText } from "../stores/model";
export const reviewText = (text: string) =>
  bytes(Array.from(new TextEncoder().encode(text)));
export function BulkReview({
  plan,
  bridge,
  workspace,
}: {
  plan: BatchReview;
  bridge: Bridge;
  workspace: string;
}) {
  const blocked = plan.items.filter(
    (item) => item.issue || !item.selected.length,
  ).length;
  return (
    <section className="bulk-review-summary" aria-label="Reviewed repositories">
      <p role="status">
        {plan.items.length}{" "}
        {plan.items.length === 1 ? "repository" : "repositories"} · {blocked}{" "}
        blocked
      </p>
      <p>
        Commits run in the order below and stop at the first failure. Completed
        commits are kept. This creates local commits; it does not push them.
      </p>
      {!plan.executable && (
        <p role="alert">
          Resolve the blocked repositories and prepare a fresh review before
          committing.
        </p>
      )}
      <ol>
        {plan.items.map((item) => (
          <li key={item.worktree}>
            <h3>
              {pathText(item.path).split("/").filter(Boolean).at(-1)} ·{" "}
              {reviewText(item.branch.replace(/^refs\/heads\//, "")) ||
                "Branch unavailable"}
            </h3>
            <FinderLink
              bridge={bridge}
              workspace={workspace}
              worktree={item.worktree}
              path={item.path}
            />
            {item.issue ? (
              <p role="alert">Blocked: {reviewText(item.issue.message)}</p>
            ) : (
              <>
                <h4>Effective commit message</h4>
                <pre className="bulk-effective-message">
                  {reviewText(item.message)}
                </pre>
                <p>
                  {item.selected.length} included{" "}
                  {item.selected.length === 1 ? "path" : "paths"} ·{" "}
                  {item.hooks === "bypass_all"
                    ? "Hooks bypassed"
                    : "Hooks enabled"}{" "}
                  ·{" "}
                  {item.signer
                    ? `Signing: ${reviewText(item.signer)}`
                    : "Unsigned commit"}
                  {item.signing === "unsigned" && " (explicit override)"}
                </p>
                <details open={plan.items.length === 1}>
                  <summary>Included paths and content sources</summary>
                  <ul>
                    {item.selected.map((file, i) => (
                      <li key={i}>
                        {pathText(file.path)} ·{" "}
                        {file.source === "index"
                          ? "Staged content"
                          : "Working file content"}
                      </li>
                    ))}
                  </ul>
                </details>
              </>
            )}
            {item.dependencies.length > 0 && (
              <p className="warning">
                Depends on{" "}
                {item.dependencies
                  .map((id) => {
                    const child = plan.items.find((i) => i.worktree === id);
                    return child ? pathText(child.path).split("/").at(-1) : id;
                  })
                  .join(", ")}
                . After a selected submodule commits, this parent requires a
                fresh review for its updated submodule reference.
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
