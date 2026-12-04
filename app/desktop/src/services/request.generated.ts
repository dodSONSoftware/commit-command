/* Generated from Rust Core JSON Schema. Run npm run contracts. */

export type Request =
  | {
      id: string;
      kind: "execute_reviewed_operation";
      operation: ReviewedOperation;
    }
  | {
      id: string;
      kind: "cancel_reviewed_operation";
      operation: ReviewedOperation;
    }
  | {
      filter: string;
      kind: "ai_import_targets";
      offset: number;
      source: string;
    }
  | {
      kind: "inspect_ai_import";
      source: string;
    }
  | {
      choices: AiImportChoices;
      kind: "preview_ai_import";
      source: string;
    }
  | {
      fingerprint: string;
      kind: "review_ai_import";
      preview: string;
    }
  | {
      fingerprint: string;
      kind: "export_ai_settings";
      picker: string;
    }
  | {
      connection: AiConnectionDraft;
      context_fingerprint: string;
      instructions: string[];
      kind: "review_ai_editor_test";
      profile: AiProfileDraft;
      snapshot_fingerprint: string;
      spec: AiCaptureSpec;
      template: AiTemplate;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "review_bulk_ai_messages";
      repositories: BulkAiInput[];
      workspace: string;
    }
  | {
      context_fingerprint: string;
      instructions: string;
      kind: "review_ai_messages";
      one_off_profile?: string | null;
      snapshot_fingerprint: string;
      spec: AiCaptureSpec;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "preview_ai_context";
      spec: AiCaptureSpec;
      workspace: string;
      worktree: string;
    }
  | {
      connection: AiConnectionDraft;
      kind: "review_ai_discovery";
    }
  | {
      kind: "review_ai_model_load";
      workspace: string;
      worktree: string;
    }
  | {
      connection: AiConnectionDraft;
      kind: "review_ai_inference";
      profile: AiProfileDraft;
      template: AiTemplate;
    }
  | {
      kind: "ai_jobs";
    }
  | {
      id: string;
      kind: "cancel_ai_job";
    }
  | {
      kind: "app_preferences";
    }
  | {
      change: PreferenceChange;
      kind: "save_app_preference";
    }
  | {
      kind: "ai_settings";
    }
  | {
      change: AiChange;
      fingerprint: string;
      kind: "save_ai_settings";
      revision: string;
    }
  | {
      kind: "ai_template_preview";
      template: AiTemplate;
    }
  | {
      kind: "effective_ai_settings";
      one_off?: string | null;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "version_retained_file";
      operation: string;
      workspace: string;
    }
  | {
      increment: Increment;
      kind: "review_version_action";
      path: NativePath;
      prerelease: PrereleasePolicy;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "version_actions";
      offset: number;
      workspace: string;
      worktree?: string | null;
    }
  | {
      kind: "review_version_recovery";
      operation: string;
      workspace: string;
    }
  | {
      kind: "review_version_stage";
      operation: string;
      workspace: string;
    }
  | {
      increment: Increment;
      kind: "preview_version_file";
      path: NativePath;
      prerelease: PrereleasePolicy;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "authentication_settings";
    }
  | {
      kind: "authentication_choices";
    }
  | {
      expected_target?: string | null;
      kind: "review_pull";
      workspace: string;
      worktree: string;
    }
  | {
      change: Change;
      kind: "review_authentication";
    }
  | {
      cursor?: Cursor | null;
      kind: "graph";
      scope: HistoryScope;
      workspace: string;
      worktree: string;
    }
  | {
      author?: string | null;
      kind: "activity";
      reference?: string | null;
      since: number;
      until: number;
      workspace: string;
      worktree?: string | null;
    }
  | {
      kind: "operation_audit";
      query: OperationAuditQuery;
      workspace: string;
    }
  | {
      kind: "audit";
      query: AuditQuery;
      workspace: string;
    }
  | {
      kind: "review_batch";
      selections: BatchSelection[];
      workspace: string;
    }
  | {
      kind: "batches";
      offset: number;
      workspace: string;
    }
  | {
      kind: "load_bulk_composer";
      workspace: string;
    }
  | {
      kind: "save_bulk_composer";
      state: BulkComposerState;
      workspace: string;
    }
  | {
      kind: "remotes";
      workspace: string;
      worktree: string;
    }
  | {
      kind: "check_upstream";
      workspace: string;
      worktree: string;
    }
  | {
      kind: "review_remote_observation";
      reference: string;
      remote: string;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "remote_observations";
      offset: number;
      workspace: string;
      worktree?: string | null;
    }
  | {
      kind: "review_upstream_setup";
      observation: string;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "review_upstream_recovery";
      operation: string;
      workspace: string;
    }
  | {
      kind: "push_preview";
      observation: string;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "child_reachability";
      selection: ChildReachabilitySelection;
      workspace: string;
      worktree: string;
    }
  | {
      hooks: HookPolicy;
      kind: "review_push_check";
      selection: PushPlanningSelection;
      workspace: string;
    }
  | {
      kind: "create_push_batch";
      selections: PushBatchSelection[];
      workspace: string;
    }
  | {
      id: string;
      kind: "close_interrupted_push_batch";
      workspace: string;
    }
  | {
      kind: "push_batches";
      offset: number;
      workspace: string;
    }
  | {
      id: string;
      kind: "push_batch";
      workspace: string;
    }
  | {
      batch: string;
      kind: "review_push_batch_item";
      selection: PushPlanningSelection;
      workspace: string;
    }
  | {
      hooks: HookPolicy;
      kind: "review_push_publication";
      selection: PushPlanningSelection;
      workspace: string;
    }
  | {
      kind: "review_push_publication_recovery";
      observation: string;
      operation: string;
      workspace: string;
    }
  | {
      kind: "push_dependency_plan";
      selections: PushPlanningSelection[];
      workspace: string;
    }
  | {
      kind: "review_fetch_capture";
      observation: string;
      workspace: string;
      worktree: string;
    }
  | {
      capture: string;
      kind: "review_fetch_import";
      workspace: string;
      worktree: string;
    }
  | {
      kind: "fetch_imports";
      offset: number;
      workspace: string;
    }
  | {
      kind: "review_fetch_import_recovery";
      operation: string;
      workspace: string;
    }
  | {
      kind: "fetch_captures";
      offset: number;
      workspace: string;
      worktree?: string | null;
    }
  | {
      kind: "workspaces";
    }
  | {
      kind: "workspace_folder_matches";
      picker: string;
    }
  | {
      kind: "create";
      name: string;
      picker: string;
    }
  | {
      kind: "create_separate_workspace";
      name: string;
      workspace: string;
    }
  | {
      exclusions?: DiscoveryOptions | null;
      kind: "update";
      name?: string | null;
      picker?: string | null;
      workspace: string;
    }
  | {
      kind: "remove";
      workspace: string;
    }
  | {
      kind: "activate";
      workspace: string;
    }
  | {
      kind: "close_workspace";
      workspace: string;
    }
  | {
      kind: "inventory";
      workspace: string;
    }
  | {
      kind: "scan";
      workspace: string;
    }
  | {
      kind: "continue_scan";
      workspace: string;
    }
  | {
      kind: "refresh";
      workspace: string;
      worktree: string;
    }
  | {
      kind: "ignore_untracked";
      path: NativePath;
      workspace: string;
      worktree: string;
    }
  | {
      generation: string;
      kind: "ignore_tracked";
      path: NativePath;
      workspace: string;
      worktree: string;
    }
  | {
      cursor?: number | null;
      filter: string;
      kind: "ignored_files";
      workspace: string;
      worktree: string;
    }
  | {
      kind: "unignore_path";
      path: NativePath;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "read_gitignore";
      workspace: string;
      worktree: string;
    }
  | {
      content: string;
      fingerprint: string;
      kind: "save_gitignore";
      workspace: string;
      worktree: string;
    }
  | {
      cursor?: Cursor2 | null;
      kind: "history";
      workspace: string;
      worktree: string;
    }
  | {
      kind: "commit";
      oid: string;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "diff";
      mode: DiffMode;
      path?: NativePath | null;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "preview";
      path: NativePath;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "load_state";
      workspace: string;
    }
  | {
      kind: "save_state";
      state: DesktopState;
      workspace: string;
    }
  | {
      kind: "trust_status";
      workspace: string;
    }
  | {
      kind: "review_trust";
      workspace: string;
      worktrees: string[];
    }
  | {
      kind: "revoke";
      workspace: string;
      worktree: string;
    }
  | {
      kind: "hook_policy";
      policy: HookPolicy;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "propose";
      request: WriteRequest;
      workspace: string;
      worktree: string;
    }
  | {
      kind: "operations";
      offset: number;
      workspace: string;
    }
  | {
      kind: "review_recovery";
      operation: string;
      workspace: string;
    };
