/* Generated from Rust Core JSON Schema. Run npm run contracts. */

/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Data".
 */
export type Data =
  | {
      kind: "ai_import_targets";
      value: AiImportTargets;
      [k: string]: unknown;
    }
  | {
      kind: "ai_import_source";
      value: AiImportSource;
      [k: string]: unknown;
    }
  | {
      kind: "ai_import_preview";
      value: AiImportPreview;
      [k: string]: unknown;
    }
  | {
      kind: "ai_export";
      value: AiExport;
      [k: string]: unknown;
    }
  | {
      kind: "ai_context";
      value: AiCapturedContext;
      [k: string]: unknown;
    }
  | {
      kind: "ai_jobs";
      value: AiJob[];
      [k: string]: unknown;
    }
  | {
      kind: "ai_settings";
      value: AiSettingsSnapshot;
      [k: string]: unknown;
    }
  | {
      kind: "ai_template_preview";
      value: AiMessage;
      [k: string]: unknown;
    }
  | {
      kind: "effective_ai_settings";
      value: AiEffective;
      [k: string]: unknown;
    }
  | {
      kind: "app_preferences";
      value: AppPreferences;
      [k: string]: unknown;
    }
  | {
      kind: "version_retained_file";
      value: RetainedVersionFile;
      [k: string]: unknown;
    }
  | {
      kind: "version_actions";
      value: VersionPage;
      [k: string]: unknown;
    }
  | {
      kind: "version_preview";
      value: VersionPreview;
      [k: string]: unknown;
    }
  | {
      kind: "authentication_settings";
      value: Settings;
      [k: string]: unknown;
    }
  | {
      kind: "authentication_choices";
      value: Choices;
      [k: string]: unknown;
    }
  | {
      kind: "graph";
      value: Page;
      [k: string]: unknown;
    }
  | {
      kind: "activity";
      value: ActivityReport;
      [k: string]: unknown;
    }
  | {
      kind: "operation_audit";
      value: OperationAuditPage;
      [k: string]: unknown;
    }
  | {
      kind: "audit";
      value: AuditPage;
      [k: string]: unknown;
    }
  | {
      kind: "batches";
      value: BatchPage;
      [k: string]: unknown;
    }
  | {
      kind: "bulk_composer";
      value: BulkComposerState;
      [k: string]: unknown;
    }
  | {
      kind: "upstream_comparison";
      value: UpstreamComparison;
      [k: string]: unknown;
    }
  | {
      kind: "remotes";
      value: Inspection;
      [k: string]: unknown;
    }
  | {
      kind: "remote_observations";
      value: ObservationPage;
      [k: string]: unknown;
    }
  | {
      kind: "fetch_captures";
      value: FetchCapturePage;
      [k: string]: unknown;
    }
  | {
      kind: "push_preview";
      value: PushPreview;
      [k: string]: unknown;
    }
  | {
      kind: "child_reachability";
      value: ChildReachability;
      [k: string]: unknown;
    }
  | {
      kind: "push_dependency_plan";
      value: PushDependencyPlan;
      [k: string]: unknown;
    }
  | {
      kind: "push_batch";
      value: PushBatch;
      [k: string]: unknown;
    }
  | {
      kind: "push_batches";
      value: PushBatchPage;
      [k: string]: unknown;
    }
  | {
      kind: "fetch_imports";
      value: FetchImportPage;
      [k: string]: unknown;
    }
  | {
      kind: "workspaces";
      value: WorkspaceList;
      [k: string]: unknown;
    }
  | {
      kind: "workspace_folder_matches";
      value: Workspace[];
      [k: string]: unknown;
    }
  | {
      kind: "inventory";
      value: InventoryView;
      [k: string]: unknown;
    }
  | {
      kind: "refreshed";
      value: StoredWorktree;
      [k: string]: unknown;
    }
  | {
      kind: "ignored_files";
      value: IgnoredFiles;
      [k: string]: unknown;
    }
  | {
      kind: "gitignore_document";
      value: GitignoreDocument;
      [k: string]: unknown;
    }
  | {
      kind: "history";
      value: HistoryPage;
      [k: string]: unknown;
    }
  | {
      kind: "commit";
      value: Commit;
      [k: string]: unknown;
    }
  | {
      kind: "diff";
      value: Diff;
      [k: string]: unknown;
    }
  | {
      kind: "preview";
      value: Preview;
      [k: string]: unknown;
    }
  | {
      kind: "state";
      value: DesktopState;
      [k: string]: unknown;
    }
  | {
      kind: "trust";
      value: TrustState[];
      [k: string]: unknown;
    }
  | {
      kind: "review";
      value: ReviewDisplay;
      [k: string]: unknown;
    }
  | {
      kind: "executed";
      value: ExecutionResult;
      [k: string]: unknown;
    }
  | {
      kind: "operations";
      value: OperationPage;
      [k: string]: unknown;
    }
  | {
      kind: "done";
      [k: string]: unknown;
    };
/**
 * `display` is never used to reconstruct a path. Byte/wide encodings round-trip.
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "NativePath".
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiScope".
 */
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BackupComponentType".
 */
export type BackupComponentType = "regular_file";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BackupKind".
 */
export type BackupKind = "ai_configuration" | "full_state" | "migration";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiProvider".
 */
export type AiProvider = "ollama" | "compatible";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiStyle".
 */
export type AiStyle = "plain" | "conventional";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiImportChoice".
 */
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiContextKind".
 */
export type AiContextKind =
  | "selected_metadata"
  | "selected_diff"
  | "selected_content"
  | "nearby_source"
  | "documentation"
  | "branch_history"
  | "file_history";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ErrorKind".
 */
