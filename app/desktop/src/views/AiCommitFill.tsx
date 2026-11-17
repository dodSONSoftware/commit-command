import { pathText } from "../stores/model";
import { WorkingStatus } from "./WorkingStatus";
import { useEffect, useRef, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import type { AiCaptureSpec } from "../services/request.generated";
import type { AiStreamProgress } from "../services/response.generated";

export function AiCommitFill({
  bridge,
  workspace,
  worktree,
  selected,
  repositories,
  includeGlobal = true,
  busy,
  onUse,
  beginUpdate,
  beginBatch,
  onGeneratingChange,
  buttonLabel = "Generate message",
  compactGenerationDetails = false,
}: {
  buttonLabel?: string;
  compactGenerationDetails?: boolean;
  bridge: Bridge;
  workspace: string;
  worktree: string;
  selected: AiCaptureSpec["selected"];
  includeGlobal?: boolean;
  repositories?: { worktree: string; selected: AiCaptureSpec["selected"] }[];
  busy: boolean;
  onUse: (message: string) => void;
  onGeneratingChange?: (active: boolean) => void;
  beginBatch?: () => (global: string, locals: Map<string, string>) => boolean;
  beginUpdate?: () => (message: string) => boolean;
}) {
  const [unavailable, setUnavailable] = useState<string | null>(
    "Checking AI configuration…",
  );
  const [generating, setGenerating] = useState(false);
  useEffect(() => {
    if (!generating || !onGeneratingChange) return;
    onGeneratingChange(true);
    return () => onGeneratingChange(false);
  }, [generating, onGeneratingChange]);
  const [cancelling, setCancelling] = useState(false);
  const cancelRequested = useRef(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [metrics, setMetrics] = useState<AiStreamProgress | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const started = useRef(0);
  useEffect(() => {
    if (!generating) return;
    const timer = window.setInterval(
      () => setElapsed(Date.now() - started.current),
      250,
    );
    return () => window.clearInterval(timer);
  }, [generating]);
  const sequence = useRef(0);
  const job = useRef<string | null>(null);
  useEffect(() => {
    const generation = sequence;
    const pendingJob = job;
    let live = true;
    const refresh = async () => {
      try {
        value(
          await bridge.request({
            kind: "effective_ai_settings",
            workspace,
            worktree,
          }),
          "effective_ai_settings",
        );
        if (live) setUnavailable(null);
      } catch {
        if (live)
          setUnavailable(
            "Connect your server and choose a model in Settings → AI.",
          );
      }
    };
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      generation.current++;
      window.removeEventListener("focus", refresh);
      if (pendingJob.current)
        void bridge
          .request({ kind: "cancel_ai_job", id: pendingJob.current })
          .catch(() => {});
    };
  }, [bridge, workspace, worktree]);

  async function generate() {
    const current = ++sequence.current;
    const update =
      beginUpdate?.() ??
      ((message: string) => {
        onUse(message);
        return true;
      });
    const apply = (message: string) => {
      if (!update(message)) {
        cancelRequested.current = true;
        if (job.current)
          void bridge
            .request({ kind: "cancel_ai_job", id: job.current })
            .catch(() => {});
        return false;
      }
      return true;
    };
    cancelRequested.current = false;
    setCancelling(false);
    started.current = Date.now();
    setElapsed(0);
    setMetrics(null);
    setGenerating(true);
    setProgress("Checking AI settings…");
    setError("");
    const finishBatch = beginBatch?.();
    let phase = "";
    const report = (text: string) => setProgress(phase + text);
    async function generateOne(
      worktree: string,
      selected: AiCaptureSpec["selected"],
      bulk: boolean,
    ) {
      const settings = value(
        await bridge.request({
          kind: "effective_ai_settings",
          workspace,
          worktree,
        }),
        "effective_ai_settings",
      );
      if (current !== sequence.current || cancelRequested.current) return;
      if (settings.connection.provider === "ollama") {
        report("Loading model…");
        const loading = value(
          await bridge.request({
            kind: "review_ai_model_load",
            workspace,
            worktree,
          }),
          "executed",
        );
        if (!loading.ai_job_id || !loading.ai_request_fingerprint)
          throw new Error("Model loading did not start. Try again.");
        const id = loading.ai_job_id;
        job.current = id;
        if (current !== sequence.current || cancelRequested.current) {
          await bridge.request({ kind: "cancel_ai_job", id });
          return;
        }
        const loadDeadline = Date.now() + 130000;
        for (;;) {
          const jobs = value(
            await bridge.request({ kind: "ai_jobs" }),
            "ai_jobs",
          );
          if (current !== sequence.current) return;
          const result = jobs.find(
            (item) =>
              item.id === id &&
              item.review.fingerprint === loading.ai_request_fingerprint,
          );
          if (
            result &&
            ["complete", "failed", "cancelled"].includes(result.phase)
          ) {
            if (cancelRequested.current || result.phase === "cancelled") return;
            if (result.phase === "failed")
              throw new Error(
                result.error ??
                  "The AI server could not load the selected model.",
              );
            if (
              result.result?.kind !== "model_loaded" ||
              result.result.value.model !== settings.profile.model
            )
              throw new Error(
                "The AI server did not confirm that the selected model loaded.",
              );
            break;
          }
          if (Date.now() >= loadDeadline) {
            await bridge.request({ kind: "cancel_ai_job", id });
            throw new Error(
              "Model loading timed out. The AI server did not confirm that the model loaded.",
            );
          }
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
        job.current = null;
        if (cancelRequested.current) return;
      }
      const spec: AiCaptureSpec = {
        selected,
        nearby_source: [],
        documentation: [],
        branch_commits: 0,
        file_commits: 0,
        policy: {
          max_bytes: settings.profile.context_bytes,
          excluded_patterns: [],
        },
      };
      report("Reading selected changes…");
      const execution =
        bulk && repositories
          ? value(
              await bridge.request({
                kind: "review_bulk_ai_messages",
                workspace,
                repositories,
              }),
              "executed",
            )
          : await (async () => {
              const captured = value(
                await bridge.request({
                  kind: "preview_ai_context",
                  workspace,
                  worktree,
                  spec,
                }),
                "ai_context",
              );
              if (current !== sequence.current || cancelRequested.current)
                return;
              report("Starting message generation…");
              return value(
                await bridge.request({
                  kind: "review_ai_messages",
                  workspace,
                  worktree,
                  spec,
                  snapshot_fingerprint: captured.snapshot_fingerprint,
                  context_fingerprint: captured.bundle.fingerprint,
                  one_off_profile: null,
                  instructions: finishBatch
                    ? "Write a short local subject and a nonempty body describing only this repository’s included changes. Explain what changed. Use only supported facts."
                    : "Generate one concise commit message describing the selected changes.",
                }),
                "executed",
              );
            })();
      if (!execution) return;
      if (!execution.ai_job_id || !execution.ai_request_fingerprint)
        throw new Error("The AI request did not start. Try again.");
      const id = execution.ai_job_id;
      job.current = id;
      if (current !== sequence.current || cancelRequested.current) {
        await bridge.request({ kind: "cancel_ai_job", id });
        return;
      }
      report("Waiting for the model…");
      const deadline = Date.now() + settings.connection.timeout_ms + 30000;
      let streamed = "";
      while (current === sequence.current) {
        const jobs = value(
          await bridge.request({ kind: "ai_jobs" }),
          "ai_jobs",
        );
        if (current !== sequence.current) return;
        const result = jobs.find(
          (item) =>
            item.id === id &&
            item.review.fingerprint === execution.ai_request_fingerprint,
        );
        if (!cancelRequested.current && result?.progress) {
          setMetrics(result.progress);
          if (result.progress.message && result.progress.message !== streamed) {
            streamed = result.progress.message;
            report("Writing commit message…");
            if (!finishBatch && !apply(streamed)) return;
          }
        }
        if (
          cancelRequested.current &&
          result &&
          ["failed", "cancelled", "complete"].includes(result.phase)
        )
          return;
        if (result?.phase === "failed")
          throw new Error(
            (result.error ?? "Message generation failed. Try again.") +
              (streamed && !finishBatch
                ? " The partial message remains in the editor."
                : ""),
          );
        if (result?.phase === "cancelled") return;
        if (result?.phase === "complete") {
          if (result.result?.kind !== "candidates")
            throw new Error("The AI returned no commit message. Try again.");
          const candidate = result.result.value.candidates.find(
            (item) => item.valid,
          );
          if (!candidate)
            throw new Error(
              "The AI returned an invalid commit message. Try again.",
            );
          const { subject, body: generatedBody } = candidate.candidate.message;
          let body = generatedBody;
          if (finishBatch && !body?.trim()) {
            if (bulk && repositories) {
              const files = repositories.reduce(
                (total, repo) => total + repo.selected.length,
                0,
              );
              body = `Bulk commit covering ${files} selected file${files === 1 ? "" : "s"} across ${repositories.length} repositor${repositories.length === 1 ? "y" : "ies"}.`;
            } else {
              body =
                "Included files:\n" +
                selected.map(({ path }) => `- ${pathText(path)}`).join("\n");
            }
          }
          if (!result.progress)
            setMetrics({
              message: `${subject}${body ? `\n\n${body}` : ""}`,
              total_duration_ms: result.result.value.elapsed_ms,
              tokens_per_second: null,
              input_tokens: result.result.value.input_tokens ?? null,
              output_tokens: result.result.value.output_tokens ?? null,
            });
          return `${subject}${body ? `\n\n${body}` : ""}\n`;
        }
        if (Date.now() >= deadline) {
          await bridge.request({ kind: "cancel_ai_job", id });
          throw new Error("Message generation timed out. Try again.");
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    try {
      phase = finishBatch && includeGlobal ? "Shared message · " : "";
      const global =
        finishBatch && repositories && !includeGlobal
          ? ""
          : await generateOne(worktree, selected, !!repositories);
      if (
        global == null ||
        current !== sequence.current ||
        cancelRequested.current
      )
        return;
      if (!finishBatch || !repositories) {
        apply(global);
        return;
      }
      const locals = new Map<string, string>();
      for (const [index, repo] of repositories.entries()) {
        job.current = null;
        phase = `Repository ${index + 1} of ${repositories.length} · `;
        report("Reading changes…");
        const local = await generateOne(repo.worktree, repo.selected, false);
        if (!local || current !== sequence.current || cancelRequested.current)
          return;
        locals.set(repo.worktree, local);
      }
      if (!finishBatch(global, locals))
        throw new Error(
          "Drafts changed during generation. Run AI Assist again to use the current drafts.",
        );
    } catch (e) {
      if (current === sequence.current && !cancelRequested.current)
        setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (current === sequence.current) {
        job.current = null;
        setElapsed(Date.now() - started.current);
        setGenerating(false);
        setCancelling(false);
      }
    }
  }
  async function cancel() {
    cancelRequested.current = true;
    setCancelling(true);
    setProgress("Cancelling…");
    try {
      if (job.current)
        await bridge.request({ kind: "cancel_ai_job", id: job.current });
      else await bridge.cancel();
    } catch (error) {
      setError(
        `Could not cancel: ${error instanceof Error ? error.message : String(error)}`,
      );
      setCancelling(false);
    }
  }
  const reason =
    unavailable ??
    (busy
      ? "Wait for the current operation to finish."
      : repositories?.some((repo) => !repo.selected.length)
        ? "Include changed files in every selected repository to generate a shared message."
        : !selected.length
          ? "Select changed files to generate a commit message."
          : null);
  const GenerationDetails = compactGenerationDetails ? "details" : "div";
  return (
    <div className="ai-commit-fill">
      <button
        type="button"
        disabled={!!reason || generating}
        aria-busy={generating}
        title={
          reason ??
          "Generate a commit message using included file context and your configured AI server."
        }
        onClick={() => void generate()}
      >
        {generating ? "Generating message…" : buttonLabel}
      </button>
      {(metrics || elapsed != null) && (
        <GenerationDetails className="ai-generation-details">
          {compactGenerationDetails ? (
            <summary>Generation details</summary>
          ) : (
            <h3>Generation details</h3>
          )}
          <dl
            className="ai-generation-info"
            aria-label="AI generation information"
          >
            <div>
              <dt>Total duration</dt>
              <dd>
                {metrics?.total_duration_ms != null
                  ? `${(metrics.total_duration_ms / 1000).toFixed(1)} s`
                  : elapsed != null
                    ? `${(elapsed / 1000).toFixed(1)} s`
                    : "—"}
              </dd>
            </div>
            <div>
              <dt>Generation speed</dt>
              <dd>
                {metrics?.tokens_per_second != null
                  ? `${metrics.tokens_per_second.toFixed(1)} tokens/s`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>Input tokens</dt>
              <dd>{metrics?.input_tokens?.toLocaleString() ?? "—"}</dd>
            </div>
            <div>
              <dt>Output tokens</dt>
              <dd>{metrics?.output_tokens?.toLocaleString() ?? "—"}</dd>
            </div>
          </dl>
        </GenerationDetails>
      )}
      {generating && (
        <div className="operation-progress">
          <WorkingStatus label={progress} />
          <button
            type="button"
            disabled={cancelling}
            onClick={() => void cancel()}
          >
            {cancelling ? "Cancelling…" : "Cancel"}
          </button>
        </div>
      )}
      {!generating && reason && <small>{reason}</small>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