/**
 * Only these main-window operations offer a separate execution step.
 */
export type ReviewedOperation =
  | "commit"
  | "bulk_commit"
  | "push"
  | "pre_push_check"
  | "observe_branch"
  | "download_branch"
  | "import_branch"
  | "set_upstream"
  | "pull";
export type AiImportChoice =
  | {
      kind: "add";
    }
  | {
      kind: "replace";
    }
  | {
      kind: "rename";
      name: string;
    }
  | {
      kind: "skip";
    };
export type AiScope =
  | {
      kind: "application";
    }
  | {
      kind: "workspace";
      workspace: string;
    }
  | {
      kind: "repository";
      workspace: string;
      worktree: string;
    };
export type AiProvider = "ollama" | "compatible";
/**
 * `display` is never used to reconstruct a path. Byte/wide encodings round-trip.
 */
export type NativePath =
  | {
      encoding: "utf8";
      value: string;
      [k: string]: unknown;
    }
  | {
      encoding: "unix_bytes";
      value: number[];
      [k: string]: unknown;
    }
  | {
      encoding: "windows_wide";
      value: number[];
      [k: string]: unknown;
    };
export type ContentSource = "index" | "working_tree";
export type AiStyle = "plain" | "conventional";
export type PreferenceChange =
  | {
      field: TextareaField;
      height: number;
      kind: "textarea_height";
      scope?: string | null;
    }
  | {
      kind: "generation_timeout";
      seconds: number;
    };