export type ErrorKind =
  | "invalid_path"
  | "unsupported_configuration"
  | "inspection_failed"
  | "hook_rejected"
  | "io"
  | "invalid_data"
  | "experimental"
  | "invalid_request"
  | "unsupported_git_version"
  | "unavailable"
  | "concurrent_change"
  | "stale_cursor"
  | "missing_object"
  | "timeout"
  | "cancelled"
  | "output_limit"
  | "busy"
  | "storage"
  | "newer_schema"
  | "untrusted_repository"
  | "unsupported_repository_state"
  | "stale_review"
  | "signing_failed"
  | "needs_manual_reconciliation"
  | "uncertain_outcome";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiJobPhase".
 */
export type AiJobPhase =
  "queued" | "running" | "complete" | "failed" | "cancelled";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiProviderResult".
 */
export type AiProviderResult =
  | {
      kind: "models";
      value: AiInstalledModel[];
      [k: string]: unknown;
    }
  | {
      kind: "model_loaded";
      value: {
        model: string;
        [k: string]: unknown;
      };
      [k: string]: unknown;
    }
  | {
      kind: "completion";
      value: AiCompletion;
      [k: string]: unknown;
    }
  | {
      kind: "candidates";
      value: AiCandidateSet;
      [k: string]: unknown;
    };
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiAuthentication".
 */
export type AiAuthentication = "none" | "stored_bearer";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiPurpose".
 */
export type AiPurpose =
  "discover" | "load_model" | "inference" | "assisted_messages" | "editor_test";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ObservedVersionState".
 */
export type ObservedVersionState = "not_applied" | "applied" | "conflict";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "VersionPhase".
 */
export type VersionPhase =
  | "proposed"
  | "preparing"
  | "replacing"
  | "applied"
  | "blocked"
  | "cancelled"
  | "unconfirmed"
  | "interrupted"
  | "reconciled";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ObjectFormat".
 */
export type ObjectFormat = "sha1" | "sha256";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Increment".
 */
export type Increment = "major" | "minor" | "patch";
/**
 * Prerelease handling is explicit, never inferred from a model or silently finalized.
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PrereleasePolicy".
 */
export type PrereleasePolicy = "reject" | "discard_and_increment";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ProfilePolicy".
 */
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "HistoryScope".
 */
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OperationAuditKind".
 */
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OperationAuditRecord".
 */
export type OperationAuditRecord =
  | {
      kind: "pull";
      value: PullOperation;
      [k: string]: unknown;
    }
  | {
      kind: "version_action";
      value: VersionInvocation;
      [k: string]: unknown;
    }
  | {
      kind: "local";
      value: AuditEntry;
      [k: string]: unknown;
    }
  | {
      kind: "batch";
      value: BatchView;
      [k: string]: unknown;
    }
  | {
      kind: "remote_observation";
      value: Observation;
      [k: string]: unknown;
    }
  | {
      kind: "fetch_capture";
      value: FetchCapture;
      [k: string]: unknown;
    }
  | {
      kind: "fetch_import";
      value: FetchImport;
      [k: string]: unknown;
    }
  | {
      kind: "upstream_setup";
      value: UpstreamOperation;
      [k: string]: unknown;
    }
  | {
      kind: "push_check";
      value: PushCheck;
      [k: string]: unknown;
    }
  | {
      kind: "push_publication";
      value: PushPublication;
      [k: string]: unknown;
    }
  | {
      kind: "push_batch";
      value: PushBatch;
      [k: string]: unknown;
    };
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PullPhase".
 */
export type PullPhase =
  "running" | "complete" | "not_applied" | "needs_attention";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Phase".
 */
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchPhase".
 */
export type BatchPhase =
  | "proposed"
  | "executing"
  | "complete"
  | "blocked"
  | "partial_failure"
  | "cancelled"
  | "needs_reauthorization"
  | "interrupted";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ObservationPhase".
 */
export type ObservationPhase =
  "proposed" | "running" | "complete" | "blocked" | "cancelled" | "interrupted";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Transport".
 */
export type Transport =
  "local" | "https" | "ssh" | "git" | "remote_helper" | "unsupported";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchCapturePhase".
 */
export type FetchCapturePhase =
  "proposed" | "running" | "complete" | "blocked" | "cancelled" | "interrupted";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchImportPhase".
 */
export type FetchImportPhase =
  | "proposed"
  | "importing_objects"
  | "publication_pending"
  | "reference_prepared"
  | "reference_updated"
  | "complete"
  | "blocked"
  | "cancelled"
  | "interrupted"
  | "uncertain"
  | "aborted"
  | "observed_target";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchReferenceStatus".
 */
export type FetchReferenceStatus =
  "not_attempted" | "updated" | "matches_target" | "unchanged";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "UpstreamStatus".
 */
export type UpstreamStatus = "unchanged" | "updated" | "matches_target";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "UpstreamPhase".
 */
export type UpstreamPhase =
  | "proposed"
  | "lock_pending"
  | "lock_created"
  | "lock_ready"
  | "publication_pending"
  | "config_published"
  | "complete"
  | "blocked"
  | "cancelled"
  | "interrupted"
  | "uncertain"
  | "aborted"
  | "observed_configuration";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushCheckPhase".
 */
export type PushCheckPhase =
  "proposed" | "running" | "complete" | "blocked" | "cancelled" | "interrupted";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "DependencyState".
 */
export type DependencyState =
  "already_reachable" | "selected_child_required" | "blocked";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "HookPolicy".
 */
export type HookPolicy = "execute" | "bypass_all";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushRelation".
 */
