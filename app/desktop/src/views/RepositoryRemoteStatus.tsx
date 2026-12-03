import type { ReactNode } from "react";
import type { Snapshot } from "../services/response.generated";

function compactCheckTime(timestamp: number) {
  const date = new Date(timestamp);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function RepositoryRemoteStatus({
  snapshot,
  compact = false,
  onPull,
  onConfigureAuthentication,
  pullDisabled,
  showDetails = true,
  expanded = false,
  context,
}: {
  snapshot?: Snapshot | null;
  compact?: boolean;
  onConfigureAuthentication?: (trigger: HTMLButtonElement) => void;
  onPull?: () => void;
  pullDisabled?: boolean;
  showDetails?: boolean;
  expanded?: boolean;
  context?: ReactNode;
}) {
  const checked =
    typeof snapshot?.upstreamChecked === "number"
      ? snapshot.upstreamChecked
      : null;
  const error =
    typeof snapshot?.upstreamError === "string" ? snapshot.upstreamError : null;
  const checking = snapshot?.upstreamChecking === true;
  const stale = snapshot?.upstreamStale === true;
  const saved = snapshot?.upstreamLastKnown;
  const lastKnown =
    saved &&
    typeof saved === "object" &&
    "ahead" in saved &&
    "behind" in saved &&
    "checked" in saved &&
    typeof saved.ahead === "number" &&
    typeof saved.behind === "number" &&
    typeof saved.checked === "number"
      ? { ahead: saved.ahead, behind: saved.behind, checked: saved.checked }
      : null;
  const remotes = snapshot?.remotes;
  const tracking = snapshot?.tracking;
  const comparable = tracking?.ahead != null && tracking.behind != null;
  const ahead = tracking?.ahead ?? 0;
  const behind = tracking?.behind ?? 0;
  const noRemotes = remotes?.length === 0;
  const known = remotes != null;
  const comparisonLabel = noRemotes
    ? "○ No remote"
    : !known
      ? "? Remote status unknown"
      : !tracking
        ? "◇ No upstream"
        : !comparable
          ? error
            ? "? Upstream check failed"
            : "? Comparison unavailable"
          : ahead > 0 && behind > 0
            ? `↕ Diverged · ↑ ${ahead} ↓ ${behind}`
            : behind > 0
              ? `↓ Behind ${behind}`
              : ahead > 0
                ? `↑ Ahead ${ahead}`
                : checked
                  ? "✓ Up to date"
                  : "✓ Matches local tracking ref";
  const label =
    known && !noRemotes && tracking
      ? checking
        ? "Checking upstream…"
        : error
          ? "? Upstream check failed"
          : stale
            ? `Last known · ${comparisonLabel}`
            : comparisonLabel
      : comparisonLabel;
  // Persisted checks from earlier desktop versions carry only the Core error text.
  const missingSshProfile =
    known &&
    !noRemotes &&
    tracking &&
    !checking &&
    error?.endsWith(
      "SSH requires an explicit host-selected known-hosts file, public identity and agent socket",
    );
  const reachableWithoutProfile = error?.endsWith(
    "accepted a TCP connection. Assign an SSH profile to check the upstream.",
  );
  const repair =
    known &&
    !noRemotes &&
    tracking &&
    !checking &&
    error?.match(
      /The (SSH agent socket|known-hosts file|public identity file) is missing\./,
    );
  const setupLabel =
    reachableWithoutProfile && !checking && tracking && !noRemotes
      ? "SSH port reachable"
      : missingSshProfile
        ? "SSH profile required"
        : repair
          ? `Missing ${repair[1]}`
          : null;
  const tone =
    checking ||
    stale ||
    error ||
    noRemotes ||
    !known ||
    !tracking ||
    !comparable
      ? ""
      : behind > 0
        ? "warning"
        : ahead > 0
          ? "modified"
          : "success";
  const state = checking
    ? "checking"
    : error
      ? "error"
      : noRemotes
        ? "no-remote"
        : !known
          ? "unknown"
          : !tracking
            ? "no-upstream"
            : !comparable
              ? "unknown"
              : ahead > 0 && behind > 0
                ? "diverged"
                : behind > 0
                  ? "behind"
                  : ahead > 0
                    ? "ahead"
                    : "matches";
  const branch =
    snapshot?.branch?.replace(/^refs\/heads\//, "") ?? "local branch";
  const upstream =
    tracking?.reference.replace(/^refs\/remotes\//, "") ?? "server branch";
  const actionMessage =
    typeof snapshot?.upstreamActionMessage === "string"
      ? snapshot.upstreamActionMessage
      : null;
  return (
    <div className="remote-status">
      {checking && (
        <span className="workspace-spinner sync-spinner" aria-hidden="true" />
      )}
      {setupLabel && onConfigureAuthentication ? (
        <button
          type="button"
          className="badge sync-error"
          onClick={(event) => onConfigureAuthentication(event.currentTarget)}
        >
          {setupLabel} · Configure authentication
        </button>
      ) : (
        <span className={`badge ${tone} sync-${state}`}>
          {setupLabel ?? label}
        </span>
      )}
      {context}
      {showDetails &&
        checked &&
        !checking &&
        !stale &&
        !error &&
        comparable &&
        (ahead > 0 || behind > 0) && (
          <details open={expanded || undefined}>
            <summary>
              {ahead && behind
                ? "Compare branches"
                : `Review ${ahead || behind} ${ahead ? "outgoing" : "incoming"} commit${(ahead || behind) === 1 ? "" : "s"}`}
            </summary>
            <p>
              {behind > 0 && ahead === 0
                ? `Your ${branch} branch is missing ${behind} commit${behind === 1 ? "" : "s"} from ${upstream}.`
                : ahead > 0 && behind === 0
                  ? `Your ${branch} branch has ${ahead} commit${ahead === 1 ? "" : "s"} that are not on ${upstream}.`
                  : `Your ${branch} branch and ${upstream} both have commits the other does not have. They need to be reconciled before a fast-forward update is possible.`}
            </p>
            {[
              { label: "Incoming", count: behind, commits: snapshot?.incoming },
              { label: "Outgoing", count: ahead, commits: snapshot?.outgoing },
            ].map(
              ({ label, count, commits }) =>
                count > 0 &&
                Array.isArray(commits) && (
                  <section key={label}>
                    <strong>
                      {label === "Incoming"
                        ? "Available from the server"
                        : "Local commits to send"}
                      {count > commits.length &&
                        ` (latest ${commits.length} of ${count})`}
                    </strong>
                    <ul>
                      {commits.map((commit: string) => {
                        const space = commit.indexOf(" ");
                        return (
                          <li key={commit}>
                            <span>
                              {space < 0 ? commit : commit.slice(space + 1)}
                            </span>
                            {space >= 0 && (
                              <>
                                {" "}
                                <code className="muted">
                                  {commit.slice(0, space)}
                                </code>
                              </>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ),
            )}
            {behind > 0 && ahead === 0 && onPull && (
              <>
                <p>
                  A fast-forward brings these commits into your local branch
                  without creating a merge commit. Downloaded updates may need
                  to be saved locally first; each step has its own review.
                </p>
                <button type="button" className="pull-review-action" disabled={pullDisabled} onClick={onPull}>
                  Review fast-forward pull…
                </button>
              </>
            )}
          </details>
        )}
      {error && !checking && tracking && !noRemotes && (
        <small className="table-path">
          {missingSshProfile
            ? "Server reachability is unknown. Assign an SSH profile to enable the connection check."
            : error.replace(/^(?:Error: )?[a-z_]+: /, "")}
        </small>
      )}
      {actionMessage && (
        <p
          className={
            snapshot?.upstreamActionError ? "error" : "sync-action-progress"
          }
          role={snapshot?.upstreamActionError ? "alert" : "status"}
        >
          {actionMessage}
        </p>
      )}
      {checked && !(compact && lastKnown && (checking || error || stale)) && (
        <small className="table-path">
          {reachableWithoutProfile
            ? "Port checked"
            : error
              ? checking
                ? "Previous check failed"
                : "Check failed"
              : stale || checking
                ? "Last known result"
                : "Last checked"}
          {" · "}
          {compact ? compactCheckTime(checked) : new Date(checked).toLocaleString()}
        </small>
      )}
      {lastKnown && (checking || error || stale) && (
        <small className="table-path">
          Last successful check: {lastKnown.ahead} ahead · {lastKnown.behind}{" "}
          behind
          {" · "}
          {compact ? compactCheckTime(lastKnown.checked) : new Date(lastKnown.checked).toLocaleString()}
        </small>
      )}
      {showDetails && tracking && !noRemotes && !compact && (
        <small className="table-path">
          {reachableWithoutProfile
            ? "Branch comparison awaits SSH authentication"
            : checked && !error && !checking && !stale
              ? "Compared with upstream"
              : "Compared with local tracking ref"}
        </small>
      )}
      {showDetails && (
        <details>
          <summary>Remote details</summary>
          <p>
            {known
              ? noRemotes
                ? "No remotes configured."
                : `Configured remotes: ${remotes.join(", ")}`
              : "Remote configuration has not been observed. Refresh locally to inspect it."}
          </p>
          {snapshot && (
            <>
              <p>
                Branch:{" "}
                {snapshot.detached
                  ? "Detached HEAD"
                  : (snapshot.branch ?? "Unborn branch")}
              </p>
              <p>Upstream: {upstream}</p>
              {tracking && (
                <p>
                  {comparable
                    ? `${ahead} commits ready to send; ${behind} commits available from the server.`
                    : "Commit counts unavailable. The upstream ref may be missing locally."}
                </p>
              )}
              <p>
                Locally inspected{" "}
                {new Date(snapshot.observed_at_ms).toLocaleString()}.
              </p>
            </>
          )}
          {checked ? (
            <p>
              {error || "Upstream checked"} ·{" "}
              {new Date(checked).toLocaleString()}
            </p>
          ) : (
            <p>
              Counts use locally recorded refs; the server may have changed.
              Refresh workspace to check the current upstream. Open the
              repository’s Remotes and upstream panel for configuration and
              separately reviewed remote operations.
            </p>
          )}
        </details>
      )}
    </div>
  );
}