export type TextareaField =
  | "commit_message"
  | "commit_subject"
  | "commit_body"
  | "bulk_message"
  | "bulk_subject"
  | "bulk_body"
  | "ai_system"
  | "ai_stop";
export type AiChange =
  | {
      connection: AiConnectionDraft;
      kind: "single_setup";
      model: string;
      parameters: AiParameters;
      system_message: string;
    }
  | {
      authentication?: "none" | "stored_bearer";
      endpoint: string;
      id?: string | null;
      kind: "connection";
      name: string;
      provider: AiProvider;
      timeout_ms: number;
    }
  | {
      connection: string;
      context_bytes: number;
      id?: string | null;
      kind: "profile";
      model: string;
      name: string;
      parameters: AiParameters;
      system_message: string;
      template: string;
    }
  | {
      connection?: AiConnectionDraft | null;
      kind: "profile_setup";
      make_default: boolean;
      profile: AiProfileDraft;
    }
  | {
      id: string;
      kind: "delete_profile_with_assignments";
    }
  | {
      examples: string[];
      id?: string | null;
      kind: "template";
      name: string;
      rules: AiRules;
    }
  | {
      id: string;
      kind: "delete_connection";
    }
  | {
      id: string;
      kind: "delete_profile";
    }
  | {
      id: string;
      kind: "delete_template";
    }
  | {
      kind: "assign";
      profile?: string | null;
      scope: AiScope;
    }
  | {
      kind: "instructions";
      scope: AiScope;
      text: string;
    }
  | {
      global: number;
      kind: "concurrency";
      per_connection: number;
    };
export type Increment = "major" | "minor" | "patch";
/**
 * Prerelease handling is explicit, never inferred from a model or silently finalized.
 */
export type PrereleasePolicy = "reject" | "discard_and_increment";
export type Change =
  | {
      id?: string | null;
      kind: "save";
      name: string;
      policy: ProfilePolicy;
    }
  | {
      id: string;
      kind: "delete";
    }
  | {
      kind: "assign";
      profile?: string | null;
      remote: string;
      workspace: string;
      worktree: string;
    };
export type ProfilePolicy =
  | {
      account: string;
      ca_file?: string | null;
      helper: string;
      kind: "https";
    }
  | {
      agent_socket: string;
      kind: "ssh";
      known_hosts: string;
      public_identity: string;
    };
export type HistoryScope =
  | {
      kind: "all_references";
      [k: string]: unknown;
    }
  | {
      kind: "local_branches";
      [k: string]: unknown;
    }
  | {
      kind: "reference";
      reference: string;
      [k: string]: unknown;
    };
export type ObjectFormat = "sha1" | "sha256";
export type OperationAuditKind =
  | "stage"
  | "unstage"
  | "commit"
  | "batch_commit"
  | "remote_observation"
  | "fetch_capture"
  | "fetch_import"
  | "upstream_setup"
  | "push_check"
  | "push_publication"
  | "push_batch"
  | "version_action"
  | "pull";
export type OperationAuditResult =
  | "pending"
  | "complete"
  | "blocked"
  | "cancelled"
  | "interrupted"
  | "needs_attention";
