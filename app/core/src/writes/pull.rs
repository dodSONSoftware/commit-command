//! Reviewed offline fast-forward of a clean worktree to its fetched upstream.
use super::*;
use crate::inspection::Metadata;
use schemars::JsonSchema;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PullPhase {
    Running,
    Complete,
    NotApplied,
    NeedsAttention,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct PullPlan {
    pub id: String,
    pub workspace: WorkspaceId,
    pub worktree: WorktreeId,
    pub metadata: Metadata,
    pub branch: String,
    pub tracking_ref: String,
    pub old: String,
    pub target: String,
    pub config_digest: String,
    pub created_at_ms: u64,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct PullOperation {
    pub plan: PullPlan,
    pub phase: PullPhase,
}
impl ControlledWrites {
    fn pull_state(&self, metadata: &Metadata) -> Result<(String, String)> {
        let (_, _, branch, head) = policy::preflight(metadata, &self.options)?;
        let root = metadata.root.to_path()?;
        let snapshot = inspection::snapshot_with_options(&root, &self.options.process)?;
        if !snapshot.changes.is_empty() {
            return Err(unsupported(
                "Pull requires a clean working tree and index, including untracked files",
            ));
        }
        let (_, config, _) = adapter::config_snapshot(
            &root,
            &self.options.process,
            self.options.global_config.as_deref(),
        )?;
        if config.keys().any(|key| key.starts_with("filter.")) {
            return Err(unsupported(
                "Pull with configured external content filters is unsupported",
            ));
        }
        Ok((
            branch,
            head.ok_or_else(|| unsupported("Pull requires an existing local commit"))?,
        ))
    }

    fn save_pull(&mut self, operation: &PullOperation) -> Result<()> {
        self.workspace.connection().execute(
            "INSERT OR REPLACE INTO state(key,value) VALUES(?1,?2)",
            params![
                format!("pull:{}", operation.plan.id),
                serde_json::to_string(operation)?
            ],
        )?;
        Ok(())
    }

    // Reconcile observed state only. Never replay an interrupted checkout.
    pub(super) fn ensure_pull_resolved(&mut self, common: &str) -> Result<()> {
        let raws = {
            let mut query = self.workspace.connection().prepare(
                "SELECT value FROM state WHERE key LIKE 'pull:%' AND json_extract(value,'$.plan.metadata.common_binding')=?1 AND json_extract(value,'$.phase') IN ('running','needs_attention')",
            )?;
            let rows = query
                .query_map([common], |row| row.get::<_, String>(0))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            rows
        };
        for raw in raws {
            let mut operation: PullOperation = serde_json::from_str(&raw)?;
            let state = self.pull_state(&operation.plan.metadata);
            operation.phase = match state {
                Ok((branch, head)) if branch == operation.plan.branch && head == operation.plan.target => PullPhase::Complete,
                Ok((branch, head)) if branch == operation.plan.branch && head == operation.plan.old => PullPhase::NotApplied,
                _ => return Err(fail(ErrorKind::Busy, "An interrupted Pull needs attention. Inspect the working tree, index, HEAD and Git lock files before another write. No update will be replayed.")),
            };
            self.save_pull(&operation)?;
        }
        Ok(())
    }

    pub(crate) fn propose_pull(
        &mut self,
        workspace: &WorkspaceId,
        entry: &crate::workspace::StoredWorktree,
    ) -> Result<PullPlan> {
        let _common = crate::locking::ExclusiveLock::acquire(
            File::open(entry.metadata.common_dir.to_path()?)?,
            "Shared repository is write-locked",
        )?;
        self.ensure_fetch_import_resolved(&entry.metadata.common_binding, None)?;
        self.ensure_upstream_resolved(&entry.metadata.common_binding, None)?;
        self.ensure_local_writes_resolved(&entry.metadata.common_binding)?;
        let (branch, old) = self.pull_state(&entry.metadata)?;
        let root = entry.metadata.root.to_path()?;
        let inspection = self.application_remotes(entry, &self.options.process)?;
        let remote = inspection
            .upstream_remote
            .ok_or_else(|| unsupported("Configure an upstream before pulling"))?;
        let reference = inspection
            .upstream_ref
            .and_then(|r| r.strip_prefix("refs/heads/").map(str::to_owned))
            .ok_or_else(|| unsupported("Pull requires a branch upstream"))?;
        let tracking_ref = format!("refs/remotes/{remote}/{reference}");
        let target = adapter::text(adapter::run(
            &root,
            &[
                "rev-parse",
                "--verify",
                &format!("{tracking_ref}^{{commit}}"),
            ],
            None,
            None,
            None,
            None,
            &self.options.process,
        )?)?;
        let ancestor = adapter::git(
            &root,
            &inspection::strings(&["merge-base", "--is-ancestor", &old, &target]),
            None,
            None,
            None,
            None,
            &self.options.process,
        )?;
        if !ancestor.status.success() {
            return Err(unsupported("Pull requires a fast-forward. The local branch is ahead or has diverged from its fetched upstream."));
        }
        for commit in [&old, &target] {
            let tree = adapter::run(
                &root,
                &["ls-tree", "-r", "-z", commit],
                None,
                None,
                None,
                None,
                &self.options.process,
            )?;
            if tree
                .split(|b| *b == 0)
                .any(|row| row.starts_with(b"160000 "))
            {
                return Err(unsupported(
                    "Pull for repositories containing submodules is not yet supported",
                ));
            }
        }
        Ok(PullPlan {
            id: Uuid::new_v4().to_string(),
            workspace: workspace.clone(),
            worktree: entry.id.clone(),
            metadata: entry.metadata.clone(),
            branch,
            tracking_ref,
            old,
            target,
            config_digest: inspection.config_digest,
            created_at_ms: now_ms(),
        })
    }

    pub(crate) fn execute_pull(
        &mut self,
        plan: &PullPlan,
        cancellation: inspection::Cancellation,
    ) -> Result<PullOperation> {
        let previous = std::mem::replace(&mut self.options.process.cancellation, cancellation);
        let result = self.execute_pull_inner(plan);
        self.options.process.cancellation = previous;
        result
    }
    fn execute_pull_inner(&mut self, plan: &PullPlan) -> Result<PullOperation> {
        let entry = self.entry(&plan.workspace, &plan.worktree)?;
        let fresh = self.propose_pull(&plan.workspace, &entry)?;
        if fresh.branch != plan.branch
            || fresh.old != plan.old
            || fresh.target != plan.target
            || fresh.tracking_ref != plan.tracking_ref
            || fresh.config_digest != plan.config_digest
            || serde_json::to_vec(&fresh.metadata)? != serde_json::to_vec(&plan.metadata)?
        {
            return Err(fail(
                ErrorKind::StaleReview,
                "Pull source or working tree changed. Review again.",
            ));
        }
        let _common = crate::locking::ExclusiveLock::acquire(
            File::open(plan.metadata.common_dir.to_path()?)?,
            "Shared repository is write-locked",
        )?;
        self.ensure_fetch_import_resolved(&plan.metadata.common_binding, None)?;
        self.ensure_upstream_resolved(&plan.metadata.common_binding, None)?;
        self.ensure_local_writes_resolved(&plan.metadata.common_binding)?;
        if self.pull_state(&plan.metadata)? != (plan.branch.clone(), plan.old.clone()) {
            return Err(fail(ErrorKind::StaleReview, "Pull source changed"));
        }
        let root = plan.metadata.root.to_path()?;
        let current = self.application_remotes(&entry, &self.options.process)?;
        let target = adapter::text(adapter::run(
            &root,
            &[
                "rev-parse",
                "--verify",
                &format!("{}^{{commit}}", plan.tracking_ref),
            ],
            None,
            None,
            None,
            None,
            &self.options.process,
        )?)?;
        if current.config_digest != plan.config_digest || target != plan.target {
            return Err(fail(
                ErrorKind::StaleReview,
                "Fetched upstream changed. Review Pull again.",
            ));
        }
        let mut operation = PullOperation {
            plan: plan.clone(),
            phase: PullPhase::Running,
        };
        self.save_pull(&operation)?;
        let root = plan.metadata.root.to_path()?;
        let result = adapter::run(
            &root,
            &[
                "merge",
                "--ff-only",
                "--no-edit",
                "--no-stat",
                "--no-overwrite-ignore",
                &plan.target,
            ],
            None,
            None,
            None,
            None,
            &self.options.process,
        );
        // Even cancellation can arrive after Git publishes. Inspect with a fresh token.
        let previous = std::mem::take(&mut self.options.process.cancellation);
        let state = self.pull_state(&plan.metadata);
        self.options.process.cancellation = previous;
        operation.phase = match state {
            Ok((branch, head)) if branch == plan.branch && head == plan.target => {
                PullPhase::Complete
            }
            Ok((branch, head)) if branch == plan.branch && head == plan.old => {
                PullPhase::NotApplied
            }
            _ => PullPhase::NeedsAttention,
        };
        self.save_pull(&operation)?;
        if operation.phase == PullPhase::NotApplied {
            result?;
        }
        Ok(operation)
    }
}
