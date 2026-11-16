import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { value, type Bridge } from "../services/bridge";
import type { Request } from "../services/request.generated";
import type {
  Inspection,
  ObservationPage,
  FetchCapturePage,
  PushPreview,
  Snapshot,
  Settings,
} from "../services/response.generated";
import { bytes } from "../stores/model";
import { useOperationReview } from "./OperationReview";
import { RemoteConnections } from "./RemoteConnections";
import { AuthenticationSettings } from "./AuthenticationSettings";
import { ObservationRecords } from "./ObservationHistory";
import { PushPreviewResult } from "./PushPreviewResult";
import { ChildReachabilityForm } from "./ChildReachabilityForm";
import { FetchCaptureRecords } from "./FetchCaptureHistory";
const text = (s: string) => bytes(Array.from(new TextEncoder().encode(s)));
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
type Task = "check" | "fetch" | "pull" | "push";
type ReviewRequest = Extract<
  Request,
  {
    kind:
      | "review_remote_observation"
      | "review_fetch_capture"
      | "review_fetch_import"
      | "review_upstream_setup"
      | "review_pull"
      | "review_push_publication";
  }
>;

function RemoteInspectorContent({
  bridge,
  workspace,
  worktree,
  busy,
  act,
  enabled = false,
  revision = 0,
  pushPlanning,
  snapshot,
  onOperationResults,
}: {
  bridge: Bridge;
  workspace: string;
  worktree: string;
  busy: boolean;
  act: (action: () => Promise<void>) => Promise<void>;
  enabled?: boolean;
  revision?: number;
  pushPlanning?: ReactNode;
  snapshot?: Snapshot | null;
  onOperationResults?: () => void;
}) {
  const { review, reviewDialog } = useOperationReview(
    bridge,
    `${workspace}:${worktree}`,
  );
  const [report, setReport] = useState<Inspection | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [observations, setObservations] = useState<ObservationPage | null>(
    null,
  );
  const [captures, setCaptures] = useState<FetchCapturePage | null>(null);
  const [inspectionError, setInspectionError] = useState("");
  const [authenticationError, setAuthenticationError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [taskError, setTaskError] = useState("");
  const [loading, setLoading] = useState(true);
  const [task, setTask] = useState<Task>("check");
  const [remote, setRemote] = useState("");
  const [reference, setReference] = useState("");
  const [authenticationRemote, setAuthenticationRemote] = useState<
    string | null
  >(null);
  const [preview, setPreview] = useState<{
    context: string;
    value: PushPreview;
  } | null>(null);
  const sequence = useRef(0);
  const previewSequence = useRef(0);
  const authenticationHeading = useRef<HTMLHeadingElement>(null);
  const authenticationTrigger = useRef<HTMLButtonElement | null>(null);
  const previewContext = `${remote}:${reference}:${revision}`;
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
  const loadLocal = useCallback(async () => {
    const request = ++sequence.current;
    setLoading(true);
    const [inspection, authentication, checks, downloads] =
      await Promise.allSettled([
        bridge
          .request({ kind: "remotes", workspace, worktree })
          .then((response) => value(response, "remotes")),
        bridge
          .request({ kind: "authentication_settings" })
          .then((response) => value(response, "authentication_settings")),
        readPage(),
        readCaptures(),
      ]);
    if (request !== sequence.current) return;
    if (inspection.status === "fulfilled") {
      setReport(inspection.value);
      setInspectionError("");
    } else
      setInspectionError(
        `Could not inspect local configuration: ${message(inspection.reason)}`,
      );
    if (authentication.status === "fulfilled") {
      setSettings({
        ...authentication.value,
        assignments: authentication.value.assignments.filter(
          (a) => a.workspace === workspace && a.worktree === worktree,
        ),
      });
      setAuthenticationError("");
    } else
      setAuthenticationError(
        "Authentication settings unavailable. Configure authentication to retry.",
      );
    if (checks.status === "fulfilled") setObservations(checks.value);
    if (downloads.status === "fulfilled") setCaptures(downloads.value);
    setHistoryError(
      checks.status === "rejected" || downloads.status === "rejected"
        ? "Some saved checks or downloads could not be loaded. Refresh local information to retry."
        : "",
    );
    setLoading(false);
  }, [bridge, workspace, worktree, readPage, readCaptures]);
  useEffect(() => {
    const reads = sequence;
    const previews = previewSequence;
    void act(loadLocal);
    return () => {
      ++reads.current;
      ++previews.current;
    };
  }, [act, loadLocal, revision]);
  useEffect(() => {
    if (authenticationRemote != null) authenticationHeading.current?.focus();
  }, [authenticationRemote]);
  const locked = busy || loading;
  const remoteTasksUnavailable = !report?.remotes.length;
  const selectedRemote = report?.remotes.find((item) => item.name === remote);
  const branchValid =
    reference.startsWith("refs/heads/") &&
    reference.length > "refs/heads/".length;
  const knownBranches = Array.from(
    new Set(
      [
        report?.upstream_remote === remote ? report.upstream_ref : null,
        report?.branch,
        ...(observations?.items
          .filter((o) => o.plan.remote === remote)
          .map((o) => o.plan.reference) ?? []),
      ].filter((ref): ref is string => Boolean(ref)),
    ),
  );
  const currentCheck = observations?.items.find(
    (o) =>
      o.plan.remote === remote &&
      o.plan.reference === reference &&
      o.phase === "complete" &&
      o.oid,
  );
  const currentCapture = captures?.items.find(
    (c) =>
      c.plan.remote === remote &&
      c.plan.reference === reference &&
      c.phase === "complete" &&
      c.artifact,
  );
  const currentPreview =
    preview?.context === previewContext ? preview.value : null;
  const runReview = (request: ReviewRequest) => {
    if (!enabled || locked) return;
    void act(async () => {
      setTaskError("");
      setFeedback("");
      try {
        const execution = await review(request);
        await loadLocal();
        if (!execution) {
          setFeedback("Review cancelled. No operation was started.");
        } else {
          const outcome = execution.outcome;
          const phase =
            outcome && typeof outcome === "object" && "phase" in outcome
              ? String(outcome.phase).replaceAll("_", " ")
              : "recorded";
          const issue =
            outcome &&
            typeof outcome === "object" &&
            "issue" in outcome &&
            outcome.issue &&
            typeof outcome.issue === "object" &&
            "message" in outcome.issue
              ? String(outcome.issue.message)
              : "";
          setFeedback(
            `Operation result: ${phase}. Saved results refreshed below.`,
          );
          if (issue) setTaskError(issue);
        }
      } catch (error) {
        setTaskError(message(error));
      }
    });
  };
  const inspectPush = (observation: string) => {
    if (locked) return;
    const request = ++previewSequence.current;
    const source = observations?.items.find(
      (item) => item.plan.id === observation,
    );
    const context = source
      ? `${source.plan.remote}:${source.plan.reference}:${revision}`
      : previewContext;
    if (source) {
      setRemote(source.plan.remote);
      setReference(source.plan.reference);
      setTask("push");
    }
    void act(async () => {
      setTaskError("");
      try {
        const next = value(
          await bridge.request({
            kind: "push_preview",
            workspace,
            worktree,
            observation,
          }),
          "push_preview",
        );
        if (request === previewSequence.current)
          setPreview({ context, value: next });
      } catch (error) {
        if (request === previewSequence.current) setTaskError(message(error));
      }
    });
  };
  async function older(kind: "checks" | "downloads", offset: number) {
    const request = sequence.current;
    try {
      if (kind === "checks") {
        const page = await readPage(offset);
        if (request === sequence.current)
          setObservations((previous) =>
            previous
              ? { items: [...previous.items, ...page.items], next: page.next }
              : page,
          );
      } else {
        const page = await readCaptures(offset);
        if (request === sequence.current)
          setCaptures((previous) =>
            previous
              ? { items: [...previous.items, ...page.items], next: page.next }
              : page,
          );
      }
      if (request === sequence.current) setHistoryError("");
    } catch (error) {
      if (request === sequence.current)
        setHistoryError(
          `Could not load older records: ${message(error)}. Try again.`,
        );
    }
  }
  return (
    <section
      className="remote-inspector"
      aria-label="Repository remotes"
      aria-busy={loading}
    >
      <header className="activity-header">
        <div>
          <h2>Remotes</h2>
          <p className="muted">
            Manage connections and review remote operations for this repository.
          </p>
        </div>
        <button disabled={locked} onClick={() => void act(loadLocal)}>
          Refresh remotes
        </button>
      </header>
      {loading && <p role="status">Refreshing local information…</p>}
      {inspectionError && (
        <p role="alert">{inspectionError} Use Refresh remotes to retry.</p>
      )}
      {report && (
        <RemoteConnections
          report={report}
          snapshot={snapshot}
          observations={observations}
          settings={settings}
          authenticationError={authenticationError}
          onConfigure={(name, trigger) => {
            authenticationTrigger.current = trigger;
            setAuthenticationRemote(name);
          }}
        />
      )}
      {authenticationRemote != null && (
        <section
          className="remote-authentication"
          aria-label="Configure remote authentication"
        >
          <header className="activity-header">
            <h3 ref={authenticationHeading} tabIndex={-1}>
              Authentication · {text(authenticationRemote)}
            </h3>
            <button
              disabled={busy}
              onClick={() => {
                setAuthenticationRemote(null);
                authenticationTrigger.current?.focus();
                void act(loadLocal);
              }}
            >
              Done configuring authentication
            </button>
          </header>
          <AuthenticationSettings
            key={authenticationRemote}
            initialRemote={authenticationRemote}
            bridge={bridge}
            workspace={workspace}
            worktree={worktree}
            remotes={report?.remotes.map((item) => item.name) ?? []}
            busy={busy}
            enabled={enabled}
            revision={revision}
            act={act}
          />
        </section>
      )}
      {reviewDialog}
      <section
        className="remote-tasks"
        aria-label="Remote tasks"
        aria-disabled={remoteTasksUnavailable}
        aria-description={
          remoteTasksUnavailable
            ? "Configure a remote in Git, then refresh remotes to enable these controls."
            : undefined
        }
      >
        <fieldset
          className="remote-task-controls"
          disabled={remoteTasksUnavailable}
          inert={remoteTasksUnavailable}
        >
          <h3>Exchange work</h3>
          <div
            className="remote-task-buttons"
            role="group"
            aria-label="Choose remote task"
          >
            {(
              [
                ["check", "Check remote"],
                ["fetch", "Fetch…"],
                ["pull", "Pull…"],
                ["push", "Push…"],
              ] as const
            ).map(([name, label]) => (
              <button
                key={name}
                aria-pressed={task === name}
                onClick={() => setTask(name)}
              >
                {label}
              </button>
            ))}
          </div>
          {!enabled && (
            <p>
              Network and repository changes are disabled in this read-only
              build. Local inspection remains available.
            </p>
          )}
          {task !== "pull" && (
            <div className="activity-filters">
              <label>
                Remote
                <select
                  value={remote}
                  disabled={locked}
                  onChange={(event) => {
                    setRemote(event.target.value);
                    setReference("");
                  }}
                >
                  <option value="">Choose a remote</option>
                  {report?.remotes.map((item) => (
                    <option key={item.name} value={item.name}>
                      {text(item.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Branch
                <select
                  value={
                    knownBranches.includes(reference)
                      ? reference
                      : reference
                        ? "manual"
                        : ""
                  }
                  disabled={locked || !selectedRemote}
                  onChange={(event) =>
                    setReference(
                      event.target.value === "manual"
                        ? "refs/heads/"
                        : event.target.value,
                    )
                  }
                >
                  <option value="">Choose a branch</option>
                  {knownBranches.map((ref) => (
                    <option key={ref} value={ref}>
                      {text(ref.replace(/^refs\/heads\//, ""))}
                      {ref === report?.upstream_ref &&
                      remote === report.upstream_remote
                        ? " (configured upstream)"
                        : ""}
                    </option>
                  ))}
                  <option value="manual">Enter branch reference…</option>
                </select>
              </label>
              <details
                open={
                  reference === "refs/heads/" ||
                  Boolean(reference && !knownBranches.includes(reference))
                }
              >
                <summary>Advanced branch reference</summary>
                <label>
                  Full remote branch reference
                  <input
                    maxLength={1024}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                  />
                </label>
              </details>
            </div>
          )}
          {task !== "pull" && (
            <>
              {!selectedRemote || !branchValid ? (
                <p>
                  Choose a configured remote and branch to prepare a check.
                  Known branches come from local configuration and saved checks.
                </p>
              ) : (
                <p>
                  Selected branch:{" "}
                  <strong>
                    {text(remote)} /{" "}
                    {text(reference.replace(/^refs\/heads\//, ""))}
                  </strong>
                  . Every network operation requires a connection review.
                </p>
              )}
              {reference && !branchValid && (
                <p role="status">
                  Enter a full branch reference beginning with refs/heads/ and a
                  branch name.
                </p>
              )}
              {currentCheck && (
                <p>
                  Last completed check for this selection:{" "}
                  {currentCheck.observed_at_ms == null
                    ? "time unknown"
                    : new Date(
                        currentCheck.observed_at_ms,
                      ).toLocaleString()}{" "}
                  · <code>{currentCheck.oid?.hex.slice(0, 12)}</code>. This is a
                  past server observation.
                </p>
              )}
              <button
                disabled={!enabled || locked || !selectedRemote || !branchValid}
                onClick={() =>
                  runReview({
                    kind: "review_remote_observation",
                    workspace,
                    worktree,
                    remote,
                    reference,
                  })
                }
              >
                Review remote check
              </button>
            </>
          )}
          {task === "check" && (
            <p>
              Checks the selected branch on the server. Local branches and
              working files stay unchanged.
            </p>
          )}
          {task === "fetch" && (
            <div className="remote-fetch-steps">
              <h4>Fetch in three reviewed steps</h4>
              <ol>
                <li>Check the branch above.</li>
                <li>
                  Download the observed commit. This does not update tracking
                  refs.
                </li>
                <li>
                  Import the captured branch to update local tracking
                  information.
                </li>
              </ol>
              <button
                disabled={
                  !enabled || locked || !selectedRemote || !currentCheck
                }
                onClick={() =>
                  currentCheck &&
                  runReview({
                    kind: "review_fetch_capture",
                    workspace,
                    worktree,
                    observation: currentCheck.plan.id,
                  })
                }
              >
                Review download
              </button>
              {!currentCheck && (
                <p>
                  A completed check with an existing commit is required before
                  downloading.
                </p>
              )}
              {currentCapture && (
                <p>
                  Available capture:{" "}
                  <code>
                    {currentCapture.plan.expected_oid.hex.slice(0, 12)}
                  </code>{" "}
                  ·{" "}
                  {currentCapture.captured_at_ms == null
                    ? "time unknown"
                    : new Date(currentCapture.captured_at_ms).toLocaleString()}
                  . The import review revalidates this saved capture.
                </p>
              )}
              <button
                disabled={
                  !enabled || locked || !selectedRemote || !currentCapture
                }
                onClick={() =>
                  currentCapture &&
                  runReview({
                    kind: "review_fetch_import",
                    workspace,
                    worktree,
                    capture: currentCapture.plan.id,
                  })
                }
              >
                Review import
              </button>
              {!currentCapture && (
                <p>A completed download is required before importing.</p>
              )}
            </div>
          )}
          {task === "pull" && (
            <div>
              <p>
                Pull updates a clean local branch to its fetched upstream using
                a reviewed fast-forward. Check, download, and import the
                upstream branch first.
              </p>
              <button
                disabled={
                  !enabled ||
                  locked ||
                  !report?.upstream_remote ||
                  !report.upstream_ref ||
                  Boolean(
                    snapshot?.changes.length || snapshot?.operations.length,
                  )
                }
                onClick={() =>
                  runReview({ kind: "review_pull", workspace, worktree })
                }
              >
                Pull fetched changes
              </button>
              {(!report?.upstream_remote || !report.upstream_ref) && (
                <p>
                  Configure an upstream from a completed branch check in history
                  before pulling.
                </p>
              )}
              {Boolean(
                snapshot?.changes.length || snapshot?.operations.length,
              ) && (
                <p>
                  Commit or resolve local changes and finish ongoing Git
                  operations before pulling.
                </p>
              )}
            </div>
          )}
          {task === "push" && (
            <div>
              <p>
                Compare local commits with a saved branch check before reviewing
                publication.
              </p>
              <button
                disabled={locked || !selectedRemote || !currentCheck}
                onClick={() =>
                  currentCheck && inspectPush(currentCheck.plan.id)
                }
              >
                Compare outgoing commits
              </button>
              {!currentCheck && (
                <p>
                  A completed branch check with an existing commit is required
                  for a comparison.
                </p>
              )}
            </div>
          )}
          {currentPreview && (
            <div className="remote-current-preview">
              <PushPreviewResult preview={currentPreview} />
              {currentPreview.outgoing_gitlinks.length === 0 ? (
                <>
                  <button
                    disabled={
                      !enabled ||
                      locked ||
                      !selectedRemote ||
                      currentPreview.relation !== "fast_forward" ||
                      currentPreview.outgoing_count === 0
                    }
                    onClick={() =>
                      runReview({
                        kind: "review_push_publication",
                        workspace,
                        selection: {
                          worktree,
                          observation: currentPreview.observation_id,
                          source_oid: currentPreview.source_oid,
                          children: [],
                        },
                        hooks: "execute",
                      })
                    }
                  >
                    Review push
                  </button>
                  {(currentPreview.relation !== "fast_forward" ||
                    currentPreview.outgoing_count === 0) && (
                    <p>
                      Push requires outgoing commits and a fast-forward
                      comparison. Refresh the branch check if the server may
                      have changed.
                    </p>
                  )}
                </>
              ) : (
                <p>
                  Outgoing commits contain submodule references. Use advanced
                  push planning below to verify child reachability before
                  publication.
                </p>
              )}
              {currentPreview.outgoing_gitlinks.some((r) =>
                r.mappings.some((m) => !m.issue && m.gitmodules_blob),
              ) && (
                <ChildReachabilityForm
                  key={currentPreview.generated_at_ms}
                  bridge={bridge}
                  workspace={workspace}
                  worktree={worktree}
                  preview={currentPreview}
                  busy={locked}
                  act={act}
                />
              )}
            </div>
          )}
          {task === "push" && pushPlanning}
          {feedback && <p role="status">{feedback}</p>}
          {taskError && <p role="alert">{taskError}</p>}
          {onOperationResults && (
            <button onClick={onOperationResults}>View Operation results</button>
          )}
        </fieldset>
      </section>
      {historyError && <p role="alert">{historyError}</p>}
      <details className="remote-options">
        <summary>Previous branch checks and downloads</summary>
        <button disabled={locked} onClick={() => void act(loadLocal)}>
          Refresh saved results
        </button>
        <h3>Branch checks</h3>
        {observations?.items.length === 0 && (
          <p>No recorded observations for this repository.</p>
        )}
        <ObservationRecords
          items={observations?.items ?? []}
          upstreamDisabled={!enabled || locked}
          onUpstream={(observation) =>
            runReview({
              kind: "review_upstream_setup",
              workspace,
              worktree,
              observation,
            })
          }
          previewDisabled={locked}
          onPreview={inspectPush}
          fetchDisabled={!enabled || locked}
          onFetch={(observation) =>
            runReview({
              kind: "review_fetch_capture",
              workspace,
              worktree,
              observation,
            })
          }
        />
        {observations?.next != null && (
          <button
            disabled={locked}
            onClick={() => void act(() => older("checks", observations.next!))}
          >
            Load older observations
          </button>
        )}
        <h3>Branch downloads</h3>
        {captures?.items.length === 0 && (
          <p>No recorded branch downloads for this repository.</p>
        )}
        <FetchCaptureRecords
          items={captures?.items ?? []}
          importDisabled={!enabled || locked}
          onImport={(capture) =>
            runReview({
              kind: "review_fetch_import",
              workspace,
              worktree,
              capture,
            })
          }
        />
        {captures?.next != null && (
          <button
            disabled={locked}
            onClick={() => void act(() => older("downloads", captures.next!))}
          >
            Load older branch downloads
          </button>
        )}
        <p>
          Downloading alone does not update the repository. Captured branch
          imports and interrupted publication recovery are listed in Operation
          results.
        </p>
      </details>
    </section>
  );
}
export function RemoteInspector(
  props: ComponentProps<typeof RemoteInspectorContent>,
) {
  return (
    <RemoteInspectorContent
      key={`${props.workspace}:${props.worktree}`}
      {...props}
    />
  );
}