export type Phase =
  | "proposed"
  | "approved"
  | "preparing"
  | "hooks_running"
  | "revalidated"
  | "object_ready"
  | "index_lock_written"
  | "publication_pending"
  | "reference_updated"
  | "index_renamed"
  | "head_log_written"
  | "published"
  | "index_reconciled"
  | "post_processing"
  | "complete"
  | "blocked"
  | "needs_reauthorization"
  | "cancelled_before_publication"
  | "published_needs_reconciliation"
  | "published_with_post_processing_failure"
  | "needs_manual_reconciliation"
  | "uncertain_outcome";
export type HookPolicy = "execute" | "bypass_all";
export type BatchMode = "review_all" | "index_only";
export type SigningPreference = "configured" | "unsigned";
export type BatchMessageSource = "shared" | "repository";
export type DiffMode =
  | {
      kind: "staged";
      [k: string]: unknown;
    }
  | {
      kind: "unstaged";
      [k: string]: unknown;
    }
  | {
      commit: ObjectId;
      kind: "historical";
      parent?: ObjectId | null;
      [k: string]: unknown;
    }
  | {
      commit: ObjectId;
      kind: "historical_document";
      original_path?: NativePath | null;
      parent?: ObjectId | null;
      [k: string]: unknown;
    };
export type ActivityMode = "timeline" | "lanes" | "heatmap";
/**
 * Additive string variants preserve version-1 path/changes navigation records.
 */
export type OverviewSort =
  | "path"
  | "path_desc"
  | "name"
  | "name_desc"
  | "branch"
  | "branch_desc"
  | "staged"
  | "staged_desc"
  | "unstaged"
  | "unstaged_desc"
  | "untracked"
  | "untracked_desc"
  | "conflicts"
  | "conflicts_desc"
  | "ahead"
  | "ahead_desc"
  | "behind"
  | "behind_desc"
  | "last_commit"
  | "last_commit_desc"
  | "trust"
  | "trust_desc"
  | "status"
  | "status_desc"
  | "changes";
export type WriteRequest =
  | {
      hooks: HookPolicy;
      kind: "commit";
      message: string;
      selected: SelectedPath[];
      signing: SigningPreference;
      [k: string]: unknown;
    }
  | {
      hooks: HookPolicy;
      kind: "stage";
      paths: NativePath[];
      [k: string]: unknown;
    }
  | {
      hooks: HookPolicy;
      kind: "unstage";
      paths: NativePath[];
      [k: string]: unknown;
    };

export interface AiImportChoices {
  connections: {
    [k: string]: AiImportChoice;
  };
  import_concurrency: boolean;
  profile_links: {
    [k: string]: AiImportProfileLinks;
  };
  profiles: {
    [k: string]: AiImportChoice;
  };
  scopes: AiImportScopeMapping[];
  templates: {
    [k: string]: AiImportChoice;
  };
}
export interface AiImportProfileLinks {
  /**
   * Explicitly use this existing connection instead of the imported dependency.
   */
  connection?: string | null;
  /**
   * Explicitly use this existing template instead of the imported dependency.
   */
  template?: string | null;
}
export interface AiImportScopeMapping {
  /**
   * Explicit existing profile, useful when the source profile is skipped.
   */
  profile?: string | null;
  replace_assignment: boolean;
  replace_instructions: boolean;
  source: AiScope;
  /**
   * None explicitly leaves this source scope unassigned.
   */
  target?: AiScope | null;
}
export interface AiConnectionDraft {
  authentication?: "none" | "stored_bearer";
  endpoint: string;
  id?: string | null;
  name: string;
  provider: AiProvider;
  timeout_ms: number;
}
export interface AiProfileDraft {
  connection: string;
  context_bytes: number;
  id?: string | null;
  model: string;
  name: string;
  parameters: AiParameters;
  system_message: string;
  template: string;
}
export interface AiParameters {
  context_size?: number | null;
  min_p?: number | null;
  output_tokens?: number | null;
  repetition_penalty?: number | null;
  seed?: number | null;
  stop?: string[] | null;
  temperature?: number | null;
  thinking?: boolean;
  top_k?: number | null;
  top_p?: number | null;
}
export interface AiCaptureSpec {
  branch_commits: number;
  documentation: NativePath[];
  file_commits: number;
  /**
   * Explicit related tracked regular source files, not a recursive source scan.
   */
  nearby_source: NativePath[];
  policy: AiContextPolicy;
  selected: SelectedPath[];
}
export interface AiContextPolicy {
  excluded_patterns: string[];
  /**
   * Exact serialized user-payload budget; provider framing/system text is separate.
   */
  max_bytes: number;
}
export interface SelectedPath {
  path: NativePath;
  source: ContentSource;
  [k: string]: unknown;
}
export interface AiTemplate {
  examples: string[];
  id: string;
  name: string;
  revision: string;
  rules: AiRules;
}
export interface AiRules {
  allow_scope: boolean;
  allowed_types: string[];
  forbid_trailing_period: boolean;
  instructions: string;
  style: AiStyle;
  subject_max_chars: number;
}
export interface BulkAiInput {
  selected: SelectedPath[];
  worktree: string;
}
export interface Cursor {
  history: Cursor2;
  lanes: ObjectId[];
}
export interface Cursor2 {
  generation: string;
  offset: number;
  scope: HistoryScope;
  [k: string]: unknown;
}
export interface ObjectId {
  format: ObjectFormat;
  hex: string;
  [k: string]: unknown;
}
export interface OperationAuditQuery {
  offset: number;
  operation_kind?: OperationAuditKind | null;
  result?: OperationAuditResult | null;
  since_ms?: number | null;
  until_ms?: number | null;
  worktree?: string | null;
}
export interface AuditQuery {
  offset: number;
  operation_kind?: string | null;
  phase?: Phase | null;
  since_ms?: number | null;
  until_ms?: number | null;
  worktree?: string | null;
}
export interface BatchSelection {
  excluded: NativePath[];
  hooks: HookPolicy;
  message: string;
  mode: BatchMode;
  signing: SigningPreference;
  worktree: string;
}
export interface BulkComposerState {
  configurations: {
    [k: string]: BatchConfiguration;
  };
  message: string;
  sharing_enabled?: boolean;
  version: number;
}
export interface BatchConfiguration {
  excluded: NativePath[];
  hooks: HookPolicy;
  message_source?: BatchMessageSource | null;
  mode: BatchMode;
  signing: SigningPreference;
}
export interface ChildReachabilitySelection {
  child_observation: string;
  child_oid: ObjectId;
  child_worktree: string;
  gitmodules_blob: ObjectId;
  parent_observation: string;
  path: number[];
  source_oid: ObjectId;
  [k: string]: unknown;
}
/**
 * Explicit planning selection. Nothing in this request authorizes publication.
 */
