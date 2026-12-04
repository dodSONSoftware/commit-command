import { WorkspacePageHeader } from "./WorkspacePageHeader";
import { CopyFileName } from "./CopyFileName";
import { RepositoryPaneDivider } from "./RepositoryPaneDivider";
import { RefreshingOverlay } from "./RefreshingOverlay";
import { bulkDefaults, bulkReadiness, effectiveBulkMessage } from "./bulkModel";
import { OverviewActivity } from "./OverviewActivity";
import { RepositoryWorkingState } from "./RepositoryWorkingState";
import { activityDateRange } from "./WorkspaceActivity";
import { AppPreferencesProvider } from "./AppPreferences";
import {
  changeRows,
  actionSelection,
  pathKey,
} from "../stores/changeSelection";
import {
  StaleCommitReviewError,
  writeFeedback,
} from "../services/writeFeedback";
import { WorkingStatus } from "./WorkingStatus";
import { IgnoredFiles } from "./IgnoredFiles";
import { FileStatus } from "./FileStatus";
import { WorkspaceChooser } from "./WorkspaceChooser";
import { useBackNavigation } from "./useBackNavigation";
import { WorkspaceTabs } from "./WorkspaceTabs";
import { SettingsLauncher } from "./SettingsLauncher";
import { RepositoryIcon } from "./RepositoryIcon";
import { ThemeToggle } from "./ThemeToggle";
import { UnifiedDiff } from "./UnifiedDiff";
import { CommitMessageEditor } from "./CommitMessageEditor";
import { AiCommitFill } from "./AiCommitFill";
import { AiSettings } from "./AiSettings";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
} from "react";
import type { Bridge, Payload } from "../services/bridge";
import { ApplicationBrand } from "./ApplicationBrand";
import { PushDependencyPlanner } from "./PushDependencyPlanner";
import { value } from "../services/bridge";
import type {
  Workspace,
  StoredWorktree,
  DesktopState,
  BulkComposerState,
  UpstreamComparison,
  Diff,
  NativePath,
  RecoveryNotice,
  ScanSummary,
  RemoteRecoveryNotice,
  PushBatch,
} from "../services/response.generated";
import type {
  ContentSource,
  WriteRequest,
} from "../services/request.generated";
import {
  initialState,
  initialBulkComposer,
  bytes,
  pathText,
  relative,
  repoName,
  toggleSelection,
  openTab,
  repositoryView,
  normalizeRepositoryViews,
  updateTab,
  filtered,
  overviewStatus,
  attentionChoices,
  matchesAttention,
  collapseTree,
  sortChoices,
  sortChoice,
  toggleSort,
  type SortColumn,
  buildTree,
  type TreeNode,
} from "../stores/model";
import { WorkspaceActivity } from "./WorkspaceActivity";
import { HistoryGraph } from "./HistoryGraph";
import { HistoryInspector } from "./HistoryInspector";
import { BulkCommit } from "./BulkCommit";
import { scanIsContinuing, WorkspaceScanStatus } from "./WorkspaceScanStatus";
import { RepositoryIdentityRecovery } from "./RepositoryIdentityRecovery";
import { useOperationReview } from "./OperationReview";
import { UpstreamContext } from "./UpstreamContext";
import { RepositoryRemoteStatus } from "./RepositoryRemoteStatus";
import { RemoteInspector } from "./RemoteInspector";
import { OperationHistory } from "./OperationHistory";
export function App({ bridge }: { bridge: Bridge }) {
  return (
    <AppPreferencesProvider bridge={bridge}>
      <AppContent bridge={bridge} />
    </AppPreferencesProvider>
  );
}
function AppContent({ bridge }: { bridge: Bridge }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspace, setWorkspace] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [allEntries, setEntries] = useState<StoredWorktree[]>([]);
  const pendingTabFocus = useRef<string | null>(null);
  const [nav, setNav] = useState<DesktopState>(initialState);
  const [checkingUpstreams, setCheckingUpstreams] = useState<
    Record<string, string>
  >({});
  const [authenticationTarget, setAuthenticationTarget] = useState<{
    workspace: string;
    worktree: string;
  } | null>(null);
  if (
    authenticationTarget &&
    (authenticationTarget.workspace !== workspace ||
      authenticationTarget.worktree !== nav.active_tab ||
      repositoryView(nav) !== "remotes")
  )
    setAuthenticationTarget(null);
  const upstreamSequence = useRef(0);
  const [syncAction, setSyncAction] = useState<{
    workspace: string;
    worktree: string;
    message: string;
    error: boolean;
  } | null>(null);
  const entries = allEntries
    .filter((entry) => !entry.superseded_by)
    .map((entry) => {
      const result = nav.upstream_checks?.[entry.id];
      const status = entry.status;
      if (!status?.tracking || entry.availability !== "available") return entry;
      const checking = checkingUpstreams[entry.id] === workspace;
      const current = result?.generation === status.generation;
      const comparison = result?.comparison;
      return {
        ...entry,
        status: {
          ...status,
          upstreamActionMessage:
            syncAction?.workspace === workspace &&
            syncAction.worktree === entry.id
              ? syncAction.message
              : undefined,
          upstreamActionError:
            syncAction?.workspace === workspace &&
            syncAction.worktree === entry.id
              ? syncAction.error
              : false,
          upstreamChecking: checking,
          upstreamStale: !!result && !current,
          upstreamTip:
            current && !result?.error ? comparison?.upstream_tip : undefined,
          upstreamChecked: result?.checked,
          upstreamError: result?.error,
          upstreamLastKnown: comparison
            ? {
                ahead: comparison.ahead,
                behind: comparison.behind,
                checked: comparison.observed_at_ms,
              }
            : undefined,
          incoming: comparison?.incoming,
          outgoing: comparison?.outgoing,
          tracking: {
            ...status.tracking,
            ahead: result
              ? result.error
                ? null
                : (comparison?.ahead ?? null)
              : status.tracking.ahead,
            behind: result
              ? result.error
                ? null
                : (comparison?.behind ?? null)
              : status.tracking.behind,
          },
        },
      };
    });
  const [headerDock, setHeaderDock] = useState<HTMLDivElement | null>(null);
  const [bulkReviewDock, setBulkReviewDock] = useState<HTMLDivElement | null>(
    null,
  );
  const [uiScale, setUiScale] = useState(100);
  const [bulkComposer, setBulkComposer] =
    useState<BulkComposerState>(initialBulkComposer);
  const [checking, setChecking] = useState(false);
  const [pendingActions, setPendingActions] = useState(0);
  const busy =
    pendingActions > 0 || checking || Object.keys(checkingUpstreams).length > 0;
  const [error, setError] = useState("");
  const [writeNotice, setWriteNotice] = useState<{
    tone: "success" | "cancelled";
    message: string;
    workspace: string;
    worktree: string;
    commit?: { subject: string; oid?: string; completed: boolean };
  } | null>(null);
  const [closing, setClosing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [checkedWorkspace, setCheckedWorkspace] = useState<string | null>(null);
  const returningToChooser = useRef(false);
  const [canReturn, setCanReturn] = useState(false);
  const openingTask = useRef<{
    owner: symbol;
    promise: Promise<Payload>;
  } | null>(null);
  const [attemptedWorkspace, setAttemptedWorkspace] = useState<{
    name: string;
    path: string;
  } | null>(null);
  const [opening, setOpening] = useState("Restoring your workspace…");
  const [startupFailed, setStartupFailed] = useState(false);
  const [loadStage, setLoadStage] = useState<
    "workspaces" | "presentation" | "inventory" | "opening" | "picker"
  >("workspaces");
  const [pendingFolder, setPendingFolder] = useState<{
    picker: string;
    display: string;
    matches: Workspace[];
  } | null>(null);
  const [manageWorkspaces, setManageWorkspaces] = useState(false);
  const [monitor, setMonitor] = useState("Not monitoring");
  const attention = nav.attention ?? "all";
  useEffect(() => {
    const id = pendingTabFocus.current;
    if (id && nav.destination === "repositories" && nav.active_tab === id) {
      document.getElementById(`workspace-repo-tab-${id}`)?.focus();
      pendingTabFocus.current = null;
    }
  }, [nav.active_tab, nav.destination]);
  const showOperations = nav.destination === "operations";
  const showActivity = nav.destination === "activity";
  const showBulk = nav.destination === "bulk_commit";
  function destination(next: DesktopState["destination"], active: boolean) {
    setNav((current) =>
      active
        ? { ...current, destination: next }
        : current.destination === next
          ? { ...current, destination: "repositories" }
          : current,
    );
  }
  const setShowOperations = (active: boolean) =>
    destination("operations", active);
  const setShowActivity = (active: boolean) => destination("activity", active);
  const setShowBulk = (active: boolean) => destination("bulk_commit", active);
  const [writeBusy, setWriteBusy] = useState(false);
  const [writesEnabled, setWritesEnabled] = useState(false);
  const [recovery, setRecovery] = useState<RecoveryNotice[]>([]);
  const [importRecovery, setImportRecovery] = useState<RemoteRecoveryNotice[]>(
    [],
  );
  const [upstreamRecovery, setUpstreamRecovery] = useState<
    RemoteRecoveryNotice[]
  >([]);
  const [publicationRecovery, setPublicationRecovery] = useState<
    RemoteRecoveryNotice[]
  >([]);
  const [batchRecovery, setBatchRecovery] = useState<RemoteRecoveryNotice[]>(
    [],
  );
  const [versionRecovery, setVersionRecovery] = useState<
    RemoteRecoveryNotice[]
  >([]);
  const troubleshooting = useRef<HTMLDetailsElement>(null);
  const [guidedPushBatch, setGuidedPushBatch] = useState<PushBatch | null>(
    null,
  );
  const recoveryNotices = [
    ...recovery,
    ...importRecovery,
    ...upstreamRecovery,
    ...publicationRecovery,
    ...batchRecovery,
    ...versionRecovery,
  ];
  const context = useRef<string | null>(null);
  const contextRevision = useRef(0);
  const draftRevisions = useRef(new Map<string, number>());
  const updateDraft = useCallback(
    (id: string, message: string, scope: string | null) => {
      if (context.current !== scope) return;
      draftRevisions.current.set(id, (draftRevisions.current.get(id) ?? 0) + 1);
      setNav((current) => ({
        ...current,
        drafts: { ...current.drafts, [id]: message },
      }));
    },
    [setNav],
  );
  function beginDraftUpdate(id: string, scope: string | null) {
    let revision = draftRevisions.current.get(id) ?? 0;
    const generation = contextRevision.current;
    return (message: string) => {
      if (
        context.current !== scope ||
        contextRevision.current !== generation ||
        (draftRevisions.current.get(id) ?? 0) !== revision
      )
        return false;
      updateDraft(id, message, scope);
      revision = draftRevisions.current.get(id) ?? 0;
      return true;
    };
  }
  const loaded = useRef(false);
  const startOnOverview = useRef(true);
  const polling = useRef(false);
  const seenWriteRevision = useRef(0);
  const [resultsRevision, setResultsRevision] = useState(0);
  const [overviewRevision, setOverviewRevision] = useState(0);
  const [refreshingOverview, setRefreshingOverview] = useState(false);
  const subscribeSettings = useCallback(
    (show: () => void) =>
      bridge.onSettingsRequested?.(show) ?? Promise.resolve(() => {}),
    [bridge],
  );
  const latest = useRef(nav);
  const latestBulk = useRef(bulkComposer);
  useEffect(() => {
    latestBulk.current = bulkComposer;
  }, [bulkComposer]);
  useEffect(() => {
    latest.current = nav;
  }, [nav]);
  useEffect(() => {
    if (!bridge.onCloseRequested) return;
    let live = true;
    let unsubscribe: (() => void) | undefined;
    bridge
      .onCloseRequested(
        () => {
          if (!live) throw new Error("Close listener is no longer active");
          if (context.current && !loaded.current)
            throw new Error(
              "Workspace presentation state has not loaded; latest drafts cannot be saved",
            );
          const workspace = loaded.current ? context.current : null;
          return {
            version: 1,
            epoch: bridge.epoch,
            workspace,
            navigation: workspace ? latest.current : null,
            bulk: workspace ? latestBulk.current : null,
          };
        },
        (pending, message) => {
          if (!live) return;
          setClosing(pending);
          if (message) setError(message);
        },
      )
      .then((dispose) => {
        if (live) unsubscribe = dispose;
        else dispose();
      })
      .catch((error) => {
        if (live) setError(`Close draft-saving unavailable: ${String(error)}`);
      });
    return () => {
      live = false;
      unsubscribe?.();
    };
  }, [bridge]);
  const matchDialog = useRef<HTMLDialogElement>(null);
  const settingsGuard = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!pendingFolder) return;
    const dialog = matchDialog.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [pendingFolder]);
  const activeWorkspace = workspaces.find((w) => w.id === workspace);
  const workspaceUnavailable =
    !!activeWorkspace &&
    !!scan?.issues.some(
      (issue) =>
        ["unavailable", "io", "inspection_failed"].includes(issue.error.kind) &&
        JSON.stringify(issue.path) === JSON.stringify(activeWorkspace.root),
    );
  const discovering = scanIsContinuing(scan);
  const root = activeWorkspace ? pathText(activeWorkspace.root) : "";
  const entry =
    entries.find((e) => e.id === nav.active_tab) ??
    allEntries.find((e) => e.id === nav.active_tab);
  const tab = nav.tabs.find((t) => t.worktree === nav.active_tab);
  const act = useCallback(
    async (action: () => Promise<void>) => {
      setPendingActions((count) => count + 1);
      setError("");
      try {
        await action();
      } catch (e) {
        setError(String(e));
      } finally {
        setPendingActions((count) => count - 1);
      }
    },
    [setPendingActions, setError],
  );
  const inventory = useCallback(
    async (ws: string) => {
      const data = value(
        await bridge.request({ kind: "inventory", workspace: ws }),
        "inventory",
      );
      if (context.current !== ws) return;
      setEntries(data.entries);
      const currentIds = new Set(
        data.entries
          .filter((entry) => !entry.superseded_by)
          .map((entry) => entry.id),
      );
      setNav((current) => {
        const selected = current.selected.filter((id) => currentIds.has(id));
        return selected.length === current.selected.length
          ? current
          : { ...current, selected };
      });
      setScan(data.scan ?? null);
      setMonitor(
        data.monitor.running
          ? (data.monitor.degraded ?? "Monitoring active workspace")
          : "Monitoring stopped",
      );
      return data.entries;
    },
    [bridge, setNav],
  );
  const checkUpstreams = useCallback(
    async (ws: string, worktree?: string) => {
      const sequence = ++upstreamSequence.current;
      let recorded: StoredWorktree[];
      try {
        recorded = (await inventory(ws)) ?? [];
      } catch (error) {
        if (context.current === ws && upstreamSequence.current === sequence)
          setCheckingUpstreams({});
        throw error;
      }
      const candidates = recorded.filter(
        (entry) =>
          (!worktree || entry.id === worktree) &&
          !entry.superseded_by &&
          entry.availability === "available" &&
          entry.status?.tracking,
      );
      if (context.current !== ws || upstreamSequence.current !== sequence)
        return;
      setCheckingUpstreams(
        Object.fromEntries(candidates.map((entry) => [entry.id, ws])),
      );
      try {
        for (const entry of candidates) {
          if (context.current !== ws || upstreamSequence.current !== sequence)
            break;
          const generation = entry.status!.generation;
          let comparison: UpstreamComparison | undefined;
          let error: string | null = null;
          try {
            comparison = value(
              await bridge.request({
                kind: "check_upstream",
                workspace: ws,
                worktree: entry.id,
              }),
              "upstream_comparison",
            );
          } catch (failure) {
            error = String(failure).replaceAll("\0", "").slice(0, 1000);
          }
          if (context.current !== ws || upstreamSequence.current !== sequence)
            break;
          const checked = comparison?.observed_at_ms ?? Date.now();
          setNav((current) => ({
            ...current,
            upstream_checks: {
              ...current.upstream_checks,
              [entry.id]: {
                generation,
                checked,
                error,
                comparison:
                  comparison ??
                  current.upstream_checks?.[entry.id]?.comparison ??
                  null,
              },
            },
          }));
          setCheckingUpstreams((current) => {
            const next = { ...current };
            delete next[entry.id];
            return next;
          });
        }
      } finally {
        if (context.current === ws && upstreamSequence.current === sequence) {
          setCheckingUpstreams({});
        }
      }
    },
    [bridge, inventory, setNav],
  );
  const load = useCallback(
    async (scanOnOpen = false) => {
      setLoadStage("workspaces");
      const data = value(
        await bridge.request({ kind: "workspaces" }),
        "workspaces",
      );
      setWorkspaces(data.workspaces);
      setRecovery(data.recovery);
      setImportRecovery(data.fetch_import_recovery);
      setUpstreamRecovery(data.upstream_recovery ?? []);
      setPublicationRecovery(data.push_publication_recovery ?? []);
      setBatchRecovery(data.push_batch_recovery ?? []);
      setVersionRecovery(data.version_action_recovery ?? []);
      const ws = data.active ?? null;
      if (context.current !== ws || !ws) {
        loaded.current = false;
        context.current = ws;
        contextRevision.current++;
        setWorkspace(ws);
        setBulkComposer(initialBulkComposer);
        setEntries([]);
        upstreamSequence.current++;
        setCheckingUpstreams({});
        setScan(null);
        setMonitor("Not monitoring");
        if (ws) {
          const definition = data.workspaces.find((w) => w.id === ws);
          setAttemptedWorkspace(
            definition
              ? {
                  name: definition.name,
                  path: pathText(definition.display_root),
                }
              : null,
          );
          setCheckedWorkspace(null);
          setOpening(
            startOnOverview.current
              ? `Opening Workspace Overview in ${definition?.name ?? "workspace"}…`
              : `Restoring your previous view in ${definition?.name ?? "workspace"}…`,
          );
          setLoadStage("presentation");
          const state = normalizeRepositoryViews(
            value(
              await bridge.request({ kind: "load_state", workspace: ws }),
              "state",
            ),
          );
          const composer = value(
            await bridge.request({ kind: "load_bulk_composer", workspace: ws }),
            "bulk_composer",
          );
          if (context.current === ws) {
            const overview = startOnOverview.current;
            setNav((current) => {
              const restored = normalizeRepositoryViews({
                ...state,
                repository_view:
                  current.repository_view ?? state.repository_view,
              });
              return overview
                ? {
                    ...restored,
                    destination: "repositories",
                    active_tab: null,
                    overview_calendar_collapsed: false,
                  }
                : restored;
            });
            startOnOverview.current = false;
            setBulkComposer(composer);
            loaded.current = true;
          }
        } else {
          setNav(initialState);
        }
      }
      if (ws) {
        setLoadStage("inventory");
        const recorded = await inventory(ws);
        if (scanOnOpen)
          setCheckingUpstreams(
            Object.fromEntries(
              (recorded ?? [])
                .filter(
                  (entry) =>
                    !entry.superseded_by &&
                    entry.availability === "available" &&
                    entry.status?.tracking,
                )
                .map((entry) => [entry.id, ws]),
            ),
          );
        if (scanOnOpen && !returningToChooser.current) {
          // Make recorded results available before the fresh local check.
          setLoading(false);
          setChecking(true);
          const owner = Symbol("workspace opening check");
          const promise = bridge.request(
            { kind: "scan", workspace: ws },
            owner,
          );
          openingTask.current = { owner, promise };
          setCanReturn(true);
          try {
            await promise;
            if (context.current === ws && !returningToChooser.current) {
              await inventory(ws);
              setCheckedWorkspace(ws);
              setOverviewRevision((revision) => revision + 1);
            }
          } catch (error) {
            if (!returningToChooser.current && context.current === ws)
              setError(
                `Repositories could not be checked. Displaying previously recorded information. ${String(error)}`,
              );
          } finally {
            if (openingTask.current?.owner === owner) {
              openingTask.current = null;
              setCanReturn(false);
            }
            setChecking(false);
          }
          if (context.current === ws && !returningToChooser.current)
            await checkUpstreams(ws);
        }
      }
    },
    [bridge, inventory, checkUpstreams, setError, setNav, setBulkComposer],
  );
  useEffect(() => {
    let live = true;
    let unlisten: (() => void) | undefined;
    void bridge
      .onThemeChanged?.((theme) => {
        if (live) setNav((current) => ({ ...current, theme }));
      })
      .then((stop) => {
        if (live) unlisten = stop;
        else stop();
      })
      .catch((e) => setError(String(e)));
    return () => {
      live = false;
      unlisten?.();
    };
  }, [bridge]);
  useEffect(() => {
    bridge
      .capabilities()
      .then((c) => {
        setWritesEnabled(c.writes_enabled);
        setUiScale(c.ui_scale_percent ?? 100);
      })
      .catch((e) => setError(String(e)));
  }, [bridge]);
  useEffect(() => {
    let live = true;
    Promise.resolve().then(async () => {
      if (!live) return;
      setLoading(true);
      try {
        await load(true);
        setStartupFailed(false);
      } catch (error) {
        if (live) {
          setStartupFailed(true);
          setError(String(error));
        }
      } finally {
        if (live && !returningToChooser.current) setLoading(false);
      }
    });
    return () => {
      live = false;
    };
  }, [load]);
  useEffect(() => {
    if (!workspace || closing) return;
    let live = true;
    const id = setInterval(() => {
      if (busy || loading || polling.current || returningToChooser.current)
        return;
      polling.current = true;
      void (async () => {
        try {
          const running = await bridge.writeStatus();
          if (!live || context.current !== workspace) return;
          setWriteBusy(running);
          // The Core owner is occupied until the write settles. Do not queue reads.
          if (running) return;
          const revision = bridge.writeRevision ?? 0;
          if (revision !== seenWriteRevision.current) {
            await load();
            if (!live || context.current !== workspace) return;
            seenWriteRevision.current = revision;
            setResultsRevision((current) => current + 1);
          } else {
            await inventory(workspace);
          }
          if (!live || context.current !== workspace) return;
        } catch (e) {
          if (live && context.current === workspace)
            setMonitor(`Refresh unavailable: ${String(e)}`);
        } finally {
          polling.current = false;
        }
      })();
    }, 3000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [
    workspace,
    busy,
    loading,
    inventory,
    bridge,
    writesEnabled,
    load,
    closing,
  ]);
  useEffect(() => {
    if (!workspace || !loaded.current || closing) return;
    const id = setTimeout(() => {
      bridge
        .request({ kind: "save_state", workspace, state: nav })
        .then(() => {
          if (context.current === workspace)
            setError((current) =>
              current.startsWith("Layout and drafts were not saved:")
                ? ""
                : current,
            );
        })
        .catch((e) => {
          if (context.current === workspace)
            setError(
              `Layout and drafts were not saved: ${e instanceof Error ? e.message : String(e)}`,
            );
        });
    }, 500);
    return () => clearTimeout(id);
  }, [nav, workspace, bridge, closing]);
  useEffect(() => {
    if (!workspace || !loaded.current || closing) return;
    const id = setTimeout(() => {
      bridge
        .request({ kind: "save_bulk_composer", workspace, state: bulkComposer })
        .catch((e) => {
          if (context.current === workspace)
            setError(`Bulk composer was not saved: ${String(e)}`);
        });
    }, 500);
    return () => clearTimeout(id);
  }, [bulkComposer, workspace, bridge, closing]);
  useEffect(() => {
    document.documentElement.dataset.theme = nav.theme;
  }, [nav.theme]);
  async function savePresentation() {
    if (workspace && loaded.current) {
      await bridge.request({
        kind: "save_state",
        workspace,
        state: latest.current,
      });
      await bridge.request({
        kind: "save_bulk_composer",
        workspace,
        state: latestBulk.current,
      });
    }
  }
  async function switchWorkspace(id: string) {
    const definition = workspaces.find((w) => w.id === id);
    setOpening(`Opening ${definition?.name ?? "workspace"}…`);
    returningToChooser.current = false;
    setAttemptedWorkspace(
      definition
        ? { name: definition.name, path: pathText(definition.display_root) }
        : null,
    );
    setLoading(true);
    let activated = false;
    try {
      await savePresentation();
      setLoadStage("opening");
      activated = true;
      await bridge.request({ kind: "activate", workspace: id });
      context.current = null;
      contextRevision.current++;
      await load(true);
      setStartupFailed(false);
    } catch (error) {
      if (activated) setStartupFailed(true);
      throw error;
    } finally {
      if (!returningToChooser.current) setLoading(false);
    }
  }
  async function openNewFolder(selection: { picker: string; display: string }) {
    await savePresentation();
    setOpening(
      `Opening ${selection.display.split("/").filter(Boolean).at(-1) ?? "workspace"}…`,
    );
    const name =
      selection.display.split("/").filter(Boolean).at(-1) ?? "Workspace";
    setAttemptedWorkspace({ name, path: selection.display });
    setOpening(`Opening and checking ${name}…`);
    setLoadStage("opening");
    const owner = Symbol("workspace folder opening");
    const promise = bridge.request(
      { kind: "create", name, picker: selection.picker },
      owner,
    );
    openingTask.current = { owner, promise };
    setCanReturn(true);
    try {
      await promise;
      if (returningToChooser.current) return;
      context.current = null;
      contextRevision.current++;
      await load();
      if (context.current) setCheckedWorkspace(context.current);
      setStartupFailed(false);
    } catch (error) {
      if (!returningToChooser.current) {
        setStartupFailed(true);
        throw error;
      }
    } finally {
      if (openingTask.current?.owner === owner) {
        openingTask.current = null;
        setCanReturn(false);
      }
    }
  }
  async function create() {
    returningToChooser.current = false;
    setOpening("Choosing a folder…");
    setLoadStage("picker");
    setLoading(true);
    try {
      const selection = await bridge.pick();
      if (!selection) return;
      setLoadStage("opening");
      setOpening("Finding saved workspaces for this folder…");
      const matches = value(
        await bridge.request({
          kind: "workspace_folder_matches",
          picker: selection.picker,
        }),
        "workspace_folder_matches",
      );
      if (matches.length === 1) {
        await switchWorkspace(matches[0].id);
        return;
      }
      if (matches.length > 1) {
        setPendingFolder({ ...selection, matches });
        return;
      }
      await openNewFolder(selection);
    } finally {
      if (!returningToChooser.current) setLoading(false);
    }
  }
  async function retryOpening() {
    returningToChooser.current = false;
    setOpening("Restoring your workspace…");
    setLoading(true);
    try {
      // A failed partial load must read the saved presentation again.
      context.current = null;
      loaded.current = false;
      await load(true);
      setStartupFailed(false);
    } finally {
      if (!returningToChooser.current) setLoading(false);
    }
  }
  async function chooseAnotherWorkspace() {
    if (returningToChooser.current) return;
    returningToChooser.current = true;
    setCanReturn(false);
    setOpening("Returning to workspace selection…");
    setLoadStage("opening");
    setLoading(true);
    try {
      const task = openingTask.current;
      if (task) {
        await bridge.cancel(task.owner);
        await task.promise.catch(() => undefined);
      }
      const saved = value(
        await bridge.request({ kind: "workspaces" }),
        "workspaces",
      );
      if (saved.active) {
        if (saved.active === context.current && loaded.current)
          await savePresentation();
        await bridge.request({
          kind: "close_workspace",
          workspace: saved.active,
        });
      }
      await load();
      setStartupFailed(false);
      setError("");
    } finally {
      returningToChooser.current = false;
      setLoading(false);
    }
  }
  async function manage() {
    if (bridge.openSettings) {
      settingsGuard.current?.showModal();
      try {
        await bridge.openSettings({
          workspace,
          worktree: entry?.id,
          theme: nav.theme,
          section: "workspaces",
        });
        await load();
      } finally {
        settingsGuard.current?.close();
      }
    } else setManageWorkspaces(true);
  }
  const {
    review: reviewSingleCommit,
    reviewDialog: commitDialog,
    reviewing: commitReviewing,
  } = useOperationReview(bridge, `${workspace ?? ""}:${entry?.id ?? ""}`);
  const [commitExecuting, setCommitExecuting] = useState(false);
  async function propose(
    request: WriteRequest,
    fileCount: number,
    owner?: symbol,
  ) {
    if (!workspace || !entry) return false;
    const revision = draftRevisions.current.get(entry.id) ?? 0;
    const generation = contextRevision.current;
    setWriteNotice(null);
    let response: Payload;
    if (request.kind === "commit") {
      try {
        const reviewed = await reviewSingleCommit(
          { kind: "propose", workspace, worktree: entry.id, request },
          {
            owner,
            onExecuting: () => setCommitExecuting(true),
          },
        );
        response = {
          kind: "executed",
          value: {
            result: reviewed?.outcome ?? {
              phase: "cancelled_before_publication",
              published: false,
            },
          },
        };
      } finally {
        setCommitExecuting(false);
      }
    } else {
      response = await bridge.request(
        { kind: "propose", workspace, worktree: entry.id, request },
        owner,
      );
    }
    const feedback = writeFeedback(response, request, fileCount);
    const result = response.kind === "executed" ? response.value.result : null;
    const oid =
      result &&
      typeof result === "object" &&
      "new_head" in result &&
      typeof result.new_head === "string"
        ? result.new_head
        : undefined;
    if (feedback.error) {
      if ("refreshReview" in feedback && feedback.refreshReview)
        throw new StaleCommitReviewError(feedback.message);
      throw new Error(feedback.message);
    }
    if (
      request.kind === "commit" &&
      feedback.completed &&
      context.current === workspace &&
      contextRevision.current === generation
    ) {
      if ((draftRevisions.current.get(entry.id) ?? 0) === revision)
        updateDraft(entry.id, "", workspace);
      setNav((current) =>
        updateTab(current, entry.id, { path: null, scroll: 0 }),
      );
    }
    setWriteNotice({
      tone: feedback.completed === true ? "success" : "cancelled",
      message: feedback.message,
      workspace,
      worktree: entry.id,
      commit:
        request.kind === "commit"
          ? {
              subject: request.message.split(/\r?\n/)[0],
              oid,
              completed: feedback.completed === true,
            }
          : undefined,
    });
    return feedback.completed === true;
  }
  async function historyList() {
    setWriteNotice(null);
    setShowOperations(true);
    setShowActivity(false);
    setShowBulk(false);
  }
  const visible = filtered(entries, nav.filter, attention, nav.sort);
  const overviewActive =
    !!workspace &&
    !showBulk &&
    !showActivity &&
    !showOperations &&
    !nav.active_tab;
  const selectedShown = visible.filter((entry) =>
    nav.selected.includes(entry.id),
  ).length;
  const checkingUpstreamCount = Object.values(checkingUpstreams).filter(
    (target) => target === workspace,
  ).length;
  const workspaceRefreshing =
    refreshingOverview || checking || discovering || checkingUpstreamCount > 0;
  const repositoryActive = !showOperations && !showActivity && !showBulk;
  const selectionNeedsAttention = nav.selected.length > 20 || nav.selected.some((id) =>
    !bulkReadiness(
      entries.find((entry) => entry.id === id),
      bulkComposer.configurations[id] ?? bulkDefaults,
      effectiveBulkMessage(id, nav.drafts[id] ?? "", bulkComposer),
      entries,
    ).ready
  );
  const hiddenSelected = nav.selected.length - selectedShown;
  function selectShown(selected: boolean) {
    const shown = new Set(visible.map((entry) => entry.id));
    setNav((current) => ({
      ...current,
      selected: selected
        ? [...new Set([...current.selected, ...shown])]
        : current.selected.filter((id) => !shown.has(id)),
    }));
  }
  function openActivityDay(day?: string) {
    const range = day ? activityDateRange(day, day) : null;
    setNav((current) => ({
      ...current,
      destination: "activity",
      activity: {
        mode: "timeline",
        worktree: null,
        author: "",
        reference: "",
        since: range?.since ?? null,
        until: range?.until ?? null,
      },
    }));
  }
  const counts = entries.reduce(
    (s, e) => ({
      dirty: s.dirty + Number(matchesAttention(e, "modified")),
      issues: s.issues + Number(matchesAttention(e, "issues")),
    }),
    { dirty: 0, issues: 0 },
  );
  const locationNeedsAttention = allEntries.some(
    (entry) => !entry.superseded_by && entry.availability !== "available",
  );
  const recoveryPanel = (mode: "attention" | "history") =>
    workspace &&
    !workspaceUnavailable && (
      <RepositoryIdentityRecovery
        mode={mode}
        onOpenParent={(entry) =>
          void act(async () => {
            if (!bridge.repositoryPathAction)
              throw new Error("Finder actions are unavailable in this build");
            await bridge.repositoryPathAction(
              { workspace, worktree: entry.id },
              "open_parent",
            );
          })
        }
        entries={allEntries}
        drafts={nav.drafts}
        busy={busy}
        onRescan={() =>
          act(async () => {
            await bridge.request({ kind: "scan", workspace });
            await inventory(workspace);
          })
        }
        onOpen={(replacement) => {
          setNav(openTab(nav, replacement));
          setShowOperations(false);
          setShowActivity(false);
          setShowBulk(false);
        }}
      />
    );
  const { review: reviewOverview, reviewDialog: overviewDialog } =
    useOperationReview(bridge, workspace ?? "");
  function configureAuthentication(entry: StoredWorktree) {
    if (!workspace) return;
    setAuthenticationTarget({ workspace, worktree: entry.id });
    setNav((current) =>
      updateTab(openTab(current, entry), entry.id, { view: "remotes" }),
    );
  }
  function reviewPull(entry: StoredWorktree) {
    if (!workspace) return;
    const ws = workspace;
    const target = entry.status?.upstreamTip;
    const note = (message: string, error = false) => {
      if (context.current === ws)
        setSyncAction({ workspace: ws, worktree: entry.id, message, error });
    };
    if (typeof target !== "string") {
      note(
        "Check the server again before reviewing this update. Use Refresh workspace.",
        true,
      );
      return;
    }
    void act(async () => {
      try {
        let expectedTarget = target;
        const tracking = entry.status?.tracking;
        if (tracking?.oid?.hex !== target) {
          note(
            "Preparing the downloaded updates for review… Your working files are unchanged.",
          );
          const comparison = value(
            await bridge.request({
              kind: "check_upstream",
              workspace: ws,
              worktree: entry.id,
            }),
            "upstream_comparison",
          );
          if (context.current !== ws) return;
          expectedTarget = comparison.upstream_tip;
          setNav((current) => ({
            ...current,
            upstream_checks: {
              ...current.upstream_checks,
              [entry.id]: {
                generation: entry.status!.generation,
                checked: comparison.observed_at_ms,
                error: null,
                comparison,
              },
            },
          }));
          const captures = async () =>
            value(
              await bridge.request({
                kind: "fetch_captures",
                workspace: ws,
                worktree: entry.id,
                offset: 0,
              }),
              "fetch_captures",
            ).items;
          const matches = (
            capture: Awaited<ReturnType<typeof captures>>[number],
          ) =>
            capture.phase === "complete" &&
            capture.artifact &&
            capture.plan.expected_oid.hex === expectedTarget &&
            `refs/remotes/${capture.plan.remote}/${capture.plan.reference.replace(/^refs\/heads\//, "")}` ===
              tracking?.reference;
          let captured = (await captures()).find(matches);
          if (!captured) {
            const observations = value(
              await bridge.request({
                kind: "remote_observations",
                workspace: ws,
                worktree: entry.id,
                offset: 0,
              }),
              "remote_observations",
            );
            const observation = observations.items.find(
              (item) =>
                item.phase === "complete" &&
                item.oid?.hex === expectedTarget &&
                `refs/remotes/${item.plan.remote}/${item.plan.reference.replace(/^refs\/heads\//, "")}` ===
                  tracking?.reference,
            );
            if (!observation)
              throw new Error(
                "The server check is no longer available. Refresh workspace and review again.",
              );
            note(
              "Step 1: review downloading the incoming commits. This does not change your branch or working files.",
            );
            const download = await reviewOverview({
              kind: "review_fetch_capture",
              workspace: ws,
              worktree: entry.id,
              observation: observation.plan.id,
            });
            if (!download || context.current !== ws) {
              note(
                "Update review cancelled. Your branch and working files were not changed.",
              );
              return;
            }
            captured = (await captures()).find(matches);
          }
          if (!captured)
            throw new Error(
              "The incoming commits could not be downloaded. Open Remotes to inspect the download result.",
            );
          note(
            "Review saving the downloaded commits locally. A separate pull review will follow before your branch or working files change.",
          );
          const imported = await reviewOverview({
            kind: "review_fetch_import",
            workspace: ws,
            worktree: entry.id,
            capture: captured.plan.id,
          });
          if (!imported || context.current !== ws) {
            note(
              "Update review cancelled. Your branch and working files were not changed.",
            );
            return;
          }
          const outcome = imported.outcome;
          if (
            !outcome ||
            typeof outcome !== "object" ||
            !("phase" in outcome) ||
            !["complete", "observed_target"].includes(String(outcome.phase))
          ) {
            throw new Error(
              "The downloaded commits were not saved successfully. Open Operation results before trying again.",
            );
          }
        }
        if (context.current !== ws) return;
        note("Preparing the fast-forward pull review…");
        const result = await reviewOverview({
          kind: "review_pull",
          workspace: ws,
          worktree: entry.id,
          expected_target: expectedTarget,
        });
        if (context.current !== ws) return;
        if (result) {
          note("Update finished. Checking the server again…");
          await load(true);
          setSyncAction(null);
        } else
          note(
            "Pull review cancelled. Your branch and working files were not changed.",
          );
      } catch (error) {
        note(error instanceof Error ? error.message : String(error), true);
      }
    });
  }
  const navigation = useBackNavigation(loaded.current ? workspace : null, nav, setNav, loading || closing || writeBusy);
  const pullDisabled = !writesEnabled || busy || writeBusy;
  return (
    <div
      className="shell"
      data-density={nav.density ?? "comfortable"}
      aria-busy={loading}
      inert={closing}
    >
      {overviewDialog}
      {commitDialog}
      {loading && (
        <div className="workspace-loading" role="status" aria-live="polite">
          <span className="workspace-spinner" aria-hidden="true" />
          <strong>{opening}</strong>
          <span>
            {loadStage === "picker"
              ? "Select a folder in the dialog to continue."
              : loadStage === "presentation"
                ? "Restoring your tabs, drafts, and workspace view."
                : "Your Git files are unchanged by opening a workspace."}
          </span>
          {canReturn && (
            <button onClick={() => void act(chooseAnotherWorkspace)}>
              Choose another workspace
            </button>
          )}
        </div>
      )}
      <dialog
        ref={settingsGuard}
        className="settings-owner-guard"
        aria-label="Settings is open"
        onCancel={(event) => event.preventDefault()}
      >
        <span className="sr-only">
          Close Settings to return to the workspace.
        </span>
      </dialog>
      {pendingFolder && (
        <dialog
          ref={matchDialog}
          onCancel={() => setPendingFolder(null)}
          className="workspace-chooser workspace-match"
          aria-labelledby="saved-folder-title"
        >
          <h2 id="saved-folder-title">This folder is already saved</h2>
          <p>
            Resume a saved workspace or create a separate definition with its
            own settings.
          </p>
          <div className="workspace-choice-list">
            {pendingFolder.matches.map((w) => (
              <button
                key={w.id}
                onClick={() => {
                  setPendingFolder(null);
                  void act(() => switchWorkspace(w.id));
                }}
              >
                <strong>Resume {w.name}</strong>
                <span>{pathText(w.display_root)}</span>
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              const selected = pendingFolder;
              setPendingFolder(null);
              void act(async () => {
                setLoading(true);
                try {
                  await openNewFolder(selected);
                } finally {
                  setLoading(false);
                }
              });
            }}
          >
            Create separate workspace
          </button>
          <button autoFocus onClick={() => setPendingFolder(null)}>
            Cancel
          </button>
        </dialog>
      )}
      {manageWorkspaces && (
        <AiSettings
          bridge={bridge}
          workspace={workspace}
          disabled={busy}
          standalone
          initialSection="workspaces"
          onWorkspacesChanged={load}
          onRequestClose={() => setManageWorkspaces(false)}
        />
      )}
      <header className="topbar" inert={loading}>
        <ApplicationBrand bridge={bridge} />
        <div className="workspace-switch">
          {workspace && <span>Workspace</span>}
          {workspace && (
            <WorkspaceChooser
              workspaces={workspaces}
              active={workspace}
              disabled={busy || writeBusy || loading}
              onChoose={(id) => act(() => switchWorkspace(id))}
              onOpen={() => act(create)}
              onManage={() => act(manage)}
            />
          )}
          {workspace && (
            <button
              onClick={() => void act(create)}
              disabled={busy || writeBusy}
            >
              Open folder…
            </button>
          )}
        </div>
        {bridge.openSettings ? (
          <SettingsLauncher
            disabled={busy || writeBusy}
            subscribe={subscribeSettings}
            open={async () => {
              await bridge.openSettings!({
                workspace,
                worktree: entry?.id,
                theme: nav.theme,
              });
              await load();
            }}
          />
        ) : (
          <AiSettings
            onWorkspacesChanged={load}
            bridge={bridge}
            workspace={workspace}
            worktree={entry?.id}
            disabled={busy || writeBusy}
            uiScale={uiScale}
            onUiScaleChange={
              bridge.setUiScale
                ? async (percent) => {
                    const applied = await bridge.setUiScale!(percent);
                    setUiScale(applied);
                  }
                : undefined
            }
            theme={nav.theme}
            onThemeChange={(theme) =>
              setNav((current) => ({ ...current, theme }))
            }
          />
        )}
        <ThemeToggle
          theme={nav.theme}
          onChange={(theme) => setNav((current) => ({ ...current, theme }))}
        />
      </header>
      <div inert={loading} hidden={!workspace}>
        <WorkspaceTabs
          backNavigation={navigation}
          nav={nav}
          entries={allEntries}
          onChange={setNav}
          overviewActive={
            !nav.active_tab && !showOperations && !showActivity && !showBulk
          }
          repositoryActive={!showOperations && !showActivity && !showBulk}
          onPathAction={(repository, action) =>
            void act(async () => {
              if (!bridge.repositoryPathAction)
                throw new Error(
                  "Repository path actions are unavailable in this build",
                );
              if (!workspace) throw new Error("Workspace is unavailable");
              await bridge.repositoryPathAction(
                { workspace, worktree: repository.id },
                action,
              );
            })
          }
          onSelect={(id) => {
            setNav((current) => ({ ...current, active_tab: id }));
            setShowOperations(false);
            setShowActivity(false);
            setShowBulk(false);
          }}
        />
      </div>
      <div className="body" inert={loading}>
        <aside
          id="workspace-sidebar"
          className="sidebar"
          hidden={nav.sidebar_collapsed || !workspace || startupFailed}
          style={{ width: nav.sidebar_width }}
        >
          <button
            className={overviewActive ? "nav-item chosen" : "nav-item"}
            aria-current={overviewActive ? "page" : undefined}
            onClick={() => {
              setNav({ ...nav, active_tab: null });
              setShowOperations(false);
              setShowActivity(false);
              setShowBulk(false);
            }}
          >
            ▦ Workspace Overview
          </button>
          <button
            aria-current={showOperations ? "page" : undefined}
            className={`nav-item ${showOperations ? "chosen" : ""}`}
            disabled={!workspace}
            onClick={() => void act(historyList)}
          >
            ◷ Operation results
          </button>
          <button
            aria-current={showActivity ? "page" : undefined}
            className={`nav-item ${showActivity ? "chosen" : ""}`}
            disabled={!workspace || busy}
            onClick={() => {
              setShowActivity(true);
              setShowBulk(false);
              setShowOperations(false);
            }}
          >
            Workspace Activity
          </button>
          <button
            aria-current={showBulk ? "page" : undefined}
            className={`nav-item ${showBulk ? "chosen" : ""}`}
            disabled={!workspace || busy}
            onClick={() => {
              setShowOperations(false);
              setShowActivity(false);
              setShowBulk(true);
            }}
          >
            Bulk Commit
          </button>
          <div className="sidebar-label">
            REPOSITORIES <span>{entries.length}</span>
          </div>
          <div className="repo-navigation">
            {filtered(entries, "", "all", nav.sort).map((e) => (
              <button
                aria-current={repositoryActive && nav.active_tab === e.id ? "page" : undefined}
                className={`repo-link ${repositoryActive && nav.active_tab === e.id ? "chosen" : ""}`}
                key={e.id}
                onClick={() => {
                  setNav(openTab(nav, e));
                  setShowOperations(false);
                  setShowActivity(false);
                  setShowBulk(false);
                }}
              >
                <span
                  className={`dot ${matchesAttention(e, "issues") ? "bad" : matchesAttention(e, "modified") ? "changed" : "clean"}`}
                />
                <span>{repoName(e)}</span>
                <small>{overviewStatus(e) ?? "Not checked"}</small>
              </button>
            ))}
          </div>
          {workspace && (
            <details className="workspace-settings" key={workspace}>
              <summary>Workspace settings</summary>
              <label>
                Name
                <input
                  key={workspace}
                  defaultValue={activeWorkspace?.name}
                  onBlur={(e) => {
                    if (e.target.value !== activeWorkspace?.name)
                      void act(async () => {
                        await bridge.request({
                          kind: "update",
                          workspace,
                          name: e.target.value,
                        });
                        await load();
                      });
                  }}
                />
              </label>
              <button
                disabled={busy || writeBusy}
                onClick={() =>
                  void act(async () => {
                    const picked = await bridge.pick();
                    if (picked) {
                      await bridge.request({
                        kind: "update",
                        workspace,
                        picker: picked.picker,
                      });
                      await load();
                    }
                  })
                }
              >
                Change root…
              </button>
              <label>
                Excluded directory names
                <input
                  defaultValue={activeWorkspace?.discovery.excluded_names.join(
                    ", ",
                  )}
                  onBlur={(e) =>
                    void act(async () => {
                      await bridge.request({
                        kind: "update",
                        workspace,
                        exclusions: {
                          excluded_names: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                          excluded_patterns:
                            activeWorkspace?.discovery.excluded_patterns ?? [],
                        },
                      });
                      await load();
                    })
                  }
                />
              </label>
              <button
                className="danger subtle"
                disabled={busy || writeBusy}
                onClick={() =>
                  void act(async () => {
                    await bridge.request({ kind: "remove", workspace });
                    await load();
                  })
                }
              >
                Remove saved definition
              </button>
              <p>Repository files are never deleted.</p>
            </details>
          )}
          {workspace && (
            <details
              ref={troubleshooting}
              className="workspace-troubleshooting"
            >
              <summary>Workspace troubleshooting</summary>
              <WorkspaceScanStatus
                scan={scan}
                busy={busy}
                onContinue={() =>
                  void act(async () => {
                    await bridge.request({
                      kind: "continue_scan",
                      workspace,
                    });
                    await inventory(workspace);
                  })
                }
              />
              {recoveryPanel("history")}
            </details>
          )}
        </aside>
        <div
          className="splitter"
          hidden={nav.sidebar_collapsed || !workspace || startupFailed}
          role="separator"
          tabIndex={0}
          aria-label="Sidebar width"
          aria-valuemin={180}
          aria-valuemax={420}
          aria-valuenow={nav.sidebar_width}
          aria-orientation="vertical"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              setNav({
                ...nav,
                sidebar_width: Math.round(
                  Math.max(180, Math.min(420, e.clientX)),
                ),
              });
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              e.currentTarget.releasePointerCapture(e.pointerId);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft")
              setNav({
                ...nav,
                sidebar_width: Math.max(
                  180,
                  Math.min(
                    420,
                    nav.sidebar_width + (e.key === "ArrowRight" ? 20 : -20),
                  ),
                ),
              });
          }}
        />
        <div className="workspace-column">
          {overviewActive &&
            workspaceRefreshing &&
            !loading &&
            !startupFailed && (
              <div
                role="status"
                className="workspace-update-notice warning-shine"
              >
                Updating workspace…
              </div>
            )}
          {locationNeedsAttention && recoveryPanel("attention")}
          {workspace &&
            !startupFailed &&
            !loading &&
            !showActivity &&
            !showBulk &&
            !showOperations &&
            !nav.active_tab && (
              <section
                className={`workspace-arrival${overviewActive ? " overview-heading" : ""}`}
                aria-label="Workspace status"
              >
                <div>
                  {overviewActive && <h1>Workspace Overview</h1>}
                  {activeWorkspace && (
                    <button
                      className="workspace-location repository-folder-link"
                      title="Open folder in Finder"
                      onClick={() =>
                        void act(async () => {
                          if (!bridge.repositoryPathAction)
                            throw new Error("Finder is unavailable");
                          await bridge.repositoryPathAction(
                            { workspace: activeWorkspace.id },
                            "open",
                          );
                        })
                      }
                    >
                      {pathText(activeWorkspace.display_root)}
                    </button>
                  )}
                  <p role="status" aria-live="polite" aria-atomic="true">
                    {(checking || discovering) && (
                      <span className="workspace-spinner" aria-hidden="true" />
                    )}
                    {checking || discovering
                      ? `Checking local repositories… ${scan?.progress ? `${scan.progress.inspected_repositories} inspected. ` : ""}Displayed information is being refreshed.`
                      : checkedWorkspace === workspace
                        ? scan?.complete
                          ? `${entries.length} repositories · Local check complete.`
                          : "Local check incomplete. Some locations could not be inspected."
                        : "Showing previously recorded repository information."}{" "}
                    {checkingUpstreamCount > 0
                      ? `Checking ${checkingUpstreamCount} upstream${checkingUpstreamCount === 1 ? "" : "s"}…`
                      : "Refresh workspace checks configured upstreams."}
                  </p>
                </div>
                {overviewActive && (
                  <button
                    disabled={busy || writeBusy}
                    onClick={() => {
                      setRefreshingOverview(true);
                      void act(async () => {
                        try {
                          await load(true);
                        } finally {
                          setRefreshingOverview(false);
                        }
                      });
                    }}
                  >
                    Refresh workspace
                  </button>
                )}
                {!checking &&
                  !discovering &&
                  (checkedWorkspace !== workspace || !scan?.complete) && (
                    <button
                      disabled={busy || writeBusy}
                      onClick={() => void act(() => load(true))}
                    >
                      Retry local check
                    </button>
                  )}
                {busy && (
                  <button
                    disabled={writeBusy}
                    onClick={() => void act(chooseAnotherWorkspace)}
                  >
                    Choose another workspace
                  </button>
                )}
                {overviewActive && (
                  <div
                    className="overview-summary"
                    aria-label="Repository summary filters"
                  >
                    <Metric
                      label="All repositories"
                      count={entries.length}
                      active={attention === "all"}
                      onSelect={() =>
                        setNav((current) => ({ ...current, attention: "all" }))
                      }
                    />
                    <Metric
                      label="With changes"
                      count={counts.dirty}
                      active={attention === "modified"}
                      onSelect={() =>
                        setNav((current) => ({
                          ...current,
                          attention: "modified",
                        }))
                      }
                    />
                    <Metric
                      label="Repository issues"
                      count={counts.issues}
                      active={attention === "issues"}
                      onSelect={() =>
                        setNav((current) => ({
                          ...current,
                          attention: "issues",
                        }))
                      }
                    />
                  </div>
                )}
              </section>
            )}
          <div className="workspace-page-header-dock" ref={setHeaderDock} />
          <main
            tabIndex={-1}
            className={`content${!workspace && !startupFailed ? " workspace-welcome-content" : ""}${workspace && nav.active_tab && !showBulk && !showActivity && !showOperations ? " repository-content" : ""}`}
          >
            {recoveryNotices.length > 0 && (
              <div className="recovery-alert" role="status">
                <strong>
                  Showing {recoveryNotices.length} recorded operation(s) needing
                  attention
                </strong>
                <span>
                  Inspection is read-only. Recovery never replays commits or
                  hooks.
                </span>
                <button
                  disabled={!workspace || busy}
                  onClick={() => void act(historyList)}
                >
                  Inspect operation results
                </button>
                {batchRecovery
                  .filter((notice) => notice.workspace_id === workspace)
                  .map((notice) => (
                    <button
                      key={notice.operation_id}
                      disabled={busy || writeBusy}
                      onClick={() =>
                        void act(async () => {
                          await bridge.request({
                            kind: "close_interrupted_push_batch",
                            workspace: notice.workspace_id,
                            id: notice.operation_id,
                          });
                          await load();
                        })
                      }
                    >
                      Close interrupted push queue · {notice.operation_id}
                    </button>
                  ))}
                {recoveryNotices
                  .filter((n) => n.workspace_id !== workspace)
                  .map((n) => (
                    <button
                      key={n.operation_id}
                      disabled={busy || writeBusy}
                      onClick={() =>
                        void act(() => switchWorkspace(n.workspace_id))
                      }
                    >
                      Open affected workspace ·{" "}
                      {workspaces.find((w) => w.id === n.workspace_id)?.name ??
                        n.workspace_id}
                    </button>
                  ))}
              </div>
            )}
            {writeNotice &&
              !showOperations &&
              writeNotice.workspace === workspace &&
              writeNotice.worktree === entry?.id && (
                <div
                  role="status"
                  className={`operation-feedback ${writeNotice.tone}`}
                >
                  <div>
                    <strong>{writeNotice.message}</strong>
                    {writeNotice.commit && (
                      <p>
                        {repoName(entry!)} · {writeNotice.commit.subject}
                        {writeNotice.commit.oid && (
                          <>
                            {" "}
                            · <code>{writeNotice.commit.oid.slice(0, 8)}</code>
                          </>
                        )}
                      </p>
                    )}
                    {writeNotice.commit?.completed && (
                      <button
                        onClick={() =>
                          setNav(
                            updateTab(nav, entry!.id, {
                              view: "history",
                              commit: writeNotice.commit!.oid ?? null,
                            }),
                          )
                        }
                      >
                        Open in History
                      </button>
                    )}
                    <button onClick={() => void historyList()}>
                      View Operation results
                    </button>
                  </div>
                  <button
                    aria-label="Dismiss result"
                    onClick={() => setWriteNotice(null)}
                  >
                    ×
                  </button>
                </div>
              )}
            {error && !startupFailed && (
              <div role="alert" className="error">
                <span>{error}</span>
                {entry && (
                  <button
                    onClick={() => {
                      setError("");
                      void historyList();
                    }}
                  >
                    View Operation results
                  </button>
                )}
                <button aria-label="Dismiss error" onClick={() => setError("")}>
                  ×
                </button>
              </div>
            )}
            {workspace &&
              !workspaceUnavailable &&
              scan &&
              !scan.complete &&
              !scanIsContinuing(scan) && (
                <div role="alert" className="error">
                  <span>
                    <strong>△ Discovery incomplete</strong>
                    {scan.issues.length > 0 &&
                      ` — ${scan.issues[0].error.message}`}
                  </span>
                  <button
                    onClick={() => {
                      setNav((current) => ({
                        ...current,
                        sidebar_collapsed: false,
                      }));
                      if (troubleshooting.current)
                        troubleshooting.current.open = true;
                    }}
                  >
                    Show scan details
                  </button>
                </div>
              )}
            {startupFailed ? (
              <section
                className="workspace-entry"
                aria-labelledby="workspace-entry-title"
              >
                <h1 id="workspace-entry-title">
                  {loadStage === "opening"
                    ? "Workspace could not be opened"
                    : loadStage === "workspaces"
                      ? "Workspace information could not be loaded"
                      : loadStage === "presentation"
                        ? "Your saved view could not be restored"
                        : "Repositories could not be checked"}
                </h1>
                <p>
                  Retry opening, open another folder, or return to your saved
                  workspaces.
                </p>
                <button
                  className="primary"
                  onClick={() => void act(retryOpening)}
                >
                  Retry opening
                </button>
                {attemptedWorkspace && (
                  <p className="workspace-location">
                    {attemptedWorkspace.name} · {attemptedWorkspace.path}
                  </p>
                )}
                <button onClick={() => void act(create)}>
                  Open another folder…
                </button>
                <button onClick={() => void act(chooseAnotherWorkspace)}>
                  Choose another workspace
                </button>
                <details>
                  <summary>Technical details</summary>
                  <p>{error}</p>
                </details>
              </section>
            ) : !workspace ? (
              <section
                className="workspace-welcome"
                aria-labelledby="workspace-entry-title"
              >
                <div className="workspace-welcome-hero">
                  <h1 id="workspace-entry-title">No workspace open</h1>
                  <p>Open a folder containing your Git repositories.</p>
                  <button className="primary" onClick={() => void act(create)}>
                    Open folder…
                  </button>
                </div>
                {workspaces.length > 0 && (
                  <section aria-labelledby="saved-workspaces-title">
                    <h2 id="saved-workspaces-title">Saved workspaces</h2>
                    <div className="workspace-choice-list workspace-resume-list">
                      {workspaces.map((w) => (
                        <button
                          key={w.id}
                          onClick={() => void act(() => switchWorkspace(w.id))}
                        >
                          <strong>{w.name}</strong>
                          <span>{pathText(w.display_root)}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </section>
            ) : workspaceUnavailable ? (
              <section
                className="workspace-entry"
                aria-labelledby="workspace-entry-title"
              >
                <h1 id="workspace-entry-title">Workspace folder unavailable</h1>
                <p>{activeWorkspace?.name}</p>
                <p className="path">
                  {activeWorkspace && pathText(activeWorkspace.display_root)}
                </p>
                <p>
                  Check that the folder or drive is available, then retry. You
                  can choose another workspace from the toolbar.
                </p>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await bridge.request({ kind: "scan", workspace });
                      await inventory(workspace);
                    })
                  }
                >
                  Retry workspace
                </button>
                <button disabled={busy} onClick={() => void act(manage)}>
                  Manage workspaces…
                </button>
                <button disabled={busy} onClick={() => void act(create)}>
                  Open another folder…
                </button>
                {workspaces.length > 1 && (
                  <div className="workspace-choice-list">
                    <h2>Other workspaces</h2>
                    {workspaces
                      .filter((w) => w.id !== workspace)
                      .map((w) => (
                        <button
                          key={w.id}
                          onClick={() => void act(() => switchWorkspace(w.id))}
                        >
                          <strong>{w.name}</strong>
                          <span>{pathText(w.display_root)}</span>
                        </button>
                      ))}
                  </div>
                )}
              </section>
            ) : showBulk && workspace ? (
              <BulkCommit
                headerDock={headerDock}
                reviewDock={bulkReviewDock}
                workspaceName={activeWorkspace?.name}
                onRefresh={async () => {
                  await bridge.request({ kind: "scan", workspace });
                  await inventory(workspace);
                }}
                onOpenChanges={(id) => {
                  const entry = entries.find((e) => e.id === id);
                  if (!entry) return;
                  pendingTabFocus.current = id;
                  setNav((current) => ({
                    ...updateTab(openTab(current, entry), id, {
                      view: "changes",
                    }),
                    destination: "repositories",
                  }));
                }}
                onRecovery={() => void historyList()}
                revision={resultsRevision}
                key={workspace}
                bridge={bridge}
                workspace={workspace}
                entries={entries}
                selected={nav.selected}
                drafts={nav.drafts}
                composer={bulkComposer}
                setComposer={setBulkComposer}
                setDraft={(id, text) => updateDraft(id, text, workspace)}
                setSelected={(ids) =>
                  setNav((current) => ({ ...current, selected: ids }))
                }
                enabled={writesEnabled}
                busy={busy || writeBusy}
                act={act}
              />
            ) : showActivity && workspace ? (
              <WorkspaceActivity
                headerDock={headerDock}
                key={JSON.stringify([workspace, navigation.activityRevision])}
                bridge={bridge}
                workspace={workspace}
                entries={entries}
                workspaceName={activeWorkspace?.name}
                hideZeroDays={nav.overview_hide_zero_days ?? false}
                onHideZeroDays={(hide) =>
                  setNav((current) => ({
                    ...current,
                    overview_hide_zero_days: hide,
                  }))
                }
                state={nav.activity}
                onStateChange={(activity) =>
                  setNav((current) => ({ ...current, activity }))
                }
                act={act}
                openCommit={(id, commit) => {
                  const e = entries.find((e) => e.id === id);
                  if (e) {
                    setNav(
                      updateTab(openTab(nav, e), id, {
                        view: "history",
                        commit,
                        parent: null,
                      }),
                    );
                    setShowActivity(false);
                    setShowBulk(false);
                  }
                }}
              />
            ) : showOperations ? (
              workspace && (
                <OperationHistory
                  headerDock={headerDock}
                  workspaceName={activeWorkspace?.name}
                  enabled={writesEnabled}
                  key={workspace}
                  bridge={bridge}
                  workspace={workspace}
                  entries={allEntries}
                  busy={busy}
                  act={act}
                  revision={resultsRevision}
                />
              )
            ) : !nav.active_tab ? (
              <>
                <WorkspacePageHeader target={headerDock}>
                  {(nav.filter || attention !== "all") && (
                    <div className="workspace-filter-status">
                      <span>
                        Filters active:{" "}
                        {[
                          nav.filter ? `Search “${nav.filter}”` : "",
                          attention !== "all"
                            ? attentionChoices.find(
                                (choice) => choice.value === attention,
                              )?.label
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <button
                        onClick={() =>
                          setNav((current) => ({
                            ...current,
                            filter: "",
                            attention: "all",
                          }))
                        }
                      >
                        Reset filters
                      </button>
                    </div>
                  )}
                  <div className="toolbar">
                    <div className="segmented" aria-label="Overview layout">
                      <button
                        aria-pressed={nav.layout === "table"}
                        className={nav.layout === "table" ? "active" : ""}
                        onClick={() => setNav({ ...nav, layout: "table" })}
                      >
                        Table
                      </button>
                      <button
                        aria-pressed={nav.layout === "tree"}
                        className={nav.layout === "tree" ? "active" : ""}
                        onClick={() => setNav({ ...nav, layout: "tree" })}
                      >
                        Tree
                      </button>
                    </div>
                    <label className="overview-search">
                      Search
                      <input
                        className="search"
                        aria-label="Filter repositories"
                        placeholder="Search repositories, paths, branches…"
                        value={nav.filter}
                        onChange={(e) =>
                          setNav({ ...nav, filter: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Filter
                      <select
                        aria-label="Repository attention filter"
                        value={attention}
                        onChange={(e) => {
                          const choice = attentionChoices.find(
                            (item) => item.value === e.target.value,
                          );
                          if (choice)
                            setNav({ ...nav, attention: choice.value });
                        }}
                      >
                        {attentionChoices.map((choice) => (
                          <option key={choice.value} value={choice.value}>
                            {choice.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Sort
                      <select
                        aria-label="Sort repositories"
                        value={nav.sort}
                        onChange={(e) => {
                          const choice = sortChoices.find(
                            (item) => item.value === e.target.value,
                          );
                          if (choice) setNav({ ...nav, sort: choice.value });
                        }}
                      >
                        {sortChoices
                          .filter((choice) => !choice.value.startsWith("trust"))
                          .map((choice) => (
                            <option key={choice.value} value={choice.value}>
                              {choice.label}
                            </option>
                          ))}
                      </select>
                    </label>
                    <details className="overview-options">
                      <summary>View options</summary>
                      <label>
                        Density
                        <select
                          aria-label="Overview density"
                          value={nav.density ?? "comfortable"}
                          onChange={(event) => {
                            const density = event.target.value;
                            if (
                              density === "comfortable" ||
                              density === "compact"
                            )
                              setNav({ ...nav, density });
                          }}
                        >
                          <option value="comfortable">Comfortable</option>
                          <option value="compact">Compact</option>
                        </select>
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={nav.overview_details ?? false}
                          onChange={(event) =>
                            setNav((current) => ({
                              ...current,
                              overview_details: event.target.checked,
                            }))
                          }
                        />
                        Show detailed columns
                      </label>
                    </details>
                  </div>
                  <div className="selection-bar">
                    <span role="status">
                      {visible.length} of {entries.length} repositories ·{" "}
                      {nav.selected.length} selected
                      {hiddenSelected > 0 &&
                        ` (${hiddenSelected} hidden by filters)`}
                    </span>

                    <button
                      className={nav.selected.length ? `primary ${selectionNeedsAttention ? "warning-shine" : "action-shine"}` : undefined}
                      title={selectionNeedsAttention ? "A selected repository needs attention in Bulk Commit." : undefined}
                      disabled={!nav.selected.length}
                      onClick={() =>
                        setNav((current) => ({
                          ...current,
                          destination: "bulk_commit",
                        }))
                      }
                    >
                      {nav.selected.length
                        ? `Review ${nav.selected.length} ${nav.selected.length === 1 ? "repository" : "repositories"}…`
                        : "Review bulk commit…"}
                    </button>
                    <button
                      disabled={!nav.selected.length}
                      onClick={() =>
                        setNav((current) => ({ ...current, selected: [] }))
                      }
                    >
                      Clear selection
                    </button>
                  </div>
                </WorkspacePageHeader>
                {visible.length === 0 ? (
                  <div className="empty">
                    <h2>
                      {discovering
                        ? "Looking for repositories…"
                        : entries.length
                          ? "No matching repositories"
                          : scan && !scan.complete
                            ? "Repository discovery is incomplete"
                            : "No repositories found"}
                    </h2>
                    <p>
                      {entries.length
                        ? "Clear the filters to see all repositories."
                        : discovering
                          ? "Repositories will appear as they are discovered."
                          : "Check the selected folder and its discovery settings, or rescan."}
                    </p>
                    {entries.length > 0 && (
                      <button
                        onClick={() =>
                          setNav((current) => ({
                            ...current,
                            filter: "",
                            attention: "all",
                          }))
                        }
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                ) : nav.layout === "table" ? (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">
                            <input
                              type="checkbox"
                              aria-label="Select shown repositories"
                              checked={
                                visible.length > 0 &&
                                selectedShown === visible.length
                              }
                              ref={(input) => {
                                if (input)
                                  input.indeterminate =
                                    selectedShown > 0 &&
                                    selectedShown < visible.length;
                              }}
                              onChange={(event) =>
                                selectShown(event.target.checked)
                              }
                            />
                          </th>
                          <OverviewHeader
                            column="path"
                            sort={nav.sort}
                            onSort={(sort) => setNav({ ...nav, sort })}
                          >
                            Repository / relative path
                          </OverviewHeader>
                          <OverviewHeader
                            column="branch"
                            sort={nav.sort}
                            onSort={(sort) => setNav({ ...nav, sort })}
                          >
                            Branch / HEAD
                          </OverviewHeader>
                          <th scope="col">Working tree</th>
                          {nav.overview_details && (
                            <>
                              {" "}
                              <OverviewHeader
                                column="staged"
                                sort={nav.sort}
                                onSort={(sort) => setNav({ ...nav, sort })}
                              >
                                Staged
                              </OverviewHeader>
                              <OverviewHeader
                                column="unstaged"
                                sort={nav.sort}
                                onSort={(sort) => setNav({ ...nav, sort })}
                              >
                                Unstaged
                              </OverviewHeader>
                              <OverviewHeader
                                column="untracked"
                                sort={nav.sort}
                                onSort={(sort) => setNav({ ...nav, sort })}
                              >
                                Untracked
                              </OverviewHeader>
                              <OverviewHeader
                                column="conflicts"
                                sort={nav.sort}
                                onSort={(sort) => setNav({ ...nav, sort })}
                              >
                                Conflicts
                              </OverviewHeader>
                            </>
                          )}
                          <OverviewHeader
                            column="last_commit"
                            sort={nav.sort}
                            onSort={(sort) => setNav({ ...nav, sort })}
                          >
                            Last commit
                          </OverviewHeader>
                          {nav.overview_details && (
                            <>
                              {" "}
                              <OverviewHeader
                                column="ahead"
                                sort={nav.sort}
                                onSort={(sort) => setNav({ ...nav, sort })}
                              >
                                Ahead
                              </OverviewHeader>
                              <OverviewHeader
                                column="behind"
                                sort={nav.sort}
                                onSort={(sort) => setNav({ ...nav, sort })}
                              >
                                Behind
                              </OverviewHeader>
                            </>
                          )}
                          <th scope="col">Sync</th>
                          {nav.overview_details && (
                            <>
                              {" "}
                              <OverviewHeader
                                column="status"
                                sort={nav.sort}
                                onSort={(sort) => setNav({ ...nav, sort })}
                              >
                                Status
                              </OverviewHeader>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map((e) => (
                          <tr key={e.id}>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Select ${relative(e, root)}`}
                                checked={nav.selected.includes(e.id)}
                                onChange={() =>
                                  setNav(toggleSelection(nav, e.id))
                                }
                              />
                            </td>
                            <td>
                              <button
                                className="repo-name"
                                onClick={() => setNav(openTab(nav, e))}
                              >
                                {repoName(e)}
                              </button>
                              {relative(e, root) !== repoName(e) && (
                                <small className="table-path">
                                  {relative(e, root)}
                                </small>
                              )}
                            </td>
                            <td>
                              <span className="branch">
                                ⑂{" "}
                                {e.status?.branch?.replace("refs/heads/", "") ??
                                  (e.status?.detached
                                    ? "Detached HEAD"
                                    : "Unavailable")}
                              </span>
                            </td>
                            <td>
                              <RepositoryWorkingState entry={e} />
                            </td>
                            {nav.overview_details && (
                              <>
                                {" "}
                                <td>{e.status?.counts.staged ?? "—"}</td>
                                <td>{e.status?.counts.unstaged ?? "—"}</td>
                                <td>{e.status?.counts.untracked ?? "—"}</td>
                                <td>{e.status?.counts.conflicted ?? "—"}</td>
                              </>
                            )}
                            <td>
                              <span
                                className="commit-subject"
                                title={
                                  e.status?.last_commit
                                    ? bytes(e.status.last_commit.message).split(
                                        "\n",
                                      )[0]
                                    : undefined
                                }
                              >
                                {e.status?.last_commit
                                  ? bytes(e.status.last_commit.message).split(
                                      "\n",
                                    )[0]
                                  : "—"}
                              </span>
                              {e.status?.last_commit && (
                                <small className="table-path">
                                  Committed{" "}
                                  {new Date(
                                    e.status.last_commit.committer_time * 1000,
                                  ).toLocaleDateString()}
                                </small>
                              )}
                              {nav.overview_details && (
                                <small className="table-path">
                                  {e.status
                                    ? `Observed ${new Date(e.status.observed_at_ms).toLocaleTimeString()}`
                                    : "Not observed"}
                                </small>
                              )}
                            </td>
                            {nav.overview_details && (
                              <>
                                {" "}
                                <td>{e.status?.tracking?.ahead ?? "—"}</td>
                                <td>{e.status?.tracking?.behind ?? "—"}</td>
                              </>
                            )}
                            <td>
                              <RepositoryRemoteStatus
                                onConfigureAuthentication={() =>
                                  configureAuthentication(e)
                                }
                                onPull={() => reviewPull(e)}
                                pullDisabled={pullDisabled}
                                snapshot={e.status}
                                compact
                              />
                            </td>
                            {nav.overview_details && (
                              <>
                                {" "}
                                <td>
                                  <span
                                    className={`badge ${e.availability !== "available" || e.issue || !e.status || e.status.counts.conflicted ? "warning" : e.status && e.status.counts.staged + e.status.counts.unstaged + e.status.counts.untracked > 0 ? "modified" : "success"}`}
                                  >
                                    {overviewStatus(e) ?? "Not observed"}
                                  </span>

                                  {e.issue && (
                                    <small className="issue">
                                      {e.issue.message}
                                    </small>
                                  )}
                                </td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="tree">
                    <label className="tree-select-shown">
                      <input
                        type="checkbox"
                        aria-label="Select shown repositories"
                        checked={
                          visible.length > 0 && selectedShown === visible.length
                        }
                        disabled={!visible.length}
                        ref={(input) => {
                          if (input)
                            input.indeterminate =
                              selectedShown > 0 &&
                              selectedShown < visible.length;
                        }}
                        onChange={(event) => selectShown(event.target.checked)}
                      />
                      Select shown
                    </label>
                    {buildTree(visible, root).map((node) => (
                      <Tree
                        key={node.key}
                        configureAuthentication={configureAuthentication}
                        pull={reviewPull}
                        pullDisabled={pullDisabled}
                        node={node}
                        selected={nav.selected}
                        collapsed={nav.collapsed ?? []}
                        collapse={(key, collapsed) =>
                          setNav((current) =>
                            collapseTree(current, key, collapsed),
                          )
                        }
                        open={(e) => setNav(openTab(nav, e))}
                        select={(id) => setNav(toggleSelection(nav, id))}
                      />
                    ))}
                  </div>
                )}
                {workspace && (
                  <OverviewActivity
                    key={workspace}
                    bridge={bridge}
                    workspace={workspace}
                    enabled={!loading && !busy && !writeBusy && !workspaceRefreshing}
                    revision={overviewRevision + resultsRevision}
                    hideZeroDays={nav.overview_hide_zero_days ?? false}
                    onHideZeroDays={(hide) =>
                      setNav((current) => ({
                        ...current,
                        overview_hide_zero_days: hide,
                      }))
                    }
                    collapsed={nav.overview_calendar_collapsed ?? false}
                    onCollapsed={(collapsed) =>
                      setNav((current) => ({
                        ...current,
                        overview_calendar_collapsed: collapsed,
                      }))
                    }
                    onOpenDay={openActivityDay}
                    onOpenActivity={() => openActivityDay()}
                  />
                )}
              </>
            ) : entry && tab && !entry.superseded_by ? (
              <Repository
                key={`${workspace}/${entry.id}`}
                bridge={bridge}
                workspace={workspace!}
                entry={entry}
                commitReviewing={commitReviewing}
                commitExecuting={commitExecuting}
                onConfigureAuthentication={() => configureAuthentication(entry)}
                openUpstreamAuthentication={
                  authenticationTarget?.worktree === entry.id &&
                  authenticationTarget.workspace === workspace
                }
                onClearAuthenticationTarget={() =>
                  setAuthenticationTarget(null)
                }
                onCheckUpstream={() =>
                  act(() => checkUpstreams(workspace!, entry.id))
                }
                onReviewPull={() => reviewPull(entry)}
                pullDisabled={pullDisabled}
                onWorktreeChange={(updated) => {
                  if (context.current === workspace)
                    setEntries((current) =>
                      current.map((item) =>
                        item.id === updated.id ? updated : item,
                      ),
                    );
                }}
                nav={nav}
                setNav={setNav}
                setDraft={(message) =>
                  updateDraft(entry.id, message, workspace)
                }
                beginDraftUpdate={() => beginDraftUpdate(entry.id, workspace)}
                act={act}
                busy={busy || writeBusy}
                propose={propose}
                resultsRevision={resultsRevision}
                writeEnabled={writesEnabled}
                onOperationResults={() => void historyList()}
                pushPlanning={
                  workspace ? (
                    <PushDependencyPlanner
                      enabled={writesEnabled}
                      activeBatch={
                        guidedPushBatch?.plan.workspace === workspace
                          ? guidedPushBatch
                          : null
                      }
                      onBatch={setGuidedPushBatch}
                      revision={resultsRevision}
                      key={`${workspace}:${resultsRevision}`}
                      bridge={bridge}
                      workspace={workspace}
                      entries={entries}
                      busy={busy}
                      act={act}
                    />
                  ) : null
                }
              />
            ) : (
              <div className="empty">
                <h1>Repository unavailable</h1>
                <p>
                  This tab and its draft are preserved. Review repository
                  identity recovery above or rescan; no other repository is
                  substituted.
                </p>
              </div>
            )}
          </main>
          {showBulk && (
            <div ref={setBulkReviewDock} className="bulk-review-dock" />
          )}
        </div>
      </div>
      {workspace ? (
        <footer inert={loading}>
          <span className="monitor">
            <span className="dot clean" />
            {monitor}
          </span>
          <span>
            {closing
              ? "Saving drafts and closing…"
              : busy
                ? checkingUpstreamCount
                  ? "Checking upstreams…"
                  : checking || discovering
                    ? "Checking local repositories…"
                    : "Working…"
                : writeBusy
                  ? "Git operation in progress"
                  : !writesEnabled
                    ? "Git operations unavailable in this build"
                    : "Local inspection · no automatic remote operations"}
          </span>
          <button
            onClick={() =>
              void act(async () => {
                await bridge.cancel();
                setWriteBusy(false);
              })
            }
            disabled={!busy && !writeBusy}
          >
            Cancel current operation
          </button>
          <span>{entries.length} repositories</span>
        </footer>
      ) : (
        <footer inert={loading}>No workspace open</footer>
      )}
    </div>
  );
}
function Metric({
  label,
  count,
  active,
  onSelect,
}: {
  label: string;
  count: number;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button className="summary-filter" aria-pressed={active} onClick={onSelect}>
      <strong>{count}</strong> {label}
    </button>
  );
}
function Tree({
  configureAuthentication,
  pull,
  pullDisabled,
  node,
  selected,
  collapsed,
  collapse,
  open,
  select,
}: {
  configureAuthentication: (entry: StoredWorktree) => void;
  pull: (entry: StoredWorktree) => void;
  pullDisabled: boolean;
  node: TreeNode;
  selected: string[];
  collapsed: readonly string[];
  collapse: (key: string, collapsed: boolean) => void;
  open: (e: StoredWorktree) => void;
  select: (id: string) => void;
}) {
  return (
    <div className="tree-node">
      {node.children.length ? (
        <details
          open={!collapsed.includes(node.key)}
          onToggle={(event) => {
            if (event.target === event.currentTarget)
              collapse(node.key, !event.currentTarget.open);
          }}
        >
          <summary>{node.label}</summary>
          {node.entry && (
            <div className="tree-repo">
              <input
                type="checkbox"
                aria-label={`Select ${node.label}`}
                checked={selected.includes(node.entry.id)}
                onChange={() => select(node.entry!.id)}
              />
              <button onClick={() => open(node.entry!)}>
                <RepositoryIcon /> {repoName(node.entry)}
              </button>
              <span className="branch">
                {node.entry.status?.branch?.replace("refs/heads/", "") ??
                  "Branch unavailable"}
              </span>
              <RepositoryWorkingState entry={node.entry} />
              <RepositoryRemoteStatus
                snapshot={node.entry.status}
                onConfigureAuthentication={() =>
                  configureAuthentication(node.entry!)
                }
                onPull={() => pull(node.entry!)}
                pullDisabled={pullDisabled}
                compact
              />
            </div>
          )}
          {node.children.map((n) => (
            <Tree
              key={n.key}
              configureAuthentication={configureAuthentication}
              pull={pull}
              pullDisabled={pullDisabled}
              node={n}
              selected={selected}
              collapsed={collapsed}
              collapse={collapse}
              open={open}
              select={select}
            />
          ))}
        </details>
      ) : node.entry ? (
        <div className="tree-repo">
          <input
            type="checkbox"
            aria-label={`Select ${node.label}`}
            checked={selected.includes(node.entry.id)}
            onChange={() => select(node.entry!.id)}
          />
          <button onClick={() => open(node.entry!)}>
            <RepositoryIcon /> {node.label}
          </button>
          <span className="branch">
            {node.entry.status?.branch?.replace("refs/heads/", "") ??
              "Branch unavailable"}
          </span>
          <RepositoryWorkingState entry={node.entry} />
          <RepositoryRemoteStatus
            snapshot={node.entry.status}
            onConfigureAuthentication={() =>
              configureAuthentication(node.entry!)
            }
            onPull={() => pull(node.entry!)}
            pullDisabled={pullDisabled}
            compact
          />
        </div>
      ) : (
        <span>{node.label}</span>
      )}
    </div>
  );
}
function Repository({
  onCheckUpstream,
  onConfigureAuthentication,
  openUpstreamAuthentication,
  onClearAuthenticationTarget,
  commitReviewing,
  commitExecuting,
  onReviewPull,
  pullDisabled,
  onWorktreeChange,
  bridge,
  workspace,
  entry,
  nav,
  setNav,
  setDraft,
  beginDraftUpdate,
  act,
  busy,
  propose,
  writeEnabled,
  resultsRevision,
  pushPlanning,
  onOperationResults,
}: {
  commitReviewing: boolean;
  commitExecuting: boolean;
  onConfigureAuthentication: () => void;
  openUpstreamAuthentication: boolean;
  onClearAuthenticationTarget: () => void;
  onCheckUpstream: () => Promise<void>;
  onReviewPull: () => void;
  pullDisabled: boolean;
  bridge: Bridge;
  workspace: string;
  entry: StoredWorktree;
  onWorktreeChange: (updated: StoredWorktree) => void;
  nav: DesktopState;
  setNav: Dispatch<SetStateAction<DesktopState>>;
  setDraft: (message: string) => void;
  beginDraftUpdate: () => (message: string) => boolean;
  act: (f: () => Promise<void>) => Promise<void>;
  busy: boolean;
  propose: (
    r: WriteRequest,
    fileCount: number,
    owner?: symbol,
  ) => Promise<boolean>;
  writeEnabled: boolean;
  resultsRevision: number;
  pushPlanning?: ReactNode;
  onOperationResults?: () => void;
}) {
  const tab = nav.tabs.find((t) => t.worktree === entry.id)!;
  const currentView = repositoryView(nav);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [reviewRefreshed, setReviewRefreshed] = useState(false);
  const [staleCommit, setStaleCommit] = useState<{
    request: Extract<WriteRequest, { kind: "commit" }>;
    count: number;
    message: string;
  } | null>(null);
  const [staging, setStaging] = useState<{
    kind: "stage" | "unstage";
    owner: symbol;
    count: number;
  } | null>(null);
  const [selection, setSelection] = useState(new Set<string>());
  const [selectionTransfer, setSelectionTransfer] = useState<{
    before: string;
    target: ContentSource;
    paths: Set<string>;
  } | null>(null);
  const [cancellingStage, setCancellingStage] = useState(false);
  const [patch, setPatch] = useState<Diff | null>(null);
  const [preview, setPreview] = useState("");
  const [policyOverride, setPolicy] = useState<"execute" | "bypass_all" | null>(
    null,
  );
  const policy = policyOverride ?? "execute";
  const [historyWidth, setHistoryWidth] = useState(68);
  const [signing, setSigning] = useState<"configured" | "unsigned">(
    "configured",
  );
  const area = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const panelId = useId();
  const [filesWidth, setFilesWidth] = useState(25);
  const [composerWidth, setComposerWidth] = useState(28);
  const [fileFilter, setFileFilter] = useState("");
  const [ignoreNotice, setIgnoreNotice] = useState("");
  const [ignoreReview, setIgnoreReview] = useState<{
    path: NativePath;
    generation: string;
    worktree: string;
  } | null>(null);
  const ignoreDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (ignoreReview?.worktree === entry.id) ignoreDialog.current?.showModal();
  }, [ignoreReview, entry.id]);
  const filenameInput = useRef<HTMLInputElement>(null);
  const [repositoryTask, setRepositoryTask] = useState<string | null>(null);
  const [taskOwner, setTaskOwner] = useState<symbol | null>(null);
  const [cancellingTask, setCancellingTask] = useState(false);
  const [inspectionLoading, setInspectionLoading] = useState(false);
  const [inspectionError, setInspectionError] = useState("");
  const [previewComplete, setPreviewComplete] = useState(true);
  const [viewingContents, setViewingContents] = useState(false);
  const [inspectionRevision, setInspectionRevision] = useState(0);
  const readGeneration = useRef(0);
  const invalidateRead = useCallback(() => {
    ++readGeneration.current;
  }, []);
  useEffect(() => {
    heading.current?.focus();
  }, [entry.id]);
  useEffect(() => {
    if (area.current) area.current.scrollTop = tab.scroll;
  }, [entry.id, tab.scroll]);
  const selectedPath = JSON.stringify(tab.path);
  const observedUntracked =
    entry.status?.changes.some(
      (c) => JSON.stringify(c.path) === selectedPath && c.index === "?",
    ) ?? false;
  const previewOnly =
    tab.source === "working_tree" &&
    (observedUntracked ||
      !entry.status?.changes.some(
        (change) => JSON.stringify(change.path) === selectedPath,
      ));
  const inspectionContext = JSON.stringify([
    currentView,
    currentView === "history"
      ? [tab.commit, tab.parent]
      : [tab.path, tab.source, observedUntracked, previewOnly],
  ]);
  const [inspectedContext, setInspectedContext] = useState(inspectionContext);
  // Discard the previous selection's content before rendering the new context.
  if (inspectedContext !== inspectionContext) {
    setInspectedContext(inspectionContext);
    setPatch(null);
    setPreview("");
  }
  useEffect(() => {
    if (currentView !== "changes" || !tab.path) return;
    let live = true;
    invalidateRead();
    const path = JSON.parse(selectedPath) as NativePath;
    void (async () => {
      if (!live) return;
      setInspectionLoading(true);
      setInspectionError("");
      setPatch(null);
      setPreview("");
      setViewingContents(false);
      try {
        const data = previewOnly
          ? await bridge.request({
              kind: "preview",
              workspace,
              worktree: entry.id,
              path,
            })
          : await bridge.request({
              kind: "diff",
              workspace,
              worktree: entry.id,
              mode: { kind: tab.source === "index" ? "staged" : "unstaged" },
              path,
            });
        if (!live) return;
        if (data.kind === "preview") {
          setPreview(
            data.value.binary
              ? "Binary file — text preview unavailable."
              : bytes(data.value.bytes),
          );
          setPreviewComplete(data.value.complete);
        } else setPatch(value(data, "diff"));
      } catch (error) {
        if (live) setInspectionError(String(error));
      } finally {
        if (live) setInspectionLoading(false);
      }
    })();
    return () => {
      live = false;
      invalidateRead();
    };
  }, [
    bridge,
    workspace,
    entry.id,
    currentView,
    tab.path,
    selectedPath,
    tab.source,
    previewOnly,
    inspectionRevision,
    invalidateRead,
  ]);
  function toggleInspection(path: NativePath, source: ContentSource) {
    const alreadyInspected =
      tab.path && pathKey(tab.path) === pathKey(path) && tab.source === source;
    if (alreadyInspected) {
      setInspectionLoading(false);
      setInspectionError("");
      setViewingContents(false);
    } else setInspectionRevision((revision) => revision + 1);
    setNav(
      updateTab(nav, entry.id, {
        path: alreadyInspected ? null : path,
        source,
        scroll: 0,
      }),
    );
  }
  async function showFileContents() {
    if (!tab.path) return;
    setViewingContents(true);
    const generation = ++readGeneration.current;
    setInspectionLoading(true);
    setInspectionError("");
    try {
      const p = value(
        await bridge.request({
          kind: "preview",
          workspace,
          worktree: entry.id,
          path: tab.path,
        }),
        "preview",
      );
      if (generation !== readGeneration.current) return;
      setPatch(null);
      setViewingContents(true);
      setPreview(
        p.binary ? "Binary file — text preview unavailable." : bytes(p.bytes),
      );
      setPreviewComplete(p.complete);
    } catch (error) {
      if (generation === readGeneration.current)
        setInspectionError(String(error));
    } finally {
      if (generation === readGeneration.current) setInspectionLoading(false);
    }
  }
  function ignoreFile(path: NativePath, generation?: string) {
    const owner = Symbol("ignore file");
    setTaskOwner(owner);
    setRepositoryTask("Updating .gitignore…");
    setIgnoreNotice("");
    void act(async () => {
      try {
        const updated = value(
          await bridge.request(
            {
              ...(generation !== undefined
                ? { kind: "ignore_tracked" as const, generation }
                : { kind: "ignore_untracked" as const }),
              workspace,
              worktree: entry.id,
              path,
            },
            owner,
          ),
          "refreshed",
        );
        onWorktreeChange(updated);
        if (tab.path && pathKey(tab.path) === pathKey(path))
          setNav(updateTab(nav, entry.id, { path: null, scroll: 0 }));
        setIgnoreNotice(
          generation !== undefined
            ? `Stopped tracking ${pathText(path)}. The file is ignored and remains on disk. Its removal is staged.`
            : `Added ${pathText(path)} to .gitignore. The file remains on disk.`,
        );
      } finally {
        setRepositoryTask(null);
        setTaskOwner(null);
        setCancellingTask(false);
      }
    });
  }
  function select(next: Set<string>) {
    setStaleCommit(null);
    setReviewRefreshed(false);
    setSelectionTransfer(null);
    setSelection(next);
  }
  const writeBlocked = busy || !writeEnabled;
  const changes = entry.status?.changes;
  const rows = useMemo(() => changeRows(changes ?? []), [changes]);
  const selectableRows = rows.filter((row) => !row.change.conflict);
  const checkedRows = selectableRows.filter((row) => selection.has(row.key));
  const stageSelection = actionSelection(checkedRows, "stage");
  const unstageSelection = actionSelection(checkedRows, "unstage");
  const commitSelection = actionSelection(checkedRows, "commit");
  const filteredRows = rows.filter((row) =>
    `${pathText(row.change.path)} ${row.original ? pathText(row.original) : ""}`
      .toLocaleLowerCase()
      .includes(fileFilter.trim().toLocaleLowerCase()),
  );
  const clean =
    !!entry.status && entry.availability === "available" && !rows.length;
  const overlapping = checkedRows.filter(
    (row) =>
      row.source === "index" &&
      checkedRows.some(
        (other) =>
          other.source === "working_tree" &&
          other.paths.some((path) =>
            row.paths.some((staged) => pathKey(path) === pathKey(staged)),
          ),
      ),
  );
  const someFilesSelected = checkedRows.length > 0;
  const allFilesSelected =
    someFilesSelected && checkedRows.length === selectableRows.length;

  const observedAt = entry.status?.observed_at_ms;
  const changeContext = useMemo(
    () => JSON.stringify([observedAt, changes]),
    [observedAt, changes],
  );
  const [selectedChangeContext, setSelectedChangeContext] =
    useState(changeContext);
  const transfer =
    selectionTransfer?.before !== changeContext ? selectionTransfer : null;
  if (selectedChangeContext !== changeContext || transfer) {
    setSelectedChangeContext(changeContext);
    const next = new Set<string>();
    for (const row of selectableRows) {
      // A rename can split into two rows or form from two rows after staging.
      if (
        transfer &&
        row.paths.every((path) => transfer.paths.has(pathKey(path)))
      ) {
        if (row.source === transfer.target) next.add(row.key);
      } else if (selection.has(row.key)) {
        next.add(row.key);
      }
    }
    setSelection(next);
    if (transfer) setSelectionTransfer(null);
  }
  async function changeStaging(
    kind: "stage" | "unstage",
    targetRows = checkedRows,
  ) {
    const { count, selected } = actionSelection(targetRows, kind);
    if (writeBlocked || staging || !count) return;
    const paths = selected.map((item) => item.path);
    setStaleCommit(null);
    const includedPaths = targetRows
      .filter((row) => selection.has(row.key))
      .flatMap((row) => row.paths);
    const owner = Symbol(kind);
    setStaging({ kind, count, owner });
    try {
      await act(async () => {
        if (await propose({ kind, paths, hooks: policy }, count, owner)) {
          setSelectionTransfer({
            before: changeContext,
            target: kind === "stage" ? "index" : "working_tree",
            paths: new Set(includedPaths.map(pathKey)),
          });
        }
      });
    } finally {
      setStaging(null);
      setCancellingStage(false);
    }
  }

  const draft = nav.drafts[entry.id] ?? "";
  const stagedIncluded = commitSelection.selected.filter(
    (item) => item.source === "index",
  ).length;
  const workingIncluded = commitSelection.selected.filter(
    (item) => item.source === "working_tree",
  ).length;
  const commitBlockedReason = !writeEnabled
    ? "Git operations are unavailable in this build."
    : busy
      ? "Wait for the current operation to finish."
      : !commitSelection.count
        ? clean
          ? "There are no changes to commit."
          : "Include the changes you want to commit."
        : !draft.trim()
          ? "Enter a commit message."
          : "";
  async function reviewCommit(
    request: Extract<WriteRequest, { kind: "commit" }>,
    count: number,
    refresh = false,
  ) {
    if (writeBlocked || !request.message.trim()) return;
    const owner = Symbol("commit");
    setTaskOwner(owner);
    setStaleCommit(null);
    setRepositoryTask(
      refresh ? "Refreshing repository…" : "Processing commit…",
    );
    await act(async () => {
      try {
        if (refresh) {
          const updated = value(
            await bridge.request(
              { kind: "refresh", workspace, worktree: entry.id },
              owner,
            ),
            "refreshed",
          );
          onWorktreeChange(updated);
          if (updated.availability !== "available" || !updated.status)
            throw new Error(
              "Repository status is unavailable. No commit was created. Refresh the repository before reviewing again.",
            );
          const keyOf = (item: { path: NativePath; source: ContentSource }) =>
            JSON.stringify([item.source, pathKey(item.path)]);
          const expected = new Set(request.selected.map(keyOf));
          const eligibleRows = changeRows(updated.status.changes).filter(
            (row) =>
              row.paths.every((path) =>
                expected.has(keyOf({ path, source: row.source })),
              ),
          );
          const fresh = actionSelection(eligibleRows, "commit");
          const actual = new Set(fresh.selected.map(keyOf));
          if (
            !actual.size ||
            actual.size !== expected.size ||
            [...expected].some((key) => !actual.has(key))
          )
            throw new Error(
              "The selected files or their staged/working versions are no longer available to commit. No commit was created. Check the refreshed file list and choose the files to review again.",
            );
          setSelection(new Set(eligibleRows.map((row) => row.key)));
          setSelectionTransfer(null);
          const first = fresh.selected[0];
          setNav((current) =>
            updateTab(current, entry.id, {
              path: first.path,
              source: first.source,
              scroll: 0,
            }),
          );
          setInspectionRevision((current) => current + 1);
          setReviewRefreshed(true);
          return;
        }
        const completed = await propose(request, count, owner);
        if (completed) {
          setSelection(new Set());
          setSelectionTransfer(null);
          setInspectionLoading(false);
          setInspectionError("");
          setViewingContents(false);
        }
      } catch (error) {
        if (error instanceof StaleCommitReviewError)
          setStaleCommit({ request, count, message: error.message });
        else throw error;
      } finally {
        setRepositoryTask(null);
        setTaskOwner(null);
        setCancellingTask(false);
      }
    });
  }
  const views = ["changes", "history", "remotes"] as const;
  return (
    <section className="repository">
      {reviewRefreshed && (
        <div role="status" className="operation-feedback">
          <p>
            Repository refreshed. Inspect the updated file contents, then choose
            Review commit… to continue. No commit has been created.
          </p>
          <button
            aria-label="Dismiss refreshed review notice"
            onClick={() => setReviewRefreshed(false)}
          >
            ×
          </button>
        </div>
      )}
      {staleCommit && (
        <div role="alert" className="error stale-commit-review">
          <div>
            <strong>File changed since review</strong>
            <p>{staleCommit.message}</p>
            {staleCommit.request.selected.some(
              ({ path }) => pathText(path).split("/").at(-1) === ".DS_Store",
            ) && <p>Finder can update .DS_Store automatically.</p>}
          </div>
          <button
            disabled={writeBlocked || !draft.trim()}
            onClick={() =>
              void reviewCommit(
                {
                  ...staleCommit.request,
                  message: draft,
                  hooks: policy,
                  signing,
                },
                staleCommit.count,
                true,
              )
            }
          >
            Refresh and review again
          </button>
          <button
            onClick={() => {
              setStaleCommit(null);
              onOperationResults?.();
            }}
          >
            View Operation results
          </button>
          <button
            aria-label="Dismiss stale commit error"
            onClick={() => setStaleCommit(null)}
          >
            ×
          </button>
        </div>
      )}
      <RefreshingOverlay
        open={!commitReviewing && (!!repositoryTask || !!staging)}
        label="Repository operation"
        message={
          (commitExecuting ? "Committing selected changes…" : repositoryTask) ??
          (cancellingStage
            ? "Cancelling…"
            : staging?.kind === "stage"
              ? `Staging ${staging.count} ${staging.count === 1 ? "file" : "files"}…`
              : `Unstaging ${staging?.count ?? 0} ${staging?.count === 1 ? "file" : "files"}…`)
        }
      >
        {taskOwner && (
          <button
            disabled={cancellingTask}
            onClick={() => {
              setCancellingTask(true);
              void act(async () => {
                try {
                  await bridge.cancel(taskOwner);
                } catch (error) {
                  setCancellingTask(false);
                  throw error;
                }
              });
            }}
          >
            {cancellingTask ? "Cancelling…" : "Cancel operation"}
          </button>
        )}
        {staging && (
          <button
            disabled={cancellingStage}
            onClick={() => {
              setCancellingStage(true);
              void act(async () => {
                try {
                  await bridge.cancel(staging.owner);
                } catch (error) {
                  setCancellingStage(false);
                  throw error;
                }
              });
            }}
          >
            {cancellingStage ? "Cancelling…" : "Cancel"}
          </button>
        )}
      </RefreshingOverlay>
      <div className="page-title">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            {repoName(entry)}{" "}
            <span className="badge modified">
              {entry.status?.branch?.replace("refs/heads/", "") ??
                (entry.status?.detached
                  ? "Detached HEAD"
                  : entry.status?.unborn
                    ? "No commits yet"
                    : "Branch unavailable")}
            </span>
          </h1>
          <button
            className="path repository-folder-link"
            title="Open folder in Finder"
            onClick={() =>
              void act(async () => {
                if (!bridge.repositoryPathAction)
                  throw new Error("Finder is unavailable");
                await bridge.repositoryPathAction(
                  { workspace, worktree: entry.id },
                  "open",
                );
              })
            }
          >
            {pathText(entry.metadata.root)}
          </button>
        </div>
        <button
          disabled={busy || !!repositoryTask}
          onClick={() => {
            const owner = Symbol("repository refresh");
            setTaskOwner(owner);
            setRepositoryTask("Refreshing…");
            void act(async () => {
              try {
                await bridge.request(
                  {
                    kind: "refresh",
                    workspace,
                    worktree: entry.id,
                  },
                  owner,
                );
                setHistoryRefresh((current) => current + 1);
                setInspectionRevision((current) => current + 1);
              } finally {
                setRepositoryTask(null);
                setTaskOwner(null);
                setCancellingTask(false);
              }
            });
          }}
        >
          Refresh repository
        </button>
      </div>
      {ignoreReview?.worktree === entry.id && (
        <dialog
          ref={ignoreDialog}
          aria-labelledby={panelId + "-ignore-title"}
          onCancel={() => setIgnoreReview(null)}
        >
          <h2 id={panelId + "-ignore-title"}>Ignore tracked file?</h2>
          <p>
            Stop tracking <strong>{pathText(ignoreReview.path)}</strong>? Your
            copy stays on disk.
          </p>
          <p>
            Commit Command will add an ignore rule if needed and stage the
            file’s removal from the repository. You can review that removal
            before committing.
          </p>
          <div className="ignore-review-actions">
            <button autoFocus onClick={() => setIgnoreReview(null)}>
              Cancel
            </button>
            <button
              disabled={writeBlocked}
              onClick={() => {
                setIgnoreReview(null);
                ignoreFile(ignoreReview.path, ignoreReview.generation);
              }}
            >
              Stop tracking and ignore
            </button>
          </div>
        </dialog>
      )}
      {entry.status?.tracking && (
        <section
          className="repository-sync"
          aria-label="Repository sync status"
        >
          <RepositoryRemoteStatus
            context={<UpstreamContext bridge={bridge} workspace={workspace} worktree={entry.id} snapshot={entry.status} />}
            snapshot={entry.status}
            onConfigureAuthentication={onConfigureAuthentication}
            onPull={onReviewPull}
            pullDisabled={pullDisabled}
            expanded
          />
        </section>
      )}
      <div
        className="repository-tabs"
        role="tablist"
        aria-label="Repository views"
        onKeyDown={(event) => {
          const delta =
            event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (!delta && event.key !== "Home" && event.key !== "End") return;
          event.preventDefault();
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? 2
                : (views.findIndex((view) => view === currentView) +
                    delta +
                    views.length) %
                  views.length;
          setNav(updateTab(nav, entry.id, { view: views[next] }));
          event.currentTarget
            .querySelectorAll<HTMLButtonElement>('[role="tab"]')
            [next]?.focus();
        }}
      >
        <button
          role="tab"
          id={`${panelId}-changes`}
          aria-controls={panelId}
          aria-selected={currentView === "changes"}
          tabIndex={currentView === "changes" ? 0 : -1}
          className={currentView === "changes" ? "active" : ""}
          onClick={() => setNav(updateTab(nav, entry.id, { view: "changes" }))}
        >
          Changes <span>{changes?.length ?? 0}</span>
        </button>
        <button
          role="tab"
          id={`${panelId}-history`}
          aria-controls={panelId}
          aria-selected={currentView === "history"}
          tabIndex={currentView === "history" ? 0 : -1}
          className={currentView === "history" ? "active" : ""}
          onClick={() => setNav(updateTab(nav, entry.id, { view: "history" }))}
        >
          History
        </button>
        <button
          role="tab"
          id={`${panelId}-remotes`}
          aria-controls={panelId}
          aria-selected={currentView === "remotes"}
          tabIndex={currentView === "remotes" ? 0 : -1}
          className={currentView === "remotes" ? "active" : ""}
          onClick={() => setNav(updateTab(nav, entry.id, { view: "remotes" }))}
        >
          Remotes
        </button>
      </div>
      {entry.issue && (
        <p role="alert" className="error">
          {entry.issue.message}
        </p>
      )}
      <div
        className="repository-panel"
        role="tabpanel"
        id={panelId}
        aria-labelledby={`${panelId}-${currentView}`}
      >
        {currentView === "remotes" ? (
          <RemoteInspector
            onCheckUpstream={onCheckUpstream}
            openUpstreamAuthentication={openUpstreamAuthentication}
            onClearAuthenticationTarget={onClearAuthenticationTarget}
            revision={resultsRevision}
            snapshot={entry.status}
            onOperationResults={onOperationResults}
            bridge={bridge}
            workspace={workspace}
            worktree={entry.id}
            busy={busy}
            act={act}
            enabled={writeEnabled}
            pushPlanning={pushPlanning}
          />
        ) : currentView === "changes" ? (
          <div
            className="changes-grid"
            style={
              {
                "--files-width": `${filesWidth}%`,
                "--composer-width": `${composerWidth}%`,
              } as CSSProperties
            }
          >
            <div className="files">
              <div className="section-title">
                <h2>Changed files</h2>
                <span>
                  {commitSelection.count}{" "}
                  {commitSelection.count === 1 ? "file" : "files"} included
                </span>
              </div>
              {ignoreNotice && (
                <p className="file-ignore-notice" role="status">
                  {ignoreNotice}
                </p>
              )}
              {clean ? (
                <div className="changes-clean" role="status">
                  <strong>Working tree clean</strong>
                  <p>There are no local changes to commit.</p>
                </div>
              ) : (
                <>
                  <div className="changes-file-filter">
                    <label htmlFor={`${panelId}-files`}>
                      Find a changed file
                    </label>
                    <div className="search-with-clear">
                      <input
                        id={`${panelId}-files`}
                        ref={filenameInput}
                        type="search"
                        autoComplete="off"
                        spellCheck={false}
                        value={fileFilter}
                        onChange={(event) => setFileFilter(event.target.value)}
                      />
                      <button
                        aria-label="Clear filename filter"
                        disabled={!fileFilter}
                        onClick={() => {
                          setFileFilter("");
                          filenameInput.current?.focus();
                        }}
                      >
                        ×
                      </button>
                    </div>
                    <p role="status">
                      {filteredRows.length} of {rows.length} file versions shown
                      ·{" "}
                      {
                        checkedRows.filter((row) => !filteredRows.includes(row))
                          .length
                      }{" "}
                      included versions hidden
                    </p>
                  </div>
                  <div className="file-inclusion-actions">
                    <button
                      disabled={busy || !someFilesSelected}
                      onClick={() => select(new Set())}
                    >
                      Clear inclusion
                    </button>
                    <label className="file-selection-toggle">
                      <input
                        type="checkbox"
                        aria-label="Include all changed files"
                        disabled={busy || !selectableRows.length}
                        checked={allFilesSelected}
                        ref={(input) => {
                          if (input)
                            input.indeterminate =
                              someFilesSelected && !allFilesSelected;
                        }}
                        onChange={() =>
                          select(
                            new Set(
                              allFilesSelected
                                ? []
                                : selectableRows.map((row) => row.key),
                            ),
                          )
                        }
                      />
                      Include all changed files
                    </label>
                  </div>
                  <p className="file-selection-help">
                    Check boxes to include changes in the commit. Click a
                    filename to inspect it. Group actions use the included
                    versions; each row also has its own Stage or Unstage button.
                  </p>
                  {!!entry.status?.counts.conflicted && (
                    <p className="changes-conflict" role="status">
                      {entry.status.counts.conflicted} conflicted files. Resolve
                      conflicts in your editor, then refresh. Conflicted files
                      cannot be included.
                    </p>
                  )}
                </>
              )}
              <div
                className="file-list"
                tabIndex={0}
                aria-label="Changed file list"
              >
                {!clean &&
                  (["index", "working_tree"] as const).map((source) => (
                    <details className="file-group" key={source} open>
                      <summary>
                        {source === "index"
                          ? "Staged changes"
                          : "Unstaged changes and new files"}{" "}
                        ({rows.filter((row) => row.source === source).length})
                      </summary>
                      <button
                        aria-busy={
                          staging?.kind ===
                          (source === "index" ? "unstage" : "stage")
                        }
                        className="group-stage-action"
                        disabled={
                          writeBlocked ||
                          !(source === "index"
                            ? unstageSelection.count
                            : stageSelection.count)
                        }
                        onClick={() =>
                          void changeStaging(
                            source === "index" ? "unstage" : "stage",
                          )
                        }
                      >
                        {staging?.kind ===
                        (source === "index" ? "unstage" : "stage")
                          ? source === "index"
                            ? "Unstaging…"
                            : "Staging…"
                          : source === "index"
                            ? `Unstage selected (${unstageSelection.count})`
                            : `Stage selected (${stageSelection.count})`}
                      </button>
                      {!rows.some((row) => row.source === source) && (
                        <p className="muted file-group-empty">
                          {source === "index"
                            ? "No staged changes."
                            : "No unstaged changes or new files."}
                        </p>
                      )}
                      {filteredRows
                        .filter((row) => row.source === source)
                        .map(({ change: c, key, original }) => (
                          <div
                            className={`file-row${tab.path && pathKey(tab.path) === pathKey(c.path) && tab.source === source ? " inspected" : ""}`}
                            key={key}
                          >
                            <input
                              type="checkbox"
                              aria-label={`Include ${pathText(c.path)} from ${source === "index" ? "staged changes" : "unstaged changes"}`}
                              disabled={c.conflict || busy}
                              title={
                                c.conflict
                                  ? "Resolve this conflict before including the file."
                                  : undefined
                              }
                              checked={!c.conflict && selection.has(key)}
                              onChange={() => {
                                const next = new Set(selection);
                                if (next.has(key)) next.delete(key);
                                else next.add(key);
                                select(next);
                              }}
                            />
                            <button
                              className="file-inspect"
                              aria-current={
                                tab.path &&
                                pathKey(tab.path) === pathKey(c.path) &&
                                tab.source === source
                                  ? "true"
                                  : undefined
                              }
                              onKeyDown={(event) => {
                                if (
                                  ![
                                    "ArrowDown",
                                    "ArrowUp",
                                    "Home",
                                    "End",
                                  ].includes(event.key)
                                )
                                  return;
                                event.preventDefault();
                                const buttons = [
                                  ...(event.currentTarget
                                    .closest(".file-list")
                                    ?.querySelectorAll<HTMLButtonElement>(
                                      ".file-inspect",
                                    ) ?? []),
                                ];
                                const index = buttons.indexOf(
                                  event.currentTarget,
                                );
                                const next =
                                  event.key === "Home"
                                    ? 0
                                    : event.key === "End"
                                      ? buttons.length - 1
                                      : Math.max(
                                          0,
                                          Math.min(
                                            buttons.length - 1,
                                            index +
                                              (event.key === "ArrowDown"
                                                ? 1
                                                : -1),
                                          ),
                                        );
                                if (next !== index) {
                                  buttons[next]?.focus();
                                  buttons[next]?.click();
                                }
                              }}
                              onClick={() => {
                                toggleInspection(c.path, source);
                              }}
                            >
                              {original && `${pathText(original)} → `}
                              {pathText(c.path)}
                            </button>
                            <FileStatus change={c} source={source} />
                            <button
                              className="file-stage-action"
                              aria-label={`${source === "index" ? "Unstage" : "Stage"} ${pathText(c.path)}`}
                              title={
                                source === "index"
                                  ? "Unstage this file; keep its local contents"
                                  : "Stage only this file"
                              }
                              disabled={writeBlocked || !!staging || c.conflict}
                              onClick={() =>
                                void changeStaging(
                                  source === "index" ? "unstage" : "stage",
                                  rows.filter((row) => row.key === key),
                                )
                              }
                            >
                              {source === "index" ? "Unstage" : "Stage"}
                            </button>
                            {source === "working_tree" &&
                              c.index === "?" &&
                              !c.conflict && (
                                <button
                                  className="file-ignore"
                                  disabled={writeBlocked}
                                  aria-label={`Add ${pathText(c.path)} to .gitignore`}
                                  title="Add this exact path to .gitignore"
                                  onClick={() => ignoreFile(c.path)}
                                >
                                  Ignore
                                </button>
                              )}
                            {!c.conflict &&
                              [".", "M"].includes(c.index) &&
                              [".", "M"].includes(c.worktree) &&
                              c.index_mode.startsWith("100") &&
                              c.worktree_mode.startsWith("100") &&
                              pathText(c.path).split("/").pop() !==
                                ".gitignore" &&
                              (source === "working_tree" ||
                                c.worktree === ".") &&
                              entry.status && (
                                <button
                                  className="file-ignore"
                                  disabled={writeBlocked}
                                  aria-label={`Ignore tracked file ${pathText(c.path)}`}
                                  onClick={() =>
                                    setIgnoreReview({
                                      path: c.path,
                                      generation: entry.status!.generation,
                                      worktree: entry.id,
                                    })
                                  }
                                >
                                  Ignore
                                </button>
                              )}
                          </div>
                        ))}
                    </details>
                  ))}
                {!clean && rows.length > 0 && !filteredRows.length && (
                  <p className="file-group-empty" role="status">
                    No matching files. Clear the filename filter to show all
                    changes.
                  </p>
                )}
                {!clean && !changes?.length && (
                  <p className="clean-repository" role="status">
                    {entry.status && entry.availability === "available"
                      ? "Working tree clean. There are no local changes to commit."
                      : "Repository status is unavailable. Refresh the repository to try again."}
                  </p>
                )}
                <IgnoredFiles
                  bridge={bridge}
                  workspace={workspace}
                  worktree={entry.id}
                  revision={entry.status?.observed_at_ms ?? 0}
                  busy={busy}
                  writeEnabled={writeEnabled}
                  act={act}
                  inspectedPath={
                    tab.source === "working_tree" ? (tab.path ?? null) : null
                  }
                  onInspect={(path) => toggleInspection(path, "working_tree")}
                  onChanged={(updated) => {
                    setIgnoreNotice("");
                    onWorktreeChange(updated);
                    if (
                      tab.path &&
                      !updated.status?.changes.some(
                        (change) => pathKey(change.path) === pathKey(tab.path!),
                      )
                    )
                      setNav(
                        updateTab(nav, entry.id, { path: null, scroll: 0 }),
                      );
                  }}
                />
              </div>
            </div>
            <RepositoryPaneDivider
              label="File list width"
              value={filesWidth}
              onChange={setFilesWidth}
            />
            <div className="diff-panel">
              {tab.path && (
                <div className="section-title">
                  <div className="file-preview-title">
                    <h2>{pathText(tab.path)}</h2>
                    {tab.path && (
                      <CopyFileName
                        key={pathText(tab.path)}
                        name={pathText(tab.path)}
                      />
                    )}
                  </div>
                  {tab.path && (
                    <span className="badge">
                      {viewingContents || (previewOnly && !observedUntracked)
                        ? "Working file contents"
                        : observedUntracked
                          ? "New file contents"
                          : tab.source === "index"
                            ? "Staged changes"
                            : "Unstaged changes"}
                    </span>
                  )}
                </div>
              )}
              {tab.path && (
                <div
                  className="diff-view-controls"
                  role="group"
                  aria-label="File inspection view"
                >
                  <button
                    aria-pressed={!viewingContents}
                    aria-disabled={inspectionLoading}
                    onClick={() => {
                      if (viewingContents && !inspectionLoading) {
                        setViewingContents(false);
                        setInspectionRevision((current) => current + 1);
                      }
                    }}
                  >
                    View changes
                  </button>
                  <button
                    aria-pressed={viewingContents}
                    aria-disabled={inspectionLoading}
                    onClick={() => {
                      if (!viewingContents && !inspectionLoading)
                        void showFileContents();
                    }}
                  >
                    View file contents
                  </button>
                </div>
              )}
              <div
                className="patch"
                aria-busy={!!tab.path && inspectionLoading}
                tabIndex={0}
                aria-label="File changes and contents"
                ref={area}
                onScroll={(e) => {
                  if (Math.abs(e.currentTarget.scrollTop - tab.scroll) > 100)
                    setNav(
                      updateTab(nav, entry.id, {
                        scroll: e.currentTarget.scrollTop,
                      }),
                    );
                }}
              >
                {!tab.path ? (
                  <div className="empty muted" role="status">
                    No file selected
                  </div>
                ) : inspectionLoading ? (
                  <WorkingStatus label="Loading file changes…" />
                ) : inspectionError ? (
                  <div role="alert">
                    <p>File could not be inspected.</p>
                    <p>{inspectionError}</p>
                    <button
                      onClick={() => {
                        if (viewingContents) void showFileContents();
                        else setInspectionRevision((revision) => revision + 1);
                      }}
                    >
                      Retry file inspection
                    </button>
                  </div>
                ) : patch ? (
                  <>
                    <UnifiedDiff patch={bytes(patch.patch)} />
                    {!patch.complete && (
                      <p role="status">
                        This diff is incomplete. Refresh the repository to try
                        again.
                      </p>
                    )}
                  </>
                ) : preview ? (
                  <>
                    <pre>{preview}</pre>
                    {!previewComplete && (
                      <p role="status">Showing a partial file preview.</p>
                    )}
                  </>
                ) : (
                  <div className="empty">
                    <p>No text changes to display.</p>
                  </div>
                )}
              </div>
            </div>
            <RepositoryPaneDivider
              label="Commit panel width"
              value={composerWidth}
              onChange={setComposerWidth}
              fromRight
            />
            <aside className="composer">
              <div className="section-title">
                <h2>Commit changes</h2>
              </div>
              <div className="composer-content">
                <CommitMessageEditor
                  resizeScope={`${workspace}/${entry.id}`}
                  actions={
                    <AiCommitFill
                      buttonLabel="AI Assist"
                      key={JSON.stringify([
                        workspace,
                        entry.id,
                        commitSelection.selected,
                      ])}
                      bridge={bridge}
                      workspace={workspace}
                      worktree={entry.id}
                      selected={commitSelection.selected}
                      busy={busy}
                      onUse={setDraft}
                      beginUpdate={beginDraftUpdate}
                    />
                  }
                  label="Commit message"
                  hideRepeatedLabel
                  clearable
                  value={draft}
                  rows={8}
                  placeholder={"Describe the change\n\nOptional explanation…"}
                  onChange={setDraft}
                />
                <details
                  className={`commit-options ${policy !== "execute" || signing !== "configured" ? "commit-options-overridden" : ""}`}
                >
                  <summary>
                    Commit options ·{" "}
                    {policy === "execute" ? "Hooks enabled" : "Hooks skipped"} ·{" "}
                    {signing === "configured"
                      ? "Configured signing"
                      : "Unsigned commit"}
                  </summary>
                  <label>
                    Hooks
                    <select
                      value={policy}
                      onChange={(e) =>
                        setPolicy(e.target.value as typeof policy)
                      }
                    >
                      <option value="execute">Execute supported hooks</option>
                      <option value="bypass_all">Skip hooks</option>
                    </select>
                  </label>
                  <label>
                    Signing
                    <select
                      value={signing}
                      onChange={(e) =>
                        setSigning(e.target.value as typeof signing)
                      }
                    >
                      <option value="configured">Use configured signing</option>
                      <option value="unsigned">Explicitly unsigned</option>
                    </select>
                  </label>
                </details>
                <div className="commit-actions">
                  <h3>Included content</h3>
                  <p className="commit-inclusion" role="status">
                    {commitSelection.count
                      ? `${commitSelection.count} ${commitSelection.count === 1 ? "file" : "files"} included · ${stagedIncluded} staged paths · ${workingIncluded} working-file paths`
                      : "No changes included."}
                  </p>
                  {overlapping.length > 0 && (
                    <p className="changes-conflict" role="status">
                      Working-file versions override staged versions for{" "}
                      {overlapping
                        .map((row) => pathText(row.change.path))
                        .join(", ")}
                      . Review includes the working-file content.
                    </p>
                  )}
                  {workingIncluded > 0 && (
                    <p className="commit-inclusion">
                      Included working-file versions contain unstaged edits.
                      Staging is optional for this commit workflow.
                    </p>
                  )}
                  {commitBlockedReason && (
                    <p
                      id={`${panelId}-commit-help`}
                      className="commit-inclusion"
                    >
                      {commitBlockedReason}
                    </p>
                  )}
                  <p className="commit-inclusion">
                    Review before creating a local commit. This does not push.
                  </p>
                  <button
                    aria-describedby={
                      commitBlockedReason ? `${panelId}-commit-help` : undefined
                    }
                    className={`primary ${!writeBlocked && commitSelection.count && draft.trim() ? "action-shine" : ""}`}
                    disabled={
                      writeBlocked || !commitSelection.count || !draft.trim()
                    }
                    onClick={() =>
                      void reviewCommit(
                        {
                          kind: "commit",
                          selected: commitSelection.selected,
                          message: draft,
                          hooks: policy,
                          signing,
                        },
                        commitSelection.count,
                      )
                    }
                  >
                    Review commit… · {commitSelection.count}{" "}
                    {commitSelection.count === 1 ? "file" : "files"}
                  </button>
                </div>
              </div>
            </aside>
          </div>
        ) : (
          <div
            className="history-grid"
            style={{
              gridTemplateColumns: `${historyWidth}% 8px minmax(0, 1fr)`,
            }}
          >
            <HistoryGraph
              key={`${workspace}/${entry.id}/${tab.filter}`}
              bridge={bridge}
              act={act}
              workspace={workspace}
              worktree={entry.id}
              selected={tab.commit}
              head={entry.status?.head_oid?.hex}
              reference={tab.filter}
              onRefresh={() => setHistoryRefresh(historyRefresh + 1)}
              onReference={(filter) =>
                setNav(
                  updateTab(nav, entry.id, {
                    filter,
                    commit: null,
                    parent: null,
                  }),
                )
              }
              onSelect={(commit) =>
                setNav(updateTab(nav, entry.id, { commit, parent: null }))
              }
            />
            <RepositoryPaneDivider
              label="History list width"
              maximum={85}
              value={historyWidth}
              onChange={setHistoryWidth}
            />
            <HistoryInspector
              key={`${workspace}/${entry.id}/${tab.commit}/${historyRefresh}`}
              bridge={bridge}
              act={act}
              workspace={workspace}
              worktree={entry.id}
              oid={tab.commit}
              parent={tab.parent}
              onParent={(parent) =>
                setNav(updateTab(nav, entry.id, { parent }))
              }
            />
          </div>
        )}
      </div>
    </section>
  );
}

function OverviewHeader({
  column,
  sort,
  onSort,
  children,
}: {
  column: SortColumn;
  sort: DesktopState["sort"];
  onSort: (sort: DesktopState["sort"]) => void;
  children: React.ReactNode;
}) {
  const choice = sortChoice(sort);
  const active = choice.column === column;
  return (
    <th
      scope="col"
      aria-sort={
        active ? (choice.descending ? "descending" : "ascending") : "none"
      }
    >
      <button
        className="overview-sort"
        onClick={() => onSort(toggleSort(sort, column))}
      >
        {children}
        {active ? (choice.descending ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );
}
