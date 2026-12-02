import { RepositoryRemoteStatus } from "./RepositoryRemoteStatus";
import type {
  Inspection,
  ObservationPage,
  Settings,
  Snapshot,
} from "../services/response.generated";
import { bytes, pathText } from "../stores/model";
const text = (s: string) => bytes(Array.from(new TextEncoder().encode(s)));
const branchName = (s: string) => text(s.replace(/^refs\/heads\//, ""));
export function RemoteConnections({
  report,
  snapshot,
  observations,
  settings,
  authenticationError,
  onConfigure,
}: {
  report: Inspection;
  snapshot?: Snapshot | null;
  observations: ObservationPage | null;
  settings: Settings | null;
  authenticationError: string;
  onConfigure: (remote: string, trigger: HTMLButtonElement) => void;
}) {
  const upstream = report.upstream_remote;
  return (
    <>
      <section className="remote-summary" aria-label="Connection summary">
        <h3>Connection summary</h3>
        <dl className="remote-summary-grid">
          <div>
            <dt>Current branch</dt>
            <dd>
              {report.branch ? branchName(report.branch) : "Detached HEAD"}
            </dd>
          </div>
          <div>
            <dt>Upstream</dt>
            <dd>
              {report.upstream_remote && report.upstream_ref
                ? `${text(report.upstream_remote)} / ${branchName(report.upstream_ref)}`
                : "No unambiguous upstream configured"}
            </dd>
          </div>
          <div>
            <dt>Configured remotes</dt>
            <dd>{report.remotes.length}</dd>
          </div>
          <div>
            <dt>Sync with server</dt>
            <dd>
              <RepositoryRemoteStatus
                snapshot={snapshot}
                onConfigureAuthentication={
                  upstream
                    ? (trigger) => onConfigure(upstream, trigger)
                    : undefined
                }
                compact
                showDetails={false}
              />
            </dd>
          </div>
        </dl>
        <p className="muted">
          Local configuration inspected{" "}
          <time>{new Date(report.observed_at_ms).toLocaleString()}</time>. Sync
          status uses the latest workspace upstream check, shown with its date.
          Refresh workspace to check the server again; Refresh remotes reloads
          local connection settings.
        </p>
        {report.remotes.length === 0 && (
          <div className="remote-empty">
            <h3>No remote configured</h3>
            <p>
              You can keep working and committing locally. Configure a remote in
              Git, then refresh remotes to see it here.
            </p>
          </div>
        )}
        {report.issues.map((issue, i) => (
          <p role="status" key={i}>
            {text(issue)}
          </p>
        ))}
      </section>
      <div className="remote-cards">
        {report.remotes.map((remote) => {
          const scopedAssignment = settings?.assignments.find(
            (a) => a.remote === remote.name,
          );
          const profile = settings?.profiles.find(
            (p) => p.id === scopedAssignment?.profile,
          );
          const lastCheck = observations?.items.find(
            (o) => o.plan.remote === remote.name && o.phase === "complete",
          );
          const sameDestinations =
            JSON.stringify(remote.fetch) === JSON.stringify(remote.push);
          return (
            <article
              className="remote-card"
              key={remote.name}
              aria-label={`Remote ${text(remote.name)}`}
            >
              <header>
                <h3>{text(remote.name)}</h3>
                <button
                  onClick={(event) =>
                    onConfigure(remote.name, event.currentTarget)
                  }
                >
                  Configure authentication · {text(remote.name)}
                </button>
              </header>
              <dl>
                {(["fetch", "push"] as const)
                  .filter(
                    (direction) => direction === "fetch" || !sameDestinations,
                  )
                  .map((direction) => (
                    <div key={direction}>
                      <dt>
                        {sameDestinations
                          ? "Fetch and push destination"
                          : direction === "fetch"
                            ? "Fetch destination"
                            : "Push destination"}
                      </dt>
                      {remote[direction].length === 0 ? (
                        <dd>No unambiguous destination reported</dd>
                      ) : (
                        remote[direction].map((destination, i) => (
                          <dd key={i}>
                            <code>{text(destination.display)}</code>
                            <span className="badge">
                              {destination.transport}
                            </span>
                            {destination.credentials_hidden && (
                              <p>
                                Embedded login or sensitive URL fields hidden.
                              </p>
                            )}
                            {destination.restrictions.map((restriction, j) => (
                              <p role="status" key={j}>
                                {text(restriction)}
                              </p>
                            ))}
                          </dd>
                        ))
                      )}
                    </div>
                  ))}
                <div>
                  <dt>Authentication assignment</dt>
                  <dd>
                    {authenticationError ||
                      (settings
                        ? profile
                          ? text(profile.name)
                          : "No saved profile assigned"
                        : "Loading authentication settings…")}
                  </dd>
                </div>
                <div>
                  <dt>Last saved server check</dt>
                  <dd>
                    {lastCheck
                      ? `${branchName(lastCheck.plan.reference)} · ${lastCheck.observed_at_ms == null ? "Time unknown" : new Date(lastCheck.observed_at_ms).toLocaleString()} · ${lastCheck.oid ? lastCheck.oid.hex.slice(0, 12) : "Branch absent"}`
                      : observations
                        ? "No completed check in loaded history"
                        : "History not loaded"}
                  </dd>
                </div>
              </dl>
              <p className="muted">
                Assignments are checked against the exact destination during
                review. Saved checks describe past server observations.
              </p>
              {remote.issues.map((issue, i) => (
                <p role="status" key={i}>
                  {text(issue)}
                </p>
              ))}
              <details>
                <summary>Configuration details · {text(remote.name)}</summary>
                <p>
                  {remote.fetch_refspec_count} fetch refspecs ·{" "}
                  {remote.push_refspec_count} push refspecs
                </p>
                <ul>
                  {remote.origins.map((origin, i) => (
                    <li key={i}>
                      {origin.scope} ·{" "}
                      {origin.file
                        ? pathText(origin.file)
                        : "Command configuration"}
                    </li>
                  ))}
                </ul>
              </details>
            </article>
          );
        })}
      </div>
      {(report.credential_helper_configured ||
        report.ssh_command_configured ||
        report.proxy_configured ||
        report.tls_verification_disabled) && (
        <p role="status">
          Credential helper, SSH command, proxy or TLS overrides are configured.
          Inspection does not authorize them for network operations.
        </p>
      )}
    </>
  );
}
