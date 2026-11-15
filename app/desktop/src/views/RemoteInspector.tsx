import { useOperationReview } from "./OperationReview";
import {
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { value, type Bridge } from "../services/bridge";
import type {
  Inspection,
  ObservationPage,
  FetchCapturePage,
  PushPreview,
} from "../services/response.generated";
import { bytes, pathText } from "../stores/model";
import { AuthenticationSettings } from "./AuthenticationSettings";
import { ObservationRecords } from "./ObservationHistory";
import { PushPreviewResult } from "./PushPreviewResult";
import { ChildReachabilityForm } from "./ChildReachabilityForm";
import { FetchCaptureRecords } from "./FetchCaptureHistory";
const text = (value: string) =>
  bytes(Array.from(new TextEncoder().encode(value)));
export function RemoteInspector({
  bridge,
  workspace,
  worktree,
  busy,
  act,
  enabled = false,
  revision,
  pushPlanning,
}: {
  revision?: number;
  pushPlanning?: ReactNode;
  bridge: Bridge;
  workspace: string;
  worktree: string;
  busy: boolean;
  act: (action: () => Promise<void>) => Promise<void>;
  enabled?: boolean;
}) {
  const { review, reviewDialog } = useOperationReview(
    bridge,
    `${workspace}:${worktree}`,
  );
  const [preview, setPreview] = useState<{
    context: string;
    value: PushPreview;
  } | null>(null);
  const previewSequence = useRef(0);
  const previewContext = `${workspace}:${worktree}:${revision ?? 0}`;
  const [showAuthentication, setShowAuthentication] = useState(false);
  const [report, setReport] = useState<Inspection | null>(null);
  const [remote, setRemote] = useState("");
  const [reference, setReference] = useState("");
  const [observations, setObservations] = useState<ObservationPage | null>(
    null,
  );
  const [captures, setCaptures] = useState<FetchCapturePage | null>(null);
  useEffect(() => {
    let live = true;
    void act(async () => {
      const next = value(
        await bridge.request({ kind: "remotes", workspace, worktree }),
        "remotes",
      );
      if (live) {
        setReport(next);
        setRemote("");
        setReference("");
      }
    });
    return () => {
      live = false;
    };
  }, [bridge, workspace, worktree, act]);
  const readCaptures = useCallback(
    async (offset = 0) =>
      value(
        await bridge.request({
          kind: "fetch_captures",
          workspace,
          worktree,
          offset,
        }),
        "fetch_captures",
      ),
    [bridge, workspace, worktree],
  );
  const readPage = useCallback(
    async (offset = 0) =>
      value(
        await bridge.request({
          kind: "remote_observations",
          workspace,
          worktree,
          offset,
        }),
        "remote_observations",
      ),
    [bridge, workspace, worktree],
  );
  useEffect(() => {
    if (revision == null) return;
    let live = true;
    void act(async () => {
      const [page, captures] = await Promise.all([readPage(), readCaptures()]);
      if (live) {
        setObservations(page);
        setCaptures(captures);
      }
    });
    return () => {
      live = false;
    };
  }, [revision, readPage, readCaptures, act]);
  async function refreshCaptures(offset = 0) {
    const page = await readCaptures(offset);
    setCaptures((previous) =>
      offset && previous
        ? { items: [...previous.items, ...page.items], next: page.next }
        : page,
    );
  }
  async function refresh(offset = 0) {
    const page = await readPage(offset);
    setObservations((previous) =>
      offset && previous
        ? { items: [...previous.items, ...page.items], next: page.next }
        : page,
    );
  }
  return (
    <section className="remote-inspector" aria-label="Repository remotes">
      {reviewDialog}
      {report?.remotes.length === 0 ? (
        <p>
          This repository has no remote. You can keep working and committing
          locally.
        </p>
      ) : (
        !report && <p>Loading configured remotes…</p>
      )}
      <button
        disabled={busy}
        onClick={() =>
          void act(async () => {
            setReport(
              value(
                await bridge.request({ kind: "remotes", workspace, worktree }),
                "remotes",
              ),
            );
          })
        }
      >
        Refresh remotes
      </button>
      {Boolean(report?.upstream_remote && report?.upstream_ref) && (
        <div>
          <button
            disabled={!enabled || busy}
            onClick={() =>
              void act(async () => {
                await review({ kind: "review_pull", workspace, worktree });
              })
            }
          >
            Pull fetched changes
          </button>
          <p>
            Download and import the remote branch first. Pull updates a clean
            local branch to its fetched upstream.
          </p>
        </div>
      )}
      <details className="remote-options">
        <summary>Connection settings</summary>
        <button
          disabled={busy}
          onClick={() => setShowAuthentication((v) => !v)}
          aria-expanded={showAuthentication}
        >
          Authentication profiles and assignments
        </button>
        {showAuthentication && (
          <AuthenticationSettings
            key={`${workspace}:${worktree}`}
            bridge={bridge}
            workspace={workspace}
            worktree={worktree}
            remotes={report?.remotes.map((r) => r.name) ?? []}
            busy={busy}
            enabled={enabled}
            revision={revision}
            act={act}
          />
        )}
      </details>
      {report && report.remotes.length > 0 && (
        <>
          <details>
            <summary>Git configuration details</summary>
            <p>
              Inspected{" "}
              <time>{new Date(report.observed_at_ms).toISOString()}</time> ·{" "}
              {report.branch ? text(report.branch) : "Detached HEAD"}
            </p>
            <p>
              Configured upstream:{" "}
              {report.upstream_remote && report.upstream_ref
                ? `${text(report.upstream_remote)} · ${text(report.upstream_ref)}`
                : "None or ambiguous"}
            </p>
            <p>
              Suggested push remote:{" "}
              {report.suggested_push_remote
                ? text(report.suggested_push_remote)
                : "None"}
              . Destination selection and authorization remain explicit.
            </p>
            {report.issues.map((issue, i) => (
              <p role="status" key={i}>
                {text(issue)}
              </p>
            ))}
            {(report.credential_helper_configured ||
              report.ssh_command_configured ||
              report.proxy_configured ||
              report.tls_verification_disabled) && (
              <p role="status">
                Credential helper, SSH command, proxy or TLS overrides are
                configured. Inspection does not authorize them for network
                operations.
              </p>
            )}
          </details>
          {report.remotes.map((remote) => (
            <article className="bulk-result" key={remote.name}>
              <h3>{text(remote.name)}</h3>
              <dl>
                {(["fetch", "push"] as const).map((direction) => (
                  <div key={direction}>
                    <dt>
                      {direction === "fetch"
                        ? "Fetch destinations"
                        : "Push destinations"}
                    </dt>
                    {remote[direction].map((destination, i) => (
                      <dd key={i}>
                        <code>{text(destination.display)}</code> ·{" "}
                        {destination.transport}
                        {destination.credentials_hidden && (
                          <p>Embedded login or sensitive URL fields hidden.</p>
                        )}
                        {destination.restrictions.map((restriction, j) => (
                          <p role="status" key={j}>
                            {text(restriction)}
                          </p>
                        ))}
                      </dd>
                    ))}
                  </div>
                ))}
              </dl>
              <p>
                {remote.fetch_refspec_count} configured fetch refspecs ·{" "}
                {remote.push_refspec_count} configured push refspecs
              </p>
              {remote.issues.map((issue, i) => (
                <p role="status" key={i}>
                  {text(issue)}
                </p>
              ))}
              <details>
                <summary>Configuration origins · {text(remote.name)}</summary>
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
          ))}
        </>
      )}
      {Boolean(report?.remotes.length) && (
        <details className="remote-options">
          <summary>Check a remote branch</summary>
          <p>
            Review the connection before checking the branch on the server. Your
            local branch stays unchanged.
          </p>
          <form
            className="activity-filters"
            onSubmit={(event) => {
              event.preventDefault();
              if (
                !enabled ||
                busy ||
                !remote ||
                !reference.startsWith("refs/heads/")
              )
                return;
              void act(async () => {
                await review({
                  kind: "review_remote_observation",
                  workspace,
                  worktree,
                  remote,
                  reference,
                });
                await refresh();
              });
            }}
          >
            <label>
              Remote to observe
              <select
                value={remote}
                onChange={(event) => setRemote(event.target.value)}
              >
                <option value="">Choose an inspected remote</option>
                {report?.remotes.map((item) => (
                  <option key={item.name} value={item.name}>
                    {text(item.name)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Full remote branch reference
              <input
                maxLength={1024}
                value={reference}
                placeholder={report?.branch ?? "refs/heads/main"}
                onChange={(event) => setReference(event.target.value)}
              />
            </label>
            <button
              disabled={
                !enabled ||
                busy ||
                !report?.remotes.some((item) => item.name === remote) ||
                !reference.startsWith("refs/heads/")
              }
            >
              Review remote observation
            </button>
          </form>
        </details>
      )}
      <details className="remote-options">
        <summary>Branch checks and downloads</summary>
        <button disabled={busy} onClick={() => void act(() => refresh())}>
          Refresh observation results
        </button>
        {observations?.items.length === 0 && (
          <p>No recorded observations for this repository.</p>
        )}
        <p>
          A completed observation of an existing branch can be downloaded after
          a separate review. The branch must still match its observed commit.
          Downloading does not update this repository.
        </p>
        <ObservationRecords
          items={observations?.items ?? []}
          upstreamDisabled={!enabled || busy}
          onUpstream={(observation) => {
            if (!enabled || busy) return;
            void act(async () => {
              await review({
                kind: "review_upstream_setup",
                workspace,
                worktree,
                observation,
              });
            });
          }}
          previewDisabled={busy}
          onPreview={(observation) => {
            if (busy) return;
            const sequence = ++previewSequence.current;
            const context = previewContext;
            void act(async () => {
              const data = value(
                await bridge.request({
                  kind: "push_preview",
                  workspace,
                  worktree,
                  observation,
                }),
                "push_preview",
              );
              if (sequence === previewSequence.current)
                setPreview({ context, value: data });
            });
          }}
          fetchDisabled={!enabled || busy}
          onFetch={(observation) => {
            if (!enabled || busy) return;
            void act(async () => {
              await review({
                kind: "review_fetch_capture",
                workspace,
                worktree,
                observation,
              });
              await refreshCaptures();
            });
          }}
        />
        {preview?.context === previewContext && (
          <>
            <PushPreviewResult preview={preview.value} />
            {preview.value.outgoing_gitlinks.some((r) =>
              r.mappings.some((m) => !m.issue && m.gitmodules_blob),
            ) && (
              <ChildReachabilityForm
                key={`${previewContext}:${preview.value.generated_at_ms}`}
                bridge={bridge}
                workspace={workspace}
                worktree={worktree}
                preview={preview.value}
                busy={busy}
                act={act}
              />
            )}
          </>
        )}
        {observations?.next != null && (
          <button
            disabled={busy}
            onClick={() => void act(() => refresh(observations.next!))}
          >
            Load older observations
          </button>
        )}
        <h3>Branch downloads</h3>
        <button
          disabled={busy}
          onClick={() => void act(() => refreshCaptures())}
        >
          Refresh branch downloads
        </button>
        {captures?.items.length === 0 && (
          <p>No recorded branch downloads for this repository.</p>
        )}
        <FetchCaptureRecords
          items={captures?.items ?? []}
          importDisabled={!enabled || busy}
          onImport={(capture) => {
            if (!enabled || busy) return;
            void act(async () => {
              await review({
                kind: "review_fetch_import",
                workspace,
                worktree,
                capture,
              });
            });
          }}
        />
        <p>
          Captured branch imports and interrupted publication recovery are
          listed in Operation results.
        </p>
        {captures?.next != null && (
          <button
            disabled={busy}
            onClick={() => void act(() => refreshCaptures(captures.next!))}
          >
            Load older branch downloads
          </button>
        )}
      </details>
      {pushPlanning}
    </section>
  );
}