export type PushRelation =
  "up_to_date" | "fast_forward" | "behind" | "diverged";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushPublicationPhase".
 */
export type PushPublicationPhase =
  | "proposed"
  | "checking"
  | "preparing"
  | "publishing"
  | "complete"
  | "blocked"
  | "cancelled"
  | "interrupted"
  | "unconfirmed"
  | "reconciled";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushRemoteState".
 */
export type PushRemoteState =
  "approved_source_present" | "expected_old_present" | "different" | "missing";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushBatchItemPhase".
 */
export type PushBatchItemPhase =
  | "pending"
  | "skipped_observed_current"
  | "review_pending"
  | "executing"
  | "complete"
  | "blocked"
  | "cancelled"
  | "unconfirmed"
  | "interrupted";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushBatchPhase".
 */
export type PushBatchPhase =
  "ready" | "executing" | "complete" | "stopped" | "interrupted";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OperationAuditResult".
 */
export type OperationAuditResult =
  | "pending"
  | "complete"
  | "blocked"
  | "cancelled"
  | "interrupted"
  | "needs_attention";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchMessageSource".
 */
export type BatchMessageSource = "shared" | "repository";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchMode".
 */
export type BatchMode = "review_all" | "index_only";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "SigningPreference".
 */
export type SigningPreference = "configured" | "unsigned";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Availability".
 */
export type Availability = "available" | "missing" | "unavailable";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "DiffMode".
 */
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ActivityMode".
 */
export type ActivityMode = "timeline" | "lanes" | "heatmap";
/**
 * Additive string variants preserve version-1 path/changes navigation records.
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OverviewSort".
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ContentSource".
 */
export type ContentSource = "index" | "working_tree";
/**
 * Only these main-window operations offer a separate execution step.
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ReviewedOperation".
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ActivityPeriod".
 */
export type ActivityPeriod = "week" | "today" | "month" | "year" | "custom";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OverviewDensity".
 */
export type OverviewDensity = "comfortable" | "compact";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OverviewFilter".
 */
export type OverviewFilter =
  | "all"
  | "modified"
  | "staged"
  | "unstaged"
  | "untracked"
  | "conflicted"
  | "ahead"
  | "behind"
  | "issues";
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "WorkspaceDestination".
 */
export type WorkspaceDestination =
  "repositories" | "activity" | "operations" | "bulk_commit";