export interface PushPlanningSelection {
  children: ChildReachabilitySelection[];
  observation: string;
  source_oid: ObjectId;
  worktree: string;
}
export interface PushBatchSelection {
  hooks: HookPolicy;
  selection: PushPlanningSelection;
}
export interface DiscoveryOptions {
  excluded_names: string[];
  excluded_patterns: string[];
  [k: string]: unknown;
}
export interface DesktopState {
  active_tab?: string | null;
  activity?: ActivityViewState;
  attention?:
    | "all"
    | "modified"
    | "staged"
    | "unstaged"
    | "untracked"
    | "conflicted"
    | "ahead"
    | "behind"
    | "issues";
  collapsed?: string[];
  density?: "comfortable" | "compact";
  destination?: "repositories" | "activity" | "operations" | "bulk_commit";
  drafts: {
    [k: string]: string;
  };
  filter: string;
  inspector_width: number;
  layout: string;
  overview_calendar_collapsed?: boolean;
  overview_details?: boolean;
  overview_hide_zero_days?: boolean;
  /**
   * Shared view; per-tab views are compatibility mirrors of this selection.
   */
  repository_view?: string | null;
  selected: string[];
  sidebar_collapsed?: boolean;
  sidebar_width: number;
  sort: OverviewSort;
  tabs: RepositoryTab[];
  theme: string;
  upstream_checks?: {
    [k: string]: UpstreamCheckState;
  };
  version: number;
}
export interface ActivityViewState {
  author: string;
  mode: ActivityMode;
  period?: "week" | "today" | "month" | "year" | "custom";
  reference: string;
  selected_day?: string | null;
  since?: number | null;
  until?: number | null;
  worktree?: string | null;
}
export interface RepositoryTab {
  commit?: string | null;
  filter: string;
  parent?: string | null;
  path?: NativePath | null;
  pinned?: boolean;
  scroll: number;
  source: ContentSource;
  /**
   * Compatibility mirror; DesktopState.repository_view is authoritative.
   */
  view: string;
  worktree: string;
}
/**
 * Last observed upstream state for presentation only; never a write capability.
 */
export interface UpstreamCheckState {
  checked: number;
  comparison?: UpstreamComparison | null;
  error?: string | null;
  generation: string;
}
export interface UpstreamComparison {
  ahead: number;
  behind: number;
  incoming: string[];
  observed_at_ms: number;
  outgoing: string[];
  upstream_tip: string;
  [k: string]: unknown;
}
