import type { Snapshot } from "../services/response.generated";

export function RepositoryRemoteStatus({
  snapshot,
  compact = false,
  onPull,
  pullDisabled,
}: {
  snapshot?: Snapshot | null;
  compact?: boolean;
  onPull?: () => void;
  pullDisabled?: boolean;
}) {
  const checked =
    typeof snapshot?.upstreamChecked === "number"
      ? snapshot.upstreamChecked
      : null;
  const error =
    typeof snapshot?.upstreamError === "string" ? snapshot.upstreamError : null;
  const remotes = snapshot?.remotes;
  const tracking = snapshot?.tracking;
  const comparable = tracking?.ahead != null && tracking.behind != null;
  const ahead = tracking?.ahead ?? 0;
  const behind = tracking?.behind ?? 0;
  const noRemotes = remotes?.length === 0;
  const known = remotes != null;
  const label = noRemotes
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
  const tone =
    noRemotes || !known || !tracking || !comparable
      ? ""
      : behind > 0
        ? "warning"
        : ahead > 0
          ? "modified"
          : "success";
  const state = noRemotes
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
  return (
    <div className="remote-status">
      <span className={`badge ${tone} sync-${state}`}>{label}</span>
      {checked && comparable && (ahead > 0 || behind > 0) && (
        <details>
          <summary>
            {ahead && behind
              ? "Compare branches"
              : `Review ${ahead || behind} ${ahead ? "outgoing" : "incoming"} commit${(ahead || behind) === 1 ? "" : "s"}`}
          </summary>
          <p>
            {snapshot?.branch} · {tracking?.reference}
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
                    {label}
                    {count > commits.length &&
                      ` (latest ${commits.length} of ${count})`}
                  </strong>
                  <ul>
                    {commits.map((commit: string) => (
                      <li key={commit}>{commit}</li>
                    ))}
                  </ul>
                </section>
              ),
          )}
          {behind > 0 && ahead === 0 && onPull && (
            <button type="button" disabled={pullDisabled} onClick={onPull}>
              Review fast-forward pull…
            </button>
          )}
        </details>
      )}
      {tracking && !noRemotes && !compact && (
        <small className="table-path">
          {checked
            ? "Compared with upstream"
            : "Compared with local tracking ref"}
        </small>
      )}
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
            <p>Upstream: {tracking?.reference ?? "Not configured"}</p>
            {tracking && (
              <p>
                {comparable
                  ? `${ahead} local-only commits; ${behind} upstream-only commits.`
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
            {error || "Upstream checked"} · {new Date(checked).toLocaleString()}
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
    </div>
  );
}