export interface Response {
  data: Data;
  epoch: number;
  version: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiImportTargets".
 */
export interface AiImportTargets {
  items: AiImportTarget[];
  next?: number | null;
  total: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiImportTarget".
 */
export interface AiImportTarget {
  name: string;
  path?: NativePath | null;
  scope: AiScope;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiImportSource".
 */
export interface AiImportSource {
  archive_fingerprint: string;
  available_scopes: AiScope[];
  manifest: BackupManifest;
  manifest_fingerprint: string;
  path: NativePath;
  settings: AiSettings;
  source: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BackupManifest".
 */
export interface BackupManifest {
  application_version: string;
  components: BackupComponent[];
  created_at_ms: number;
  database_schema?: number | null;
  includes_history: boolean;
  kind: BackupKind;
  recovery_policy: string;
  settings_revision?: string | null;
  version: number;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BackupComponent".
 */
export interface BackupComponent {
  bytes: number;
  component_type: BackupComponentType;
  path: string;
  sha256: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiSettings".
 */
export interface AiSettings {
  assignments: AiAssignment[];
  connection_concurrency: number;
  connections: AiConnection[];
  global_concurrency: number;
  instructions: AiInstructions[];
  profiles: AiProfile[];
  revision: string;
  templates: AiTemplate[];
  version: number;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiAssignment".
 */
export interface AiAssignment {
  profile: string;
  scope: AiScope;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiConnection".
 */
export interface AiConnection {
  authentication?: "none" | "stored_bearer";
  endpoint: string;
  endpoint_approval: string;
  id: string;
  name: string;
  provider: AiProvider;
  revision: string;
  timeout_ms: number;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiInstructions".
 */
export interface AiInstructions {
  scope: AiScope;
  text: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiProfile".
 */
export interface AiProfile {
  connection: string;
  context_bytes: number;
  id: string;
  model: string;
  name: string;
  parameters: AiParameters;
  revision: string;
  system_message: string;
  template: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiParameters".
 */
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiTemplate".
 */
export interface AiTemplate {
  examples: string[];
  id: string;
  name: string;
  revision: string;
  rules: AiRules;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiRules".
 */
export interface AiRules {
  allow_scope: boolean;
  allowed_types: string[];
  forbid_trailing_period: boolean;
  instructions: string;
  style: AiStyle;
  subject_max_chars: number;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiImportPreview".
 */
export interface AiImportPreview {
  archive_fingerprint: string;
  candidate: AiSettings;
  changes: AiImportEntityChange[];
  current_fingerprint: string;
  fingerprint: string;
  preview: string;
  source: string;
  unassigned_scopes: AiScope[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiImportEntityChange".
 */
export interface AiImportEntityChange {
  choice: AiImportChoice;
  entity: string;
  source_id: string;
  target_id?: string | null;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiExport".
 */
export interface AiExport {
  manifest_fingerprint: string;
  path: NativePath;
  [k: string]: unknown;
}
/**
 * Captured content is ephemeral; the hash covers even excluded/redacted source.
 * Deserializing this display value cannot create a provider/write capability.
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiCapturedContext".
 */
export interface AiCapturedContext {
  bundle: AiContextBundle;
  generation: string;
  snapshot_fingerprint: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiContextBundle".
 */
export interface AiContextBundle {
  accounting: AiContextAccounting[];
  complete: boolean;
  fingerprint: string;
  /**
   * Exact filtered bytes intended as the provider user message. Never persist by default.
   */
  payload: string;
  warnings: string[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiContextAccounting".
 */
export interface AiContextAccounting {
  id: string;
  included_lines: number;
  input_bytes: number;
  input_lines: number;
  kind: AiContextKind;
  omitted_lines: number;
  /**
   * Local-only provenance. Omitted paths/content are never added to the payload.
   */
  origin: string;
  reason?: string | null;
  redacted_lines: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiJob".
 */
export interface AiJob {
  error?: string | null;
  error_kind?: ErrorKind | null;
  id: string;
  phase: AiJobPhase;
  progress?: AiStreamProgress | null;
  result?: AiProviderResult | null;
  review: AiProviderReview;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiStreamProgress".
 */
export interface AiStreamProgress {
  input_tokens?: number | null;
  message: string;
  output_tokens?: number | null;
  tokens_per_second?: number | null;
  total_duration_ms?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiInstalledModel".
 */
export interface AiInstalledModel {
  id: string;
  size?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiCompletion".
 */
export interface AiCompletion {
  content: string;
  elapsed_ms: number;
  input_tokens?: number | null;
  model: string;
  output_tokens?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiCandidateSet".
 */
export interface AiCandidateSet {
  candidates: AiValidatedCandidate[];
  context_complete: boolean;
  context_fingerprint: string;
  /**
   * Validated plain-text draft, preserving the model's line breaks for the editor.
   */
  draft_text?: string | null;
  elapsed_ms: number;
  input_tokens?: number | null;
  model: string;
  output_tokens?: number | null;
  snapshot_fingerprint: string;
  warnings: string[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiValidatedCandidate".
 */
export interface AiValidatedCandidate {
  candidate: AiCandidate;
  unreported_chunks: string[];
  valid: boolean;
  validation_errors: string[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiCandidate".
 */
export interface AiCandidate {
  concerns: string[];
  /**
   * Model-reported attribution, not independent proof of semantic analysis.
   */
  covered_chunks: string[];
  message: AiMessage;
  rationale: string;
  summary: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiMessage".
 */
export interface AiMessage {
  body: string;
  subject: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiProviderReview".
 */
export interface AiProviderReview {
  authentication: AiAuthentication;
  credential?: AiCredentialBinding | null;
  endpoint: string;
  fingerprint: string;
  model?: string | null;
  purpose: AiPurpose;
  request_bytes: number;
  route: string;
  source?: AiSourceReview | null;
  unencrypted: boolean;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiCredentialBinding".
 */
export interface AiCredentialBinding {
  connection: string;
  endpoint: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiSourceReview".
 */
export interface AiSourceReview {
  accounting: AiContextAccounting[];
  complete: boolean;
  context_fingerprint: string;
  profile: string;
  profile_revision: string;
  snapshot_fingerprint: string;
  template: string;
  template_revision: string;
  warnings: string[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiSettingsSnapshot".
 */
export interface AiSettingsSnapshot {
  fingerprint: string;
  settings: AiSettings;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AiEffective".
 */
export interface AiEffective {
  connection: AiConnection;
  instructions: string[];
  origin?: AiScope | null;
  profile: AiProfile;
  template: AiTemplate;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AppPreferences".
 */
export interface AppPreferences {
  generation_timeout_seconds?: number;
  scoped_textarea_heights?: {
    [k: string]: {
      ai_stop?: number;
      ai_system?: number;
      bulk_body?: number;
      bulk_message?: number;
      bulk_subject?: number;
      commit_body?: number;
      commit_message?: number;
      commit_subject?: number;
    };
  };
  textarea_heights?: {
    ai_stop?: number;
    ai_system?: number;
    bulk_body?: number;
    bulk_message?: number;
    bulk_subject?: number;
    commit_body?: number;
    commit_message?: number;
    commit_subject?: number;
  };
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "RetainedVersionFile".
 */
export interface RetainedVersionFile {
  bytes: number[];
  fingerprint: string;
  location: NativePath;
  matches_recorded_before: boolean;
  operation: string;
  read_at_ms: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "VersionPage".
 */
export interface VersionPage {
  items: VersionInvocation[];
  next?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "VersionInvocation".
 */
export interface VersionInvocation {
  applied: boolean;
  candidate?: FileStamp | null;
  definition_approved_at_ms?: number | null;
  finished_at_ms?: number | null;
  issue?: Issue | null;
  observed?: ObservedVersionState | null;
  phase: VersionPhase;
  plan: VersionPlan;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FileStamp".
 */
export interface FileStamp {
  changed_nanos: number;
  changed_seconds: number;
  device: number;
  inode: number;
  length: number;
  mode: number;
  modified_nanos: number;
  modified_seconds: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Issue".
 */
export interface Issue {
  kind: ErrorKind;
  message: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "VersionPlan".
 */
export interface VersionPlan {
  branch: string;
  config_digest: string;
  created_at_ms: number;
  digest: string;
  file: FileStamp;
  head?: string | null;
  id: string;
  index_digest: string;
  metadata: Metadata;
  parent_device: number;
  parent_inode: number;
  path: NativePath;
  root_device: number;
  root_inode: number;
  version: VersionPreview;
  workspace: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Metadata".
 */
export interface Metadata {
  common_binding: string;
  common_dir: NativePath;
  git_binding: string;
  git_dir: NativePath;
  object_format: ObjectFormat;
  root: NativePath;
  root_binding: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "VersionPreview".
 */
export interface VersionPreview {
  after: number[];
  after_hash: string;
  before: number[];
  before_hash: string;
  increment: Increment;
  new: string;
  old: string;
  prerelease: PrereleasePolicy;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Settings".
 */
export interface Settings {
  assignments: Assignment[];
  profiles: Profile[];
  revision: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Assignment".
 */
export interface Assignment {
  destination: string;
  profile: string;
  remote: string;
  workspace: string;
  worktree: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Profile".
 */
export interface Profile {
  id: string;
  name: string;
  policy: ProfilePolicy;
  tools: ToolBinding[];
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ToolBinding".
 */
export interface ToolBinding {
  fingerprint: string;
  path: NativePath;
  role: string;
  [k: string]: unknown;
}
/**
 * Explicit local discovery returns suggestions, never selections or authority.
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Choices".
 */
export interface Choices {
  agent_socket?: string | null;
  helpers: HelperChoice[];
  known_hosts?: string | null;
  notes: string[];
  public_identities: string[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "HelperChoice".
 */
export interface HelperChoice {
  label: string;
  path: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Page".
 */
export interface Page {
  generation: string;
  next?: Cursor | null;
  references: Reference[];
  rows: Row[];
  shallow_boundaries: ObjectId[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Cursor".
 */
export interface Cursor {
  history: Cursor2;
  lanes: ObjectId[];
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Cursor2".
 */
export interface Cursor2 {
  generation: string;
  offset: number;
  scope: HistoryScope;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ObjectId".
 */
export interface ObjectId {
  format: ObjectFormat;
  hex: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Reference".
 */
export interface Reference {
  name: string;
  object_type: string;
  oid: ObjectId;
  peeled?: ObjectId | null;
  upstream?: string | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Row".
 */
export interface Row {
  after: ObjectId[];
  before: ObjectId[];
  commit: Commit;
  lane: number;
  tip: boolean;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Commit".
 */
export interface Commit {
  author: number[];
  author_time: number;
  committer: number[];
  committer_time: number;
  encoding?: string | null;
  message: number[];
  oid: ObjectId;
  parents: ObjectId[];
  tree: ObjectId;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ActivityReport".
 */
export interface ActivityReport {
  complete: boolean;
  issues: Issue[];
  items: ActivityEntry[];
  observed_at_ms: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ActivityEntry".
 */
export interface ActivityEntry {
  commit: Commit2;
  repository: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Commit2".
 */
export interface Commit2 {
  author: number[];
  committer_time: number;
  oid: ObjectId;
  subject: number[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OperationAuditPage".
 */
export interface OperationAuditPage {
  items: OperationAuditEntry[];
  next?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OperationAuditEntry".
 */
export interface OperationAuditEntry {
  created_at_ms: number;
  id: string;
  operation_kind: OperationAuditKind;
  record: OperationAuditRecord;
  result: OperationAuditResult;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PullOperation".
 */
export interface PullOperation {
  phase: PullPhase;
  plan: PullPlan;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PullPlan".
 */
export interface PullPlan {
  branch: string;
  config_digest: string;
  created_at_ms: number;
  id: string;
  metadata: Metadata;
  old: string;
  target: string;
  tracking_ref: string;
  workspace: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AuditEntry".
 */
export interface AuditEntry {
  created_at_ms: number;
  events: AuditPhase[];
  events_complete: boolean;
  kind: string;
  outcome: Outcome;
  subject: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AuditPhase".
 */
export interface AuditPhase {
  at_ms: number;
  new_oid?: string | null;
  phase: Phase;
  published: boolean;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Outcome".
 */
export interface Outcome {
  index_reconciled: boolean;
  new_head?: string | null;
  operation_id: string;
  phase: Phase;
  post_processing: string[];
  published: boolean;
  reason?: string | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchView".
 */
export interface BatchView {
  outcomes: Outcome[];
  record: BatchRecord;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchRecord".
 */
export interface BatchRecord {
  created_at_ms: number;
  id: string;
  issue?: Issue | null;
  items: BatchItem[];
  phase: BatchPhase;
  version: number;
  workspace: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchItem".
 */
export interface BatchItem {
  dependencies: string[];
  issue?: Issue | null;
  operation?: string | null;
  path: NativePath;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Observation".
 */
export interface Observation {
  issue?: Issue | null;
  observed_at_ms?: number | null;
  oid?: ObjectId | null;
  phase: ObservationPhase;
  plan: ObservationPlan;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ObservationPlan".
 */
export interface ObservationPlan {
  authentication?: HelperScope | null;
  authentication_profile?: ProfileBinding | null;
  config_digest: string;
  created_at_ms: number;
  destination: string;
  generation: string;
  id: string;
  local_binding?: string | null;
  local_target?: NativePath | null;
  metadata: Metadata;
  reference: string;
  remote: string;
  tools: ToolBinding[];
  transport: Transport;
  workspace: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "HelperScope".
 */
export interface HelperScope {
  account: string;
  host: string;
  path: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ProfileBinding".
 */
export interface ProfileBinding {
  id: string;
  name: string;
  revision: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchCapture".
 */
export interface FetchCapture {
  artifact?: FetchArtifact | null;
  captured_at_ms?: number | null;
  issue?: Issue | null;
  phase: FetchCapturePhase;
  plan: FetchCapturePlan;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchArtifact".
 */
export interface FetchArtifact {
  bundle_bytes: number;
  bundle_digest: string;
  object_bytes: number;
  object_count: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchCapturePlan".
 */
export interface FetchCapturePlan {
  authentication?: HelperScope | null;
  authentication_profile?: ProfileBinding | null;
  config_digest: string;
  created_at_ms: number;
  destination: string;
  expected_oid: ObjectId;
  generation: string;
  id: string;
  local_binding?: string | null;
  local_target?: NativePath | null;
  metadata: Metadata;
  observation_id: string;
  reference: string;
  remote: string;
  tools: ToolBinding[];
  transport: Transport;
  workspace: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchImport".
 */
export interface FetchImport {
  issue?: Issue | null;
  objects_imported: boolean;
  phase: FetchImportPhase;
  plan: FetchImportPlan;
  reference_status: FetchReferenceStatus;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchImportPlan".
 */
export interface FetchImportPlan {
  authentication?: HelperScope | null;
  authentication_profile?: ProfileBinding | null;
  bundle_bytes: number;
  bundle_digest: string;
  capture_id: string;
  config_digest: string;
  created_at_ms: number;
  destination: string;
  expected_oid: ObjectId;
  expected_old?: ObjectId | null;
  generation: string;
  id: string;
  local_binding?: string | null;
  local_target?: NativePath | null;
  metadata: Metadata;
  reference: string;
  remote: string;
  tools: ToolBinding[];
  tracking_ref: string;
  transport: Transport;
  workspace: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "UpstreamOperation".
 */
export interface UpstreamOperation {
  configuration: UpstreamStatus;
  issue?: Issue | null;
  phase: UpstreamPhase;
  plan: UpstreamPlan;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "UpstreamPlan".
 */
export interface UpstreamPlan {
  authentication?: HelperScope | null;
  authentication_profile?: ProfileBinding | null;
  candidate_digest: string;
  config_digest: string;
  created_at_ms: number;
  destination: string;
  expected_config: ConfigBinding;
  generation: string;
  id: string;
  local_binding?: string | null;
  local_target?: NativePath | null;
  metadata: Metadata;
  observation_id: string;
  observed_at_ms: number;
  observed_oid: ObjectId;
  reference: string;
  remote: string;
  source_oid: ObjectId;
  source_ref: string;
  tools: ToolBinding[];
  transport: Transport;
  workspace: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ConfigBinding".
 */
export interface ConfigBinding {
  attributes_digest: string;
  digest: string;
  group: number;
  identity: string;
  mode: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushCheck".
 */
export interface PushCheck {
  checked_at_ms?: number | null;
  hook_passed: boolean;
  issue?: string | null;
  phase: PushCheckPhase;
  plan: PushCheckPlan;
  published: boolean;
  source_oid: ObjectId;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushCheckPlan".
 */
export interface PushCheckPlan {
  created_at_ms: number;
  dependencies: PushDependency[];
  digest: string;
  hook?: Hook | null;
  /**
   * @minItems 2
   * @maxItems 2
   */
  hook_args: [string, string];
  hook_stdin: string;
  hooks: HookPolicy;
  id: string;
  preview: PushPreview;
  selection: PushPlanningSelection;
  transport: ObservationPlan;
  workspace: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushDependency".
 */
export interface PushDependency {
  child_observation?: string | null;
  child_observed_at_ms?: number | null;
  child_oid: ObjectId;
  child_selected: boolean;
  child_worktree?: string | null;
  gitmodules_blob?: ObjectId | null;
  issue?: string | null;
  observed_child_oid?: ObjectId | null;
  parent_worktree: string;
  path: number[];
  state: DependencyState;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Hook".
 */
export interface Hook {
  executable: boolean;
  fingerprint: string;
  framework: boolean;
  name: string;
  resolved: NativePath;
  source: NativePath;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushPreview".
 */
export interface PushPreview {
  config_digest: string;
  destination: string;
  destination_ref: string;
  generated_at_ms: number;
  generation: string;
  incoming_count: number;
  observation_id: string;
  observed_at_ms: number;
  observed_oid: ObjectId;
  outgoing: OutgoingCommit[];
  outgoing_count: number;
  outgoing_gitlinks: OutgoingGitlink[];
  outgoing_truncated: boolean;
  relation: PushRelation;
  remote: string;
  source_gitlinks: SourceGitlink[];
  source_oid: ObjectId;
  source_ref: string;
  upstream_matches: boolean;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OutgoingCommit".
 */
export interface OutgoingCommit {
  oid: ObjectId;
  subject: number[];
  subject_truncated: boolean;
  [k: string]: unknown;
}
/**
 * Unique path/child pairs present in outgoing commit trees. No remote proof.
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OutgoingGitlink".
 */
export interface OutgoingGitlink {
  example_commit: ObjectId;
  mappings: HistoricalMapping[];
  oid: ObjectId;
  path: number[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "HistoricalMapping".
 */
export interface HistoricalMapping {
  declared_url?: string | null;
  destination?: Destination | null;
  example_commit: ObjectId;
  gitmodules_blob?: ObjectId | null;
  issue?: string | null;
  resolution_base?: string | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Destination".
 */
export interface Destination {
  credentials_hidden: boolean;
  display: string;
  restrictions: string[];
  transport: Transport;
  [k: string]: unknown;
}
/**
 * A committed gitlink, without child checkout or remote reachability evidence.
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "SourceGitlink".
 */
export interface SourceGitlink {
  oid: ObjectId;
  path: number[];
  [k: string]: unknown;
}
/**
 * Explicit planning selection. Nothing in this request authorizes publication.
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushPlanningSelection".
 */
export interface PushPlanningSelection {
  children: ChildReachabilitySelection[];
  observation: string;
  source_oid: ObjectId;
  worktree: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ChildReachabilitySelection".
 */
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
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushPublication".
 */
export interface PushPublication {
  finished_at_ms?: number | null;
  issue?: Issue | null;
  may_have_published: boolean;
  object_bytes?: number | null;
  object_count?: number | null;
  observed_remote_oid?: ObjectId | null;
  phase: PushPublicationPhase;
  plan: PushPublicationPlan;
  published: boolean;
  reconciled_observation?: string | null;
  remote_state?: PushRemoteState | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushPublicationPlan".
 */
export interface PushPublicationPlan {
  batch?: PushBatchBinding | null;
  check: PushCheckPlan;
  created_at_ms: number;
  digest: string;
  id: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushBatchBinding".
 */
export interface PushBatchBinding {
  digest: string;
  id: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushBatch".
 */
export interface PushBatch {
  issue?: Issue | null;
  items: PushBatchProgress[];
  phase: PushBatchPhase;
  plan: PushBatchPlan;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushBatchProgress".
 */
export interface PushBatchProgress {
  phase: PushBatchItemPhase;
  publication?: string | null;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushBatchPlan".
 */
export interface PushBatchPlan {
  created_at_ms: number;
  dependency_plan: PushDependencyPlan;
  digest: string;
  id: string;
  selections: PushBatchSelection[];
  workspace: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushDependencyPlan".
 */
export interface PushDependencyPlan {
  /**
   * Closed cycle witness, not merely the set of transitively blocked nodes.
   */
  cycle: string[];
  dependencies: PushDependency[];
  generated_at_ms: number;
  issues: string[];
  items: PlannedPush[];
  order: string[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PlannedPush".
 */
export interface PlannedPush {
  preview: PushPreview;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushBatchSelection".
 */
export interface PushBatchSelection {
  hooks: HookPolicy;
  selection: PushPlanningSelection;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "AuditPage".
 */
export interface AuditPage {
  items: AuditEntry[];
  next?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchPage".
 */
export interface BatchPage {
  items: BatchView[];
  next?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BulkComposerState".
 */
export interface BulkComposerState {
  configurations: {
    [k: string]: BatchConfiguration;
  };
  message: string;
  sharing_enabled?: boolean;
  version: number;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchConfiguration".
 */
export interface BatchConfiguration {
  excluded: NativePath[];
  hooks: HookPolicy;
  message_source?: BatchMessageSource | null;
  mode: BatchMode;
  signing: SigningPreference;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "UpstreamComparison".
 */
export interface UpstreamComparison {
  ahead: number;
  behind: number;
  incoming: string[];
  observed_at_ms: number;
  outgoing: string[];
  upstream_tip: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Inspection".
 */
export interface Inspection {
  branch?: string | null;
  config_digest: string;
  credential_helper_configured: boolean;
  generation: string;
  issues: string[];
  observed_at_ms: number;
  proxy_configured: boolean;
  remotes: Remote[];
  ssh_command_configured: boolean;
  suggested_push_remote?: string | null;
  tls_verification_disabled: boolean;
  upstream_ref?: string | null;
  upstream_remote?: string | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Remote".
 */
export interface Remote {
  fetch: Destination[];
  fetch_refspec_count: number;
  issues: string[];
  name: string;
  origins: ConfigOrigin[];
  push: Destination[];
  push_refspec_count: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ConfigOrigin".
 */
export interface ConfigOrigin {
  file?: NativePath | null;
  scope: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ObservationPage".
 */
export interface ObservationPage {
  items: Observation[];
  next?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchCapturePage".
 */
export interface FetchCapturePage {
  items: FetchCapture[];
  next?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ChildReachability".
 */
export interface ChildReachability {
  checked_at_ms: number;
  child_config_digest: string;
  child_destination: string;
  child_generation: string;
  child_observed_at_ms: number;
  child_reference: string;
  child_remote: string;
  mapping: HistoricalMapping;
  observed_child_oid: ObjectId;
  parent: PushPreview;
  reachable: boolean;
  selection: ChildReachabilitySelection;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "PushBatchPage".
 */
export interface PushBatchPage {
  items: PushBatch[];
  next?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FetchImportPage".
 */
export interface FetchImportPage {
  items: FetchImport[];
  next?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "WorkspaceList".
 */
export interface WorkspaceList {
  active?: string | null;
  fetch_import_recovery: RemoteRecoveryNotice[];
  push_batch_recovery?: RemoteRecoveryNotice[];
  push_publication_recovery?: RemoteRecoveryNotice[];
  recovery: RecoveryNotice[];
  upstream_recovery: RemoteRecoveryNotice[];
  version_action_recovery?: RemoteRecoveryNotice[];
  workspaces: Workspace[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "RemoteRecoveryNotice".
 */
export interface RemoteRecoveryNotice {
  operation_id: string;
  workspace_id: string;
  worktree_id: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "RecoveryNotice".
 */
export interface RecoveryNotice {
  operation_id: string;
  phase: Phase;
  published: boolean;
  reason?: string | null;
  workspace_id: string;
  worktree_id: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Workspace".
 */
export interface Workspace {
  discovery: DiscoveryOptions;
  display_root: NativePath;
  id: string;
  name: string;
  root: NativePath;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "DiscoveryOptions".
 */
export interface DiscoveryOptions {
  excluded_names: string[];
  excluded_patterns: string[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "InventoryView".
 */
export interface InventoryView {
  entries: StoredWorktree[];
  monitor: MonitorStatus;
  scan?: ScanSummary | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "StoredWorktree".
 */
export interface StoredWorktree {
  availability: Availability;
  display_path: NativePath;
  id: string;
  issue?: Issue | null;
  metadata: Metadata;
  repository_id: string;
  status?: Snapshot | null;
  /**
   * Historical identity replaced at the same path by a locally inspected identity.
   */
  superseded_by?: string | null;
  untrusted: boolean;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Snapshot".
 */
export interface Snapshot {
  branch?: string | null;
  changes: Change[];
  counts: Counts;
  detached: boolean;
  generation: string;
  head?: string | null;
  head_oid?: ObjectId | null;
  /**
   * Own-index metadata only; workspace inventory compares independently inspected child HEADs.
   */
  index_gitlinks?: IndexGitlink[] | null;
  last_commit?: Commit | null;
  observed_at_ms: number;
  operations: string[];
  /**
   * None in older persisted snapshots; Some(empty) means no configured remotes.
   */
  remotes?: string[] | null;
  /**
   * Compatibility diagnostic only. Structured consumers use changes/counts.
   */
  status: string;
  tracking?: Tracking | null;
  unborn: boolean;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Change".
 */
export interface Change {
  conflict: boolean;
  head_mode: string;
  index: string;
  index_mode: string;
  kept_on_disk?: boolean | null;
  original_path?: NativePath | null;
  path: NativePath;
  submodule: string;
  worktree: string;
  worktree_mode: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Counts".
 */
export interface Counts {
  conflicted: number;
  staged: number;
  unstaged: number;
  untracked: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "IndexGitlink".
 */
export interface IndexGitlink {
  oid: ObjectId;
  path: NativePath;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Tracking".
 */
export interface Tracking {
  ahead?: number | null;
  behind?: number | null;
  comparison: string;
  fetch_freshness?: number | null;
  oid?: ObjectId | null;
  reference: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "MonitorStatus".
 */
export interface MonitorStatus {
  degraded?: string | null;
  epoch: number;
  running: boolean;
  watched: number;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ScanSummary".
 */
export interface ScanSummary {
  complete: boolean;
  issues: ScanIssue[];
  progress?: ScanProgress | null;
  skipped_caches: NativePath[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ScanIssue".
 */
export interface ScanIssue {
  error: Issue;
  path: NativePath;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ScanProgress".
 */
export interface ScanProgress {
  classified_repositories: number;
  inspected_repositories: number;
  pending_directories: number;
  phase: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "IgnoredFiles".
 */
export interface IgnoredFiles {
  complete: boolean;
  next?: number | null;
  paths: NativePath[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "GitignoreDocument".
 */
export interface GitignoreDocument {
  content: string;
  exists: boolean;
  fingerprint: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "HistoryPage".
 */
export interface HistoryPage {
  commits: Commit[];
  generation: string;
  next?: Cursor2 | null;
  observed_at_ms: number;
  references: Reference[];
  shallow: boolean;
  shallow_boundaries: ObjectId[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Diff".
 */
export interface Diff {
  complete: boolean;
  files: FileChange[];
  generation: string;
  mode: DiffMode;
  observed_at_ms: number;
  patch: number[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "FileChange".
 */
export interface FileChange {
  change: string;
  new_mode: string;
  new_oid?: ObjectId | null;
  old_mode: string;
  old_oid?: ObjectId | null;
  original_path?: NativePath | null;
  path: NativePath;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "Preview".
 */
export interface Preview {
  binary: boolean;
  bytes: number[];
  complete: boolean;
  fingerprint: string;
  kind: string;
  path: NativePath;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "DesktopState".
 */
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
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "RepositoryTab".
 */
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
 *
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "UpstreamCheckState".
 */
export interface UpstreamCheckState {
  checked: number;
  comparison?: UpstreamComparison | null;
  error?: string | null;
  generation: string;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "TrustState".
 */
export interface TrustState {
  eligible: boolean;
  grant: string;
  policy?: HookPolicy | null;
  reason?: string | null;
  validity: string;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ReviewDisplay".
 */
export interface ReviewDisplay {
  /**
   * Display correlation only, never a confirmation capability.
   */
  ai_request_fingerprint?: string | null;
  /**
   * Set only by Core for approved provider reads; defaults fail closed.
   */
  allow_in_read_only_build?: boolean;
  bulk?: BatchReview | null;
  commit?: CommitReview | null;
  content: string;
  epoch: number;
  expires_at_ms: number;
  id: string;
  operation?: ReviewedOperation | null;
  summary: string;
  title: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchReview".
 */
export interface BatchReview {
  executable: boolean;
  id: string;
  items: BatchReviewItem[];
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "BatchReviewItem".
 */
export interface BatchReviewItem {
  branch: string;
  dependencies: string[];
  hooks: HookPolicy;
  issue?: Issue | null;
  message: string;
  path: NativePath;
  selected: SelectedPath[];
  signer?: string | null;
  signing: SigningPreference;
  worktree: string;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "SelectedPath".
 */
export interface SelectedPath {
  path: NativePath;
  source: ContentSource;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "CommitReview".
 */
export interface CommitReview {
  branch: string;
  hooks: HookPolicy;
  message: string;
  selected: SelectedPath[];
  signer?: string | null;
  worktree: NativePath;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ExecutionResult".
 */
export interface ExecutionResult {
  ai_job_id?: string | null;
  ai_request_fingerprint?: string | null;
  result: unknown;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "OperationPage".
 */
export interface OperationPage {
  items: Outcome[];
  next?: number | null;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Response`'s JSON-Schema
 * via the `definition` "ActivityViewState".
 */
export interface ActivityViewState1 {
  author: string;
  mode: ActivityMode;
  period?: "week" | "today" | "month" | "year" | "custom";
  reference: string;
  selected_day?: string | null;
  since?: number | null;
  until?: number | null;
  worktree?: string | null;
}
