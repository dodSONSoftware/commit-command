import type {
  BatchConfiguration,
  BulkComposerState,
  StoredWorktree,
  NativePath,
  Outcome,
  BatchItem,
  BatchView,
  Change,
} from "../services/response.generated";
import { pathKey } from "../stores/changeSelection";
import { pathText } from "../stores/model";
export const bulkDefaults: BatchConfiguration = {
  mode: "review_all",
  excluded: [],
  hooks: "execute",
  signing: "configured",
};
export function localBulkMessage(id: string, draft: string, composer: BulkComposerState) {
  return composer.configurations[id]?.message_source === "repository"
    ? draft
    : draft.split(/\n\nGlobal\s*\n/)[0].trimEnd();
}
export function effectiveBulkMessage(id: string, draft: string, composer: BulkComposerState) {
  const local = localBulkMessage(id, draft, composer).trimEnd();
  const global = composer.sharing_enabled ? composer.message.trim() : "";
  return local && global ? `${local}\n\nGlobal\n${global}\n` : local || global;
}
export function messageSource(config: BatchConfiguration, draft: string) {
  return config.message_source ?? (draft ? "repository" : "shared");
}
export function bulkFiles(
  entry: StoredWorktree,
  config: BatchConfiguration,
  entries: StoredWorktree[],
) {
  const root = pathText(entry.metadata.root);
  const files: {
    path: NativePath;
    paths: NativePath[];
    source: "index" | "working_tree";
    change: Pick<Change, "index" | "worktree" | "conflict">;
    submodule: boolean;
  }[] = (entry.status?.changes ?? []).flatMap((change) => {
    if (change.conflict) return [];
    const staged = ![".", "?", "!"].includes(change.index);
    const working = change.worktree !== "." || change.index === "?";
    if (config.mode === "index_only" ? !staged : !staged && !working) return [];
    const absolute = `${root}/${pathText(change.path)}`.replace(/\/$/, "");
    if (
      change.index === "?" &&
      entries.some(
        (other) =>
          other.id !== entry.id &&
          (absolute === pathText(other.metadata.root) ||
            absolute.startsWith(`${pathText(other.metadata.root)}/`)),
      )
    )
      return [];
    return [
      {
        path: change.path,
        paths: change.original_path
          ? [change.original_path, change.path]
          : [change.path],
        source:
          config.mode === "review_all" && working
            ? ("working_tree" as const)
            : ("index" as const),
        change,
        submodule: false,
      },
    ];
  });
  if (config.mode === "review_all")
    for (const link of entry.status?.index_gitlinks ?? []) {
      const child = entries.find(
        (e) => pathText(e.metadata.root) === `${root}/${pathText(link.path)}`,
      );
      if (
        child?.status?.head_oid &&
        child.status.head_oid.hex !== link.oid.hex &&
        !files.some((f) => pathKey(f.path) === pathKey(link.path))
      )
        files.push({
          path: link.path,
          paths: [link.path],
          source: "working_tree",
          change: {
            index: ".",
            worktree: "M",
            conflict: false,
          },
          submodule: true,
        });
    }
  return files;
}
export function included(paths: NativePath[], config: BatchConfiguration) {
  return paths.every(
    (path) =>
      !config.excluded.some((excluded) => pathKey(path) === pathKey(excluded)),
  );
}
export function bulkReadiness(
  entry: StoredWorktree | undefined,
  config: BatchConfiguration,
  message: string,
  entries: StoredWorktree[],
) {
  if (
    !entry ||
    entry.availability !== "available" ||
    !entry.status ||
    entry.issue
  )
    return {
      ready: false,
      kind: "unavailable" as const,
      label: "Unavailable",
      reason:
        entry?.issue?.message ||
        "Refresh local status or remove this repository.",
    };
  if (entry.status.changes.some((change) => change.conflict))
    return {
      ready: false,
      kind: "conflict" as const,
      label: "Conflicts",
      reason: "Resolve conflicts in Changes before continuing.",
    };
  const files = bulkFiles(entry, config, entries);
  const unmatched = config.excluded.filter(
    (path) =>
      !files.some((file) =>
        file.paths.some((p) => pathKey(p) === pathKey(path)),
      ),
  );
  if (!files.some((file) => included(file.paths, config)) && !unmatched.length)
    return {
      ready: false,
      kind: "content" as const,
      label: "No eligible changes",
      reason:
        config.mode === "index_only"
          ? "Stage changes or choose All eligible changes."
          : "Include at least one eligible file, or remove this repository.",
    };
  if (!message.trim())
    return {
      ready: false,
      kind: "message" as const,
      label: "Needs a message",
      reason: "Enter a shared message or customize this repository's message.",
    };
  return {
    ready: true,
    kind: "ready" as const,
    label: unmatched.length ? "Needs fresh path check" : "Ready",
    reason: unmatched.length
      ? "Some exclusions are absent from the last local check. The fresh review will validate them."
      : "Local changes and a message are available. Review checks fresh content.",
  };
}
export function needsBulkRecovery(outcome?: Outcome) {
  if (!outcome) return false;
  return (
    [
      "publication_pending",
      "reference_updated",
      "index_renamed",
      "head_log_written",
      "published",
      "index_reconciled",
      "post_processing",
      "published_needs_reconciliation",
      "published_with_post_processing_failure",
      "needs_manual_reconciliation",
      "uncertain_outcome",
    ].includes(outcome.phase) ||
    (outcome.published &&
      (!outcome.index_reconciled || outcome.phase !== "complete"))
  );
}
export function bulkOutcomeLabel(
  item: BatchItem,
  outcome?: Outcome,
  current?: string | null,
  executing = false,
) {
  if (needsBulkRecovery(outcome))
    return outcome?.published
      ? "Committed locally · Needs recovery"
      : "Needs recovery · Commit unconfirmed";
  if (outcome?.published) return "Committed locally";
  if (current === item.worktree) return "Committing…";
  if (item.issue) return "Blocked";
  if (
    outcome?.phase === "blocked" ||
    outcome?.phase === "needs_reauthorization"
  )
    return "Failed · Fresh review required";
  if (outcome?.phase === "cancelled_before_publication")
    return "Not committed · Cancelled";
  return executing ? "Waiting" : "Not started";
}
export const batchOutcome = (view: BatchView, item: BatchItem) =>
  view.outcomes.find((o) => o.operation_id === item.operation);

export function validBulkExclusion(path: string) {
  return (
    !!path &&
    !path.includes("\\") &&
    !path.includes("\0") &&
    path
      .split("/")
      .every(
        (part) =>
          !!part &&
          part !== "." &&
          part !== ".." &&
          part.toLowerCase() !== ".git",
      )
  );
}
