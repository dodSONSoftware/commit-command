import { WorkspacePageHeader } from "./WorkspacePageHeader";
import { createPortal } from "react-dom";
import { RefreshingOverlay } from "./RefreshingOverlay";
import { AiCommitFill } from "./AiCommitFill";
import { useOperationReview } from "./OperationReview";
import { CommitMessageEditor } from "./CommitMessageEditor";
import { FileStatus } from "./FileStatus";
import { FinderLink } from "./FinderLink";
import { BulkResults } from "./BulkResults";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { value, type Bridge, type BulkProgress } from "../services/bridge";
import type {
  BatchPage,
  BatchConfiguration,
  BatchReview,
  StoredWorktree,
  BulkComposerState,
  NativePath,
} from "../services/response.generated";
import { pathText, repoName } from "../stores/model";
import { pathKey } from "../stores/changeSelection";
import {
  bulkDefaults,
  effectiveBulkMessage,
  localBulkMessage,
  bulkFiles,
  bulkReadiness,
  included,
  validBulkExclusion,
} from "./bulkModel";

export function BulkCommit({
  reviewDock,
  bridge,
  workspace,
  workspaceName,
  headerDock,
  entries,
  selected,
  drafts,
  composer,
  setComposer,
  setDraft,
  setSelected,
  enabled,
  busy,
  act,
  revision,
  onRefresh,
  onOpenChanges,
  onRecovery,
}: {
  reviewDock?: HTMLElement | null;
  revision?: number;
  bridge: Bridge;
  workspace: string;
  workspaceName?: string;
  headerDock?: HTMLElement | null;
  entries: StoredWorktree[];
  selected: string[];
  drafts: Record<string, string>;
  composer: BulkComposerState;
  setComposer: Dispatch<SetStateAction<BulkComposerState>>;
  setDraft: (id: string, text: string) => void;
  setSelected: (ids: string[]) => void;
  enabled: boolean;
  busy: boolean;
  act: (action: () => Promise<void>) => Promise<void>;
  onRefresh?: () => Promise<void>;
  onOpenChanges?: (id: string) => void;
  onRecovery?: () => void;
}) {
  const { review, reviewDialog, reviewing } = useOperationReview(
    bridge,
    workspace,
  );
  const searchInput = useRef<HTMLInputElement>(null);
  const [generatingBatch, setGeneratingBatch] = useState(false);
  const [repositoriesOpen, setRepositoriesOpen] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");

  const formId = useId();
  const chooserTitle = useId();
  const [search, setSearch] = useState("");
  const latestMessages = useRef({ drafts, composer });
  useEffect(() => {
    latestMessages.current = { drafts, composer };
  }, [drafts, composer]);
  const [additionalPaths, setAdditionalPaths] = useState<
    Record<string, string>
  >({});
  const [pathErrors, setPathErrors] = useState<Record<string, string>>({});
  const [results, setResults] = useState<BatchPage | null>(null);
  const [resultsError, setResultsError] = useState("");
  const [loadingResults, setLoadingResults] = useState(true);
  const readGeneration = useRef(0);
  const live = useRef(true);
  const resultsOwner = useRef(Symbol("bulk results"));
  const [executing, setExecuting] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [executionError, setExecutionError] = useState("");
  const executionOwner = useRef(Symbol("bulk execution"));
  const activeBatch = useRef<string | null>(null);
  const [plan, setPlan] = useState<BatchReview | null>(null);
  const [progress, setProgress] = useState<BulkProgress | null>(null);
  const repositoryTitle = (id: string, name: string) =>
    onOpenChanges ? (
      <button
        type="button"
        className="bulk-repository-title"
        title={`Open ${name} repository`}
        disabled={locked}
        onClick={() => onOpenChanges(id)}
      >
        {name}
      </button>
    ) : (
      name
    );
  const chooserNotice = useId();
  const configuration = (id: string) =>
    composer.configurations[id] ?? bulkDefaults;
  const sharingEnabled = composer.sharing_enabled === true;
  const localMessage = (id: string) => localBulkMessage(id, drafts[id] ?? "", composer);
  const effective = (id: string) => effectiveBulkMessage(id, drafts[id] ?? "", composer);
  const chooserEntries = [
    ...entries.map((entry) => ({ id: entry.id, entry })),
    ...selected
      .filter((id) => !entries.some((entry) => entry.id === id))
      .map((id) => ({ id, entry: undefined })),
  ]
    .filter(({ id, entry }) =>
      `${entry ? repoName(entry) : "Unavailable repository"} ${entry ? pathText(entry.metadata.root) : id}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      (a.entry ? repoName(a.entry) : a.id).localeCompare(
        b.entry ? repoName(b.entry) : b.id,
      ),
    );
  const chosen = selected.map((id) => {
    const entry = entries.find((e) => e.id === id);
    const config = configuration(id);
    return {
      id,
      entry,
      config,
      readiness: bulkReadiness(entry, config, effective(id), entries),
    };
  });
  const changedRepositories = entries.filter(
    (entry) =>
      entry.availability === "available" &&
      entry.status &&
      entry.status.changes.length > 0,
  ).length;
  const uncheckedRepositories = entries.filter(
    (entry) =>
      entry.availability !== "available" || !entry.status || !!entry.issue,
  ).length;
  const aiPaths = (entry: StoredWorktree, config: BatchConfiguration) =>
    bulkFiles(entry, config, entries)
      .filter((file) => included(file.paths, config))
      .map(({ path, source }) => ({ path, source }));
  const bulkAi = chosen.map(({ id, entry, config }) => ({
    worktree: id,
    selected: entry ? aiPaths(entry, config) : [],
  }));
  function beginBatch() {
    const before = latestMessages.current;
    return (global: string, locals: Map<string, string>) => {
      const now = latestMessages.current;
      if (
        !live.current ||
        before.composer.message !== now.composer.message ||
        before.composer.sharing_enabled !== now.composer.sharing_enabled ||
        selected.some(
          (id) =>
            before.drafts[id] !== now.drafts[id] ||
            before.composer.configurations[id]?.message_source !==
              now.composer.configurations[id]?.message_source,
        )
      )
        return false;
      for (const [id, message] of locals) setDraft(id, message);
      setComposer((current) => {
        const configurations = { ...current.configurations };
        for (const id of locals.keys())
          configurations[id] = {
            ...(configurations[id] ?? bulkDefaults),
            message_source: "repository",
          };
        return {
          ...current,
          message: sharingEnabled ? global : current.message,
          configurations,
        };
      });
      return true;
    };
  }
  function beginAiUpdate(id?: string) {
    let expected = id
      ? (latestMessages.current.drafts[id] ?? "")
      : latestMessages.current.composer.message;
    return (message: string) => {
      const current = id
        ? (latestMessages.current.drafts[id] ?? "")
        : latestMessages.current.composer.message;
      if (!live.current || current !== expected) return false;
      expected = message;
      if (id) {
        if (
          latestMessages.current.composer.configurations[id]?.message_source !==
          "repository"
        )
          change(id, { message_source: "repository" });
        setDraft(id, message);
      } else setComposer((current) => ({ ...current, message }));
      return true;
    };
  }
  const ready = chosen.filter((row) => row.readiness.ready).length;
  const missingMessages = chosen.filter(({ readiness }) => readiness.kind === "message").length;
  const otherIssues = chosen.length - ready - missingMessages;
  const firstBlocker = chosen.find(({ readiness }) => !readiness.ready);

  function fixAction(id: string, kind: ReturnType<typeof bulkReadiness>["kind"], name: string) {
    if (kind === "ready") return null;
    const action = {
      message: "Add message",
      content: "Review content",
      conflict: "Resolve conflicts",
      unavailable: "Remove from selection",
    }[kind];
    return (
      <button type="button" className="bulk-fix" disabled={locked}
        aria-label={`${action} for ${name}`}
        onClick={() => {
          if (kind === "unavailable") setSelected(selected.filter((value) => value !== id));
          else if (kind === "conflict" && onOpenChanges) onOpenChanges(id);
          else document.getElementById(`${formId}-repo-${id}`)
            ?.querySelector<HTMLElement>(kind === "message" ? "textarea" : ".bulk-content-settings select")?.focus();
        }}>
        {action}
      </button>
    );
  }
  const valid =
    selected.length > 0 && selected.length <= 20 && ready === selected.length;
  const locked = busy || executing || refreshing || generatingBatch;
  function change(id: string, update: Partial<BatchConfiguration>) {
    setComposer((current) => ({
      ...current,
      configurations: {
        ...current.configurations,
        [id]: { ...(current.configurations[id] ?? bulkDefaults), ...update },
      },
    }));
  }
  const refresh = useCallback(
    async (offset = 0) => {
      const generation = ++readGeneration.current;
      setLoadingResults(true);
      setResultsError("");
      try {
        const page = value(
          await bridge.request(
            { kind: "batches", workspace, offset },
            resultsOwner.current,
          ),
          "batches",
        );
        if (live.current && generation === readGeneration.current)
          setResults((current) =>
            offset && current
              ? { items: [...current.items, ...page.items], next: page.next }
              : page,
          );
      } catch (e) {
        if (live.current && generation === readGeneration.current)
          setResultsError(String(e));
      } finally {
        if (live.current && generation === readGeneration.current)
          setLoadingResults(false);
      }
    },
    [bridge, workspace],
  );
  useEffect(() => {
    live.current = true;
    const owner = resultsOwner.current;
    return () => {
      live.current = false;
      activeBatch.current = null;
      void bridge.cancel(owner).catch(() => undefined);
    };
  }, [bridge]);
  useEffect(() => {
    let current = true;
    void Promise.resolve().then(() => {
      if (current) void refresh();
    });
    return () => {
      current = false;
    };
  }, [refresh, revision]);
  useEffect(() => {
    if (!bridge.onBulkProgress) return;
    let subscribed = true;
    let remove: (() => void) | undefined;
    void bridge
      .onBulkProgress((event) => {
        if (
          subscribed &&
          event.view.record.workspace === workspace &&
          event.view.record.id === activeBatch.current
        )
          setProgress(event);
      })
      .then((unsubscribe) => {
        if (subscribed) remove = unsubscribe;
        else unsubscribe();
      })
      .catch(
        (e) =>
          subscribed &&
          setExecutionError(
            `Live progress unavailable: ${String(e)}. Final results will still be recorded.`,
          ),
      );
    return () => {
      subscribed = false;
      remove?.();
    };
  }, [bridge, workspace]);
  const recordedLatest = results?.items.find(
    (item) => item.record.id === plan?.id,
  );
  const latest =
    plan &&
    (executing
      ? (progress?.view ?? recordedLatest)
      : (recordedLatest ?? progress?.view));
  const retrySelection = (ids: string[]) => {
    setSelected(ids);
    document.querySelector<HTMLElement>(".bulk-selection-summary")?.focus();
  };
  const reviewDisabled = !enabled || locked || !selected.length;
  const blockerNotice = useRef<HTMLParagraphElement>(null);
  const reviewActions = (
    <div className="bulk-review-actions">
      <button
        type={valid ? "submit" : "button"}
        form={formId}
        className={reviewDisabled ? "primary" : `primary ${valid ? "action-shine" : "warning-shine"}`}
        disabled={reviewDisabled}
        onClick={valid ? undefined : () => {
          const notice = blockerNotice.current;
          (notice?.querySelector("button") ?? notice)?.focus();
        }}
      >
        Review {selected.length}{" "}
        {selected.length === 1 ? "repository" : "repositories"}
      </button>
      {!valid && (
        <p ref={blockerNotice} role="status" tabIndex={-1}>
          {selected.length > 20
            ? "Select at most 20 repositories."
            : !selected.length ? "Select repositories to review."
            : firstBlocker ? <>{firstBlocker.entry ? repoName(firstBlocker.entry) : firstBlocker.id} · {firstBlocker.readiness.label} {fixAction(firstBlocker.id, firstBlocker.readiness.kind, firstBlocker.entry ? repoName(firstBlocker.entry) : firstBlocker.id)}</> : null}
        </p>
      )}
      <p className="muted">
        Review does not commit. You will inspect the exact plan before approval.
        Commits run sequentially and stop on failure; completed commits are
        kept.
      </p>
    </div>
  );

  return (
    <section className="bulk-commit">
      <WorkspacePageHeader target={headerDock} className="bulk-commit">
        <header className="activity-header">
          <div>
            <h1>Bulk Commit</h1>
            {workspaceName && <strong>{workspaceName}</strong>}
          </div>
          <button
            type="button"
            disabled={locked}
            onClick={() => {
              setRefreshError("");
              setRefreshing(true);
              void act(async () => {
                try {
                  await onRefresh?.();
                  await refresh();
                } catch (error) {
                  if (live.current)
                    setRefreshError(
                      `Could not refresh local status: ${String(error)}`,
                    );
                } finally {
                  if (live.current) setRefreshing(false);
                }
              });
            }}
          >
            Refresh local status
          </button>
        </header>
        <RefreshingOverlay
          open={
            !reviewing &&
            (refreshing || preparing || executing || loadingResults || busy)
          }
          label={
            refreshing
              ? "Refreshing local status"
              : executing
                ? "Committing repositories"
                : preparing
                  ? "Preparing commit review"
                  : loadingResults
                    ? "Loading batch results"
                    : "Working"
          }
          message={
            refreshing
              ? "Refreshing…"
              : executing
                ? cancelling
                  ? "Cancelling remaining work…"
                  : "Committing repositories…"
                : preparing
                  ? "Preparing commit review…"
                  : loadingResults
                    ? "Loading batch results…"
                    : "Working…"
          }
        >
          <button
            type="button"
            disabled={cancelling}
            onClick={() => {
              setCancelling(true);
              void bridge
                .cancel(
                  executing
                    ? executionOwner.current
                    : loadingResults
                      ? resultsOwner.current
                      : undefined,
                )
                .catch((error) => setExecutionError(String(error)))
                .finally(() => {
                  if (live.current) setCancelling(false);
                });
            }}
          >
            Cancel current operation
          </button>
        </RefreshingOverlay>
        {refreshError && <p role="alert">{refreshError}</p>}
        <section
          className={`bulk-workspace-health ${changedRepositories > 0 ? "changed" : uncheckedRepositories > 0 || !entries.length ? "unknown" : "clean"}`}
          role="status"
          aria-label="Workspace commit status"
        >
          <h2>
            {changedRepositories > 0
              ? `${changedRepositories} ${changedRepositories === 1 ? "repository has" : "repositories have"} uncommitted changes`
              : uncheckedRepositories > 0
                ? "Some repositories still need to be checked"
                : entries.length
                  ? "All repositories are clean — nothing to commit"
                  : "No repositories in this workspace"}
          </h2>
          {uncheckedRepositories > 0 && (
            <p>
              {uncheckedRepositories} repositories are unavailable or unchecked.
              Refresh local status to check again.
            </p>
          )}
        </section>
        {reviewDialog}
        {!enabled && (
          <p role="status">
            Committing is unavailable in this desktop build. You can still
            prepare messages and selections.
          </p>
        )}
        <details
          className="bulk-selection-summary"
          open={repositoriesOpen}
          onToggle={(event) => setRepositoriesOpen(event.currentTarget.open)}
          tabIndex={-1}
          aria-label="Selected repositories"
        >
          <summary>
            <strong>Repositories</strong>
            <span role="status">
              {selected.length} selected · {ready} ready ·{" "}
              {missingMessages} missing a message{otherIssues > 0 && ` · ${otherIssues} otherwise blocked`}
            </span>
          </summary>
          <section
            className="bulk-repository-picker"
            aria-label="Choose repositories to commit"
          >
            <div className="bulk-picker-toolbar">
              <label
                className="bulk-picker-search"
                htmlFor={`${chooserTitle}-search`}
              >
                Find a repository
                <div className="bulk-search-field">
                  <input
                    ref={searchInput}
                    id={`${chooserTitle}-search`}
                    aria-label="Find a repository"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label="Clear repository search"
                    title="Clear search"
                    disabled={!search}
                    onClick={() => {
                      setSearch("");
                      searchInput.current?.focus();
                    }}
                  >
                    ×
                  </button>
                </div>
              </label>
              <button
                type="button"
                className="bulk-clear-selection"
                disabled={locked || !selected.length}
                onClick={() => setSelected([])}
              >
                Clear selection
              </button>
              <small className="muted">
                {selected.length} selected · Maximum 20. Selection also updates
                Overview.
              </small>
            </div>
            <div className="bulk-chooser-list">
              {chooserEntries.map(({ id, entry }) => {
                const readiness = bulkReadiness(
                  entry,
                  configuration(id),
                  effective(id),
                  entries,
                );
                const name = entry ? repoName(entry) : "Unavailable repository";
                return (
                  <div
                    className={`bulk-chooser-row${selected.includes(id) ? " selected" : ""}`}
                    key={id}
                  >
                    <button
                      type="button"
                      className="bulk-repository-select"
                      title={entry ? pathText(entry.metadata.root) : id}
                      aria-label={`Select ${entry ? name : `unavailable repository ${id}`}`}
                      aria-pressed={selected.includes(id)}
                      disabled={
                        locked ||
                        (!selected.includes(id) && selected.length >= 20)
                      }
                      onClick={() =>
                        setSelected(
                          selected.includes(id)
                            ? selected.filter((value) => value !== id)
                            : [...selected, id],
                        )
                      }
                    />
                    <div className="bulk-card-heading">
                      <strong>
                        {entry ? repositoryTitle(id, name) : name}
                      </strong>
                      {selected.includes(id) && (
                        <span
                          className={`badge ${readiness.ready ? "success" : "warning"}`}
                        >
                          {readiness.label}
                        </span>
                      )}
                    </div>
                    {selected.includes(id) && fixAction(id, readiness.kind, name)}
                    <small className="bulk-card-branch">
                      {entry?.status?.detached
                        ? "Detached HEAD"
                        : (entry?.status?.branch?.replace(
                            /^refs\/heads\//,
                            "",
                          ) ?? "Branch not checked")}
                    </small>
                    {entry?.status && (
                      <small className="bulk-card-counts">
                        {entry.status.counts.staged} staged ·{" "}
                        {entry.status.counts.unstaged} unstaged ·{" "}
                        {entry.status.counts.untracked} untracked
                      </small>
                    )}
                    <span
                      className={`bulk-change-count ${entry?.availability !== "available" || !entry.status ? "unknown" : entry.status.changes.length === 0 ? "clean" : "changed"}`}
                    >
                      {entry?.availability === "available"
                        ? entry.status
                          ? `${entry.status.changes.length} changed ${entry.status.changes.length === 1 ? "file" : "files"}`
                          : "Not checked"
                        : "Status unavailable"}
                    </span>
                  </div>
                );
              })}
            </div>
            {entries.length > 0 && !chooserEntries.length && (
              <p>No repositories match this search.</p>
            )}
            {!entries.length && (
              <p>
                No repositories are available. Refresh local status or return to
                Overview.
              </p>
            )}
          </section>
          {selected.length === 0 ? (
            <div className="bulk-empty-selection" role="status">
              <h3>
                {changedRepositories === 0 &&
                uncheckedRepositories === 0 &&
                entries.length > 0
                  ? "Nothing to commit"
                  : "No repositories selected"}
              </h3>
              <strong>0 repositories selected for commit</strong>
              <p>
                {changedRepositories > 0
                  ? "Choose repositories to prepare a commit."
                  : uncheckedRepositories > 0
                    ? "No changes found in checked repositories. Refresh local status to check unavailable or unchecked repositories."
                    : entries.length > 0
                      ? "All checked repositories have 0 changed files. No commits are needed."
                      : "No repositories are available in this workspace."}
              </p>
              {changedRepositories > 0 && uncheckedRepositories > 0 && (
                <p>
                  {uncheckedRepositories} repositories are unavailable or have
                  not been checked.
                </p>
              )}
            </div>
          ) : null}
          <p id={chooserNotice} className="muted">
            Up to 20 repositories per review. Readiness is based on the last
            local check; the review checks fresh content.
          </p>
          {selected.length > 20 && (
            <p role="alert">
              Remove {selected.length - 20} repositories to prepare a review.
            </p>
          )}
        </details>
      </WorkspacePageHeader>
      {selected.length > 0 && (
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            if (!valid || locked || !enabled) return;
            setExecutionError("");
            setPreparing(true);
            void act(async () => {
              try {
                const result = await review(
                  {
                    kind: "review_batch",
                    workspace,
                    selections: chosen.map(({ id, config }) => ({
                      worktree: id,
                      message: effective(id),
                      mode: config.mode,
                      excluded: config.excluded,
                      hooks: config.hooks,
                      signing: config.signing,
                    })),
                  },
                  {
                    owner: executionOwner.current,
                    onExecuting: (display) => {
                      if (display.bulk) {
                        activeBatch.current = display.bulk.id;
                        setPlan(display.bulk);
                        setProgress(null);
                        setExecuting(true);
                      }
                    },
                  },
                );
                const outcome = result?.outcome;
                if (
                  live.current &&
                  outcome &&
                  typeof outcome === "object" &&
                  "record" in outcome &&
                  outcome.record &&
                  typeof outcome.record === "object" &&
                  "phase" in outcome.record &&
                  outcome.record.phase === "complete"
                )
                  setSelected([]);
              } catch (e) {
                if (live.current) setExecutionError(String(e));
              } finally {
                if (live.current) {
                  setPreparing(false);
                  setExecuting(false);
                  setCancelling(false);
                  await refresh();
                }
              }
            });
          }}
        >
          <WorkspacePageHeader
            target={headerDock}
            className="bulk-commit bulk-message-tools"
          >
            <div className="bulk-ai-toolbar">
              {bulkAi.length > 0 && (
                <AiCommitFill
                  key={JSON.stringify([bulkAi, sharingEnabled])}
                  buttonLabel="AI Assist"
                  alwaysShowGenerationDetails
                  bridge={bridge}
                  workspace={workspace}
                  worktree={bulkAi[0].worktree}
                  selected={bulkAi[0].selected}
                  repositories={bulkAi}
                  includeGlobal={sharingEnabled}
                  busy={locked}
                  onUse={(message) =>
                    setComposer((current) => ({ ...current, message }))
                  }
                  beginBatch={beginBatch}
                  onGeneratingChange={setGeneratingBatch}
                />
              )}
              <small>
                {sharingEnabled
                  ? "AI Assist drafts a commit message from the files included in each repository and adds a shared overview. Review and edit the drafts before committing."
                  : "AI Assist drafts a separate commit message for each selected repository using its included file changes. Review and edit each draft before committing."}
              </small>
            </div>
            <details className="bulk-shared-message">
              <summary>
                Shared commit message
                {sharingEnabled ? " · Enabled" : " · Disabled"}
              </summary>
              <label className="bulk-sharing-toggle">
                <input
                  type="checkbox"
                  checked={sharingEnabled}
                  disabled={locked}
                  onChange={(event) =>
                    setComposer((current) => ({
                      ...current,
                      sharing_enabled: event.target.checked,
                    }))
                  }
                />
                Enable shared commit message
              </label>
              <CommitMessageEditor
                layoutKey="bulk"
                resizeScope={`${workspace}/shared`}
                label="Shared commit message"
                hideRepeatedLabel
                value={composer.message}
                disabled={!sharingEnabled || locked}
                placeholder="Overview appended to each repository message"
                onChange={(message) =>
                  setComposer((current) => ({ ...current, message }))
                }
              />
            </details>
          </WorkspacePageHeader>
          {chosen.map(({ id, entry, config, readiness }) => {
            if (!entry)
              return (
                <p role="alert" key={id}>
                  Repository {id} is unavailable. Remove it above.
                </p>
              );
            const name = repoName(entry);
            const draft = localMessage(id);
            const files = bulkFiles(entry, config, entries);
            const includedCount = files.filter((file) =>
              included(file.paths, config),
            ).length;
            const unmatched = config.excluded.filter(
              (path) =>
                !files.some((file) =>
                  file.paths.some((p) => pathKey(p) === pathKey(path)),
                ),
            );
            const dependencies = (entry.status?.index_gitlinks ?? []).flatMap(
              (link) =>
                entries
                  .filter(
                    (child) =>
                      selected.includes(child.id) &&
                      pathText(child.metadata.root) ===
                        `${pathText(entry.metadata.root)}/${pathText(link.path)}`,
                  )
                  .map(repoName),
            );
            const updateInclusion = (paths: NativePath[], checked: boolean) => {
              const keys = new Set(paths.map(pathKey));
              change(id, {
                excluded: checked
                  ? config.excluded.filter((path) => !keys.has(pathKey(path)))
                  : [
                      ...config.excluded.filter(
                        (path) => !keys.has(pathKey(path)),
                      ),
                      ...paths,
                    ],
              });
            };
            const additional = additionalPaths[id] ?? "";
            const addExclusion = () => {
              if (!additional) return;
              if (!validBulkExclusion(additional)) {
                setPathErrors((current) => ({
                  ...current,
                  [id]: "Enter a normalized repository-relative path without .git, backslashes, or parent-directory components.",
                }));
                return;
              }
              setPathErrors((current) => ({ ...current, [id]: "" }));
              const path: NativePath = { encoding: "utf8", value: additional };
              if (!config.excluded.some((p) => pathKey(p) === pathKey(path)))
                change(id, { excluded: [...config.excluded, path] });
              setAdditionalPaths((current) => ({ ...current, [id]: "" }));
            };
            return (
              <fieldset id={`${formId}-repo-${id}`} className="bulk-repository" key={id} disabled={locked}>
                <legend>{repositoryTitle(id, name)}</legend>
                <button
                  type="button"
                  className="bulk-uncheck"
                  aria-label={`Uncheck ${name}`}
                  title={`Uncheck ${name}`}
                  onClick={() =>
                    setSelected(selected.filter((value) => value !== id))
                  }
                >
                  ×
                </button>
                <FinderLink
                  bridge={bridge}
                  workspace={workspace}
                  worktree={id}
                  path={entry.metadata.root}
                />
                <p className={readiness.ready ? "muted" : "warning"}>
                  <strong className={`badge ${readiness.ready ? "success" : "warning"}`}>{readiness.label}</strong>{" "}
                  {readiness.reason}{" "}
                  {(readiness.kind === "conflict" || readiness.kind === "content") && onOpenChanges && (
                    <button type="button" onClick={() => onOpenChanges(id)}>
                      Open {name} Changes
                    </button>
                  )}
                </p>
                <>
                  {config.message_source == null && draft && (
                    <p className="muted">
                      Reusing an existing repository draft.
                    </p>
                  )}
                  <CommitMessageEditor
                    layoutKey="bulk"
                    resizeScope={`${workspace}/${id}`}
                    label={`Repository message · ${name}`}
                    actions={
                      <AiCommitFill
                        key={JSON.stringify([id, aiPaths(entry, config)])}
                        buttonLabel="AI Assist"
                        bridge={bridge}
                        workspace={workspace}
                        worktree={id}
                        selected={aiPaths(entry, config)}
                        busy={locked}
                        onUse={(message) => setDraft(id, message)}
                        beginUpdate={() => beginAiUpdate(id)}
                      />
                    }
                    hideRepeatedLabel
                    clearable
                    rows={3}
                    value={draft}
                    onChange={(message) => {
                      change(id, { message_source: "repository" });
                      setDraft(id, message);
                    }}
                  />
                  {sharingEnabled && composer.message.trim() && (
                    <div className="bulk-global-preview">
                      <h3 className="bulk-message-heading">Global</h3>
                      <pre className="bulk-effective-message">
                        {composer.message}
                      </pre>
                    </div>
                  )}
                </>
                <div className="bulk-content-settings">
                  <label>
                    Content · {name}
                    <select
                      value={config.mode}
                      onChange={(e) =>
                        change(id, {
                          mode: e.target.value as BatchConfiguration["mode"],
                        })
                      }
                    >
                      <option value="review_all">All eligible changes</option>
                      <option value="index_only">Staged changes only</option>
                    </select>
                  </label>
                  <p className="muted">
                    {config.mode === "index_only"
                      ? "Uses staged content and preserves partial staging."
                      : "Uses working file content when a file has working changes; otherwise uses staged content."}
                  </p>
                </div>
                <details className="bulk-files">
                  <summary>
                    Included files · {name} · {includedCount} of {files.length}
                  </summary>
                  {files.length === 0 && (
                    <p>No eligible files in the last local check.</p>
                  )}
                  {files.map((file) => (
                    <label className="bulk-path" key={pathKey(file.path)}>
                      <input
                        type="checkbox"
                        checked={included(file.paths, config)}
                        onChange={(e) =>
                          updateInclusion(file.paths, e.target.checked)
                        }
                      />
                      <span>
                        Include {pathText(file.path)}
                        {file.paths.length > 1 &&
                          ` (from ${pathText(file.paths[0])})`}{" "}
                        ·{" "}
                        {file.submodule ? (
                          "Submodule reference update"
                        ) : (
                          <FileStatus
                            change={file.change}
                            source={file.source}
                          />
                        )}{" "}
                        ·{" "}
                        {file.source === "index"
                          ? "Staged content"
                          : "Working file content"}
                      </span>
                    </label>
                  ))}
                </details>
                {unmatched.length > 0 && (
                  <div className="bulk-unmatched">
                    <p>
                      These exclusions are not present in the last local check.
                      Fresh review validates them, including submodule
                      references.
                    </p>
                    {unmatched.map((path) => (
                      <p key={pathKey(path)}>
                        {pathText(path)}{" "}
                        <button
                          type="button"
                          onClick={() =>
                            change(id, {
                              excluded: config.excluded.filter(
                                (p) => pathKey(p) !== pathKey(path),
                              ),
                            })
                          }
                        >
                          Remove exclusion {pathText(path)} · {name}
                        </button>
                      </p>
                    ))}
                  </div>
                )}
                {dependencies.length > 0 && (
                  <p className="warning">
                    Selected submodules: {dependencies.join(", ")}. They run
                    first. If a child commits, this parent needs a fresh review
                    of its updated submodule reference.
                  </p>
                )}
                <details className="bulk-options">
                  <summary>
                    Commit options · {name}
                    {config.hooks !== "execute" ||
                    config.signing !== "configured"
                      ? " · Overrides active"
                      : ""}
                  </summary>
                  <div className="activity-filters">
                    <label>
                      Hooks · {name}
                      <select
                        value={config.hooks}
                        onChange={(e) =>
                          change(id, {
                            hooks: e.target
                              .value as BatchConfiguration["hooks"],
                          })
                        }
                      >
                        <option value="execute">Run configured hooks</option>
                        <option value="bypass_all">Bypass all hooks</option>
                      </select>
                    </label>
                    <label>
                      Signing · {name}
                      <select
                        value={config.signing}
                        onChange={(e) =>
                          change(id, {
                            signing: e.target
                              .value as BatchConfiguration["signing"],
                          })
                        }
                      >
                        <option value="configured">
                          Use configured signing
                        </option>
                        <option value="unsigned">Create unsigned commit</option>
                      </select>
                    </label>
                  </div>
                  <p>
                    Hook and signing overrides are shown in the exact review.
                  </p>
                  <details>
                    <summary>Manage exact path exclusions · {name}</summary>
                    <p>
                      Use this when a submodule path appears only in fresh
                      review. Paths are stored exactly as entered; Core checks
                      eligibility.
                    </p>
                    <label>
                      Additional exclusion · {name}
                      <input
                        value={additional}
                        aria-invalid={!!pathErrors[id]}
                        maxLength={4096}
                        onChange={(e) =>
                          setAdditionalPaths((current) => ({
                            ...current,
                            [id]: e.target.value,
                          }))
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            addExclusion();
                          }
                        }}
                      />
                    </label>
                    {pathErrors[id] && <p role="alert">{pathErrors[id]}</p>}
                    <button
                      type="button"
                      disabled={!additional}
                      onClick={addExclusion}
                    >
                      Add exclusion · {name}
                    </button>
                    <button
                      type="button"
                      disabled={!config.excluded.length}
                      onClick={() => change(id, { excluded: [] })}
                    >
                      Clear exclusions · {name}
                    </button>
                  </details>
                </details>
              </fieldset>
            );
          })}
          {reviewDock ? createPortal(reviewActions, reviewDock) : reviewActions}
        </form>
      )}
      {executionError && <p role="alert">{executionError}</p>}
      {executing && plan && (
        <section className="bulk-current" aria-label="Current commit progress">
          <h2>Committing reviewed repositories</h2>
          <p role="status">
            {progress
              ? `${progress.view.outcomes.filter((o) => o.published).length} of ${plan.items.length} committed locally`
              : "Waiting for Core progress…"}
          </p>
          {!progress && (
            <ol>
              {plan.items.map((item) => (
                <li key={item.worktree}>
                  <FinderLink
                    bridge={bridge}
                    workspace={workspace}
                    worktree={item.worktree}
                    path={item.path}
                  />{" "}
                  Waiting for result
                </li>
              ))}
            </ol>
          )}
          <button
            type="button"
            disabled={cancelling}
            onClick={() => {
              setCancelling(true);
              void bridge.cancel(executionOwner.current).catch((e) => {
                setExecutionError(String(e));
                setCancelling(false);
              });
            }}
          >
            {cancelling ? "Cancellation requested…" : "Cancel remaining work"}
          </button>
          <p>
            Cancellation may stop the current commit. Completed commits are
            kept.
          </p>
        </section>
      )}
      {latest && (
        <section aria-label="Latest batch results">
          <h2>{executing ? "Repository progress" : "Latest results"}</h2>
          <BulkResults
            bridge={bridge}
            workspace={workspace}
            view={latest}
            current={progress?.current}
            busy={locked}
            onRetry={retrySelection}
            onRecovery={onRecovery}
          />
        </section>
      )}
      <details className="bulk-previous">
        <summary>
          Previous batches
          {results
            ? ` · ${results.items.filter((item) => item.record.id !== plan?.id).length}`
            : ""}
        </summary>
        <p>
          Previous results are saved. Batches never resume automatically after
          cancellation or restart.
        </p>
        {loadingResults && <p role="status">Loading batch results…</p>}
        {resultsError && (
          <p role="alert">
            Could not load results: {resultsError}{" "}
            <button type="button" onClick={() => void refresh()}>
              Retry batch results
            </button>
          </p>
        )}
        {results?.items.length === 0 && (
          <p>No previous batches in this workspace.</p>
        )}
        {results?.items
          .filter((item) => item.record.id !== plan?.id)
          .map((view) => (
            <BulkResults
              key={view.record.id}
              bridge={bridge}
              workspace={workspace}
              view={view}
              busy={locked}
              onRetry={retrySelection}
              onRecovery={onRecovery}
            />
          ))}
        {results?.next != null && (
          <button
            disabled={loadingResults || locked}
            type="button"
            onClick={() => void refresh(results.next!)}
          >
            Load older batches
          </button>
        )}
      </details>
    </section>
  );
}
