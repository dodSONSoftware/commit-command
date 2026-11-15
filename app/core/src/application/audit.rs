//! Read-only projections of existing journals; history never restores execution authority.
use super::*;
use crate::remote::fetch::{FetchCapture, FetchCapturePhase, FetchImport, FetchImportPhase};
use crate::remote::observation::{Observation, ObservationPhase};
use crate::remote::upstream::{UpstreamOperation, UpstreamPhase};
use rusqlite::params;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum OperationAuditKind {
    Stage,
    Unstage,
    Commit,
    BatchCommit,
    RemoteObservation,
    FetchCapture,
    FetchImport,
    UpstreamSetup,
    PushCheck,
    PushPublication,
    PushBatch,
    VersionAction,
    Pull,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum OperationAuditResult {
    Pending,
    Complete,
    Blocked,
    Cancelled,
    Interrupted,
    NeedsAttention,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct OperationAuditQuery {
    pub offset: usize,
    pub worktree: Option<String>,
    pub operation_kind: Option<OperationAuditKind>,
    pub result: Option<OperationAuditResult>,
    pub since_ms: Option<u64>,
    pub until_ms: Option<u64>,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", content = "value", rename_all = "snake_case")]
pub enum OperationAuditRecord {
    Pull(Box<crate::writes::pull::PullOperation>),
    VersionAction(Box<crate::actions::version::VersionInvocation>),
    Local(AuditEntry),
    Batch(BatchView),
    RemoteObservation(Box<Observation>),
    FetchCapture(Box<FetchCapture>),
    FetchImport(Box<FetchImport>),
    UpstreamSetup(Box<UpstreamOperation>),
    PushCheck(Box<crate::remote::push_check::PushCheck>),
    PushPublication(Box<crate::remote::push_publication::PushPublication>),
    PushBatch(Box<crate::remote::push_batch::PushBatch>),
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct OperationAuditEntry {
    pub id: String,
    pub created_at_ms: u64,
    pub operation_kind: OperationAuditKind,
    pub result: OperationAuditResult,
    pub record: OperationAuditRecord,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct OperationAuditPage {
    pub items: Vec<OperationAuditEntry>,
    pub next: Option<usize>,
}

// Filtering and ordering happen before paging across sources. No journal is rewritten.
const QUERY: &str = r#"
WITH sources AS (
  SELECT 'local' AS source, id, json_extract(payload,'$.proposal.created_at_ms') AS created,
         json_extract(payload,'$.proposal.request.kind') AS kind,
         json_extract(payload,'$.phase') AS phase, payload,
         json_extract(payload,'$.proposal.worktree_id') AS worktree
    FROM write_operations WHERE json_extract(payload,'$.proposal.workspace_id')=?1
  UNION ALL
  SELECT 'batch', substr(key,7), json_extract(value,'$.created_at_ms'),
         'batch_commit', json_extract(value,'$.phase'), value, NULL
    FROM state WHERE key LIKE 'batch:%' AND json_extract(value,'$.workspace')=?1
  UNION ALL
  SELECT 'remote', substr(key,20), json_extract(value,'$.value.plan.created_at_ms'),
         'remote_observation', json_extract(value,'$.value.phase'), value,
         json_extract(value,'$.value.plan.worktree')
    FROM state WHERE key LIKE 'remote-observation:%' AND json_extract(value,'$.value.plan.workspace')=?1
  UNION ALL
  SELECT 'fetch', substr(key,15), json_extract(value,'$.value.plan.created_at_ms'),
         'fetch_capture', json_extract(value,'$.value.phase'), value,
         json_extract(value,'$.value.plan.worktree')
    FROM state WHERE key LIKE 'fetch-capture:%' AND json_extract(value,'$.value.plan.workspace')=?1
  UNION ALL
  SELECT 'import', substr(key,14), json_extract(value,'$.value.plan.created_at_ms'),
         'fetch_import', json_extract(value,'$.value.phase'), value,
         json_extract(value,'$.value.plan.worktree')
    FROM state WHERE key LIKE 'fetch-import:%' AND json_extract(value,'$.value.plan.workspace')=?1
  UNION ALL
  SELECT 'pull', substr(key,6), json_extract(value,'$.plan.created_at_ms'),
         'pull', json_extract(value,'$.phase'), value,
         json_extract(value,'$.plan.worktree')
    FROM state WHERE key LIKE 'pull:%' AND json_extract(value,'$.plan.workspace')=?1
  UNION ALL
  SELECT 'upstream', substr(key,10), json_extract(value,'$.value.plan.created_at_ms'),
         'upstream_setup', json_extract(value,'$.value.phase'), value,
         json_extract(value,'$.value.plan.worktree')
    FROM state WHERE key LIKE 'upstream:%' AND json_extract(value,'$.value.plan.workspace')=?1
  UNION ALL
  SELECT 'push_check', substr(key,12), json_extract(value,'$.value.plan.created_at_ms'),
         'push_check', json_extract(value,'$.value.phase'), value,
         json_extract(value,'$.value.plan.worktree')
    FROM state WHERE key LIKE 'push-check:%' AND json_extract(value,'$.value.plan.workspace')=?1
  UNION ALL
  SELECT 'push_publication', substr(key,18), json_extract(value,'$.value.plan.created_at_ms'),
         'push_publication', json_extract(value,'$.value.phase'), value,
         json_extract(value,'$.value.plan.check.worktree')
    FROM state WHERE key LIKE 'push-publication:%' AND json_extract(value,'$.value.plan.check.workspace')=?1
  UNION ALL
  SELECT 'push_batch', substr(key,12), json_extract(value,'$.value.plan.created_at_ms'),
         'push_batch', json_extract(value,'$.value.phase'), value, NULL
    FROM state WHERE key LIKE 'push-batch:%' AND json_extract(value,'$.value.plan.workspace')=?1
  UNION ALL
  SELECT 'version_action', substr(key,16), json_extract(value,'$.value.plan.created_at_ms'),
         'version_action', json_extract(value,'$.value.phase'), value,
         json_extract(value,'$.value.plan.worktree')
    FROM state WHERE key LIKE 'version-action:%' AND json_extract(value,'$.value.plan.workspace')=?1
), classified AS (
  SELECT *, CASE
    WHEN source='version_action' AND phase='proposed' AND id IS NOT ?17 THEN 'interrupted'
    WHEN source='version_action' AND (phase='applied' OR (phase='reconciled' AND json_extract(payload,'$.value.observed')='applied')) THEN 'complete'
    WHEN source='push_batch' AND (phase='executing' OR (phase='ready' AND json_extract(payload,'$.session')<>?16)) THEN 'interrupted'
    WHEN source='push_batch' AND phase='ready' THEN 'pending'
    WHEN source='local' AND phase IN ('proposed','approved') AND id IS NOT ?8 THEN 'interrupted'
    WHEN source='batch' AND (phase='executing' OR (phase='proposed' AND id IS NOT ?9)) THEN 'interrupted'
    WHEN source='remote' AND (phase='running' OR (phase='proposed' AND id IS NOT ?10)) THEN 'interrupted'
    WHEN source='fetch' AND (phase='running' OR (phase='proposed' AND id IS NOT ?11)) THEN 'interrupted'
    WHEN source='import' AND phase='proposed' AND id IS NOT ?12 THEN 'interrupted'
    WHEN source='upstream' AND phase='proposed' AND id IS NOT ?13 THEN 'interrupted'
    WHEN source='push_check' AND (phase='running' OR (phase='proposed' AND id IS NOT ?14)) THEN 'interrupted'
    WHEN source='push_publication' AND phase IN ('checking','preparing') THEN 'interrupted'
    WHEN source='push_publication' AND phase='proposed' AND id IS NOT ?15 THEN 'interrupted'
    WHEN source='push_publication' AND phase='reconciled' AND json_extract(payload,'$.value.remote_state')='approved_source_present' THEN 'complete'
    WHEN source='pull' AND phase='running' THEN 'interrupted'
    WHEN source='pull' AND phase='not_applied' THEN 'blocked'
    WHEN phase='complete' THEN 'complete'
    WHEN phase='blocked' THEN 'blocked'
    WHEN phase IN ('cancelled','cancelled_before_publication','aborted') THEN 'cancelled'
    WHEN phase='interrupted' THEN 'interrupted'
    WHEN phase IN ('proposed','approved') THEN 'pending'
    ELSE 'needs_attention' END AS result
  FROM sources
)
SELECT source,id,created,kind,result,
       CASE WHEN length(CAST(payload AS BLOB))<=4194304 THEN payload ELSE NULL END
FROM classified
WHERE (?2 IS NULL OR worktree=?2 OR (source='batch' AND EXISTS (
  SELECT 1 FROM json_each(payload,'$.items') WHERE json_extract(value,'$.worktree')=?2)) OR (source='push_batch' AND EXISTS (SELECT 1 FROM json_each(payload,'$.value.plan.selections') WHERE json_extract(value,'$.selection.worktree')=?2)))
  AND (?3 IS NULL OR kind=?3) AND (?4 IS NULL OR result=?4)
  AND (?5 IS NULL OR created>=?5) AND (?6 IS NULL OR created<=?6)
ORDER BY created DESC,source,id LIMIT 51 OFFSET ?7
"#;

fn name<T: Serialize>(value: Option<T>) -> Result<Option<String>> {
    value
        .map(|v| {
            let encoded = serde_json::to_value(v)?;
            encoded
                .as_str()
                .map(str::to_owned)
                .ok_or_else(|| invalid("Invalid audit filter"))
        })
        .transpose()
}
fn decoded<T: serde::de::DeserializeOwned>(value: &str) -> Result<T> {
    serde_json::from_value(serde_json::Value::String(value.into())).map_err(Error::from)
}
impl Application {
    pub(super) fn operation_audit(
        &mut self,
        workspace: &str,
        query: OperationAuditQuery,
    ) -> Result<OperationAuditPage> {
        self.active(workspace)?;
        if query.offset > 1_000_000
            || query.since_ms.is_some_and(|v| v > i64::MAX as u64)
            || query.until_ms.is_some_and(|v| v > i64::MAX as u64)
            || query
                .since_ms
                .zip(query.until_ms)
                .is_some_and(|(a, b)| a > b)
        {
            return Err(invalid("Invalid operation audit range or offset"));
        }
        if let Some(worktree) = &query.worktree {
            // Scope by stored IDs so removed/unavailable checkouts remain inspectable.
            Uuid::parse_str(worktree).map_err(|_| invalid("Invalid audit worktree ID"))?;
        }
        let (
            mut write,
            mut batch,
            mut remote,
            mut fetch,
            mut import,
            mut upstream,
            mut push_check,
            mut publication,
        ) = (None, None, None, None, None, None, None, None);
        if let Some(pending) = self.pending.as_ref().filter(|p| self.review(&p.id).is_ok()) {
            match &pending.action {
                review::Action::PushCheck(p) => push_check = Some(p.id.clone()),
                review::Action::PushPublication(p) => {
                    publication = Some(p.id.clone());
                    push_check = Some(p.check.id.clone());
                }
                review::Action::Write(p) => write = Some(p.operation_id.clone()),
                review::Action::Batch(p) => batch = Some(p.id.clone()),
                review::Action::RemoteObservation(p) => remote = Some(p.id.clone()),
                review::Action::FetchCapture(p) => fetch = Some(p.transport.id.clone()),
                review::Action::FetchImport(p) => import = Some(p.transport.id.clone()),
                review::Action::UpstreamSetup(p) => upstream = Some(p.transport.id.clone()),
                _ => {}
            }
        }
        let version = self
            .pending
            .as_ref()
            .filter(|p| self.review(&p.id).is_ok())
            .and_then(|p| {
                if let review::Action::Version(plan) = &p.action {
                    Some(plan.id.clone())
                } else {
                    None
                }
            });
        let kind = name(query.operation_kind)?;
        let result = name(query.result)?;
        let batch_session = self.writes.push_batch_session().to_owned();
        let mut rows = Vec::new();
        let mut more = false;
        {
            let mut statement = self.writes.workspace.connection().prepare(QUERY)?;
            let records = statement.query_map(
                params![
                    workspace,
                    query.worktree,
                    kind,
                    result,
                    query.since_ms.map(|v| v as i64),
                    query.until_ms.map(|v| v as i64),
                    query.offset as i64,
                    write,
                    batch,
                    remote,
                    fetch,
                    import,
                    upstream,
                    push_check,
                    publication,
                    batch_session,
                    version
                ],
                |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, i64>(2)?,
                        r.get::<_, String>(3)?,
                        r.get::<_, String>(4)?,
                        r.get::<_, Option<String>>(5)?,
                    ))
                },
            )?;
            let mut size = 0;
            for row in records {
                let row = row?;
                if rows.len() == 50 {
                    more = true;
                    break;
                }
                let length = row.5.as_ref().map(String::len).ok_or_else(|| {
                    Error::with_kind(ErrorKind::OutputLimit, "Stored audit record exceeds 4 MiB")
                })?;
                if size + length > 4 * 1024 * 1024 {
                    more = true;
                    break;
                }
                size += length;
                rows.push(row);
            }
        }
        let mut items = Vec::new();
        let mut size = 0;
        for (source, id, created, kind, result, payload) in rows {
            let payload = payload.ok_or_else(|| invalid("Missing audit record"))?;
            let created =
                u64::try_from(created).map_err(|_| invalid("Invalid stored audit time"))?;
            let operation_kind = decoded(&kind)?;
            let result = decoded(&result)?;
            let record = match source.as_str() {
                "version_action" => {
                    let mut item = self.writes.version_audit_detail(&payload)?;
                    if item.plan.id != id
                        || item.plan.workspace.0 != workspace
                        || item.plan.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent version Action audit record"));
                    }
                    if result == OperationAuditResult::Interrupted {
                        item.phase = crate::actions::version::VersionPhase::Interrupted;
                    }
                    OperationAuditRecord::VersionAction(Box::new(item))
                }
                "local" => {
                    let detail = self.writes.application_audit_detail(&payload)?;
                    if detail.outcome.operation_id != id
                        || detail.created_at_ms != created
                        || !matches!(
                            operation_kind,
                            OperationAuditKind::Stage
                                | OperationAuditKind::Unstage
                                | OperationAuditKind::Commit
                        )
                    {
                        return Err(invalid("Inconsistent local audit record"));
                    }
                    OperationAuditRecord::Local(detail)
                }
                "batch" => {
                    let mut record: BatchRecord = serde_json::from_str(&payload)?;
                    if record.version != 1 {
                        return Err(Error::with_kind(
                            ErrorKind::NewerSchema,
                            "Unsupported batch record",
                        ));
                    }
                    if record.id != id
                        || record.workspace.0 != workspace
                        || record.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent batch audit record"));
                    }
                    if result == OperationAuditResult::Interrupted {
                        record.phase = BatchPhase::Interrupted;
                    }
                    OperationAuditRecord::Batch(self.batch_view(record)?)
                }
                "remote" => {
                    let mut observation = self.writes.observation_audit_detail(&payload)?;
                    if observation.plan.id != id
                        || observation.plan.workspace.0 != workspace
                        || observation.plan.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent observation audit record"));
                    }
                    if result == OperationAuditResult::Interrupted {
                        observation.phase = ObservationPhase::Interrupted;
                    }
                    OperationAuditRecord::RemoteObservation(Box::new(observation))
                }
                "fetch" => {
                    let mut capture = self.writes.capture_audit_detail(&payload)?;
                    if capture.plan.transport.id != id
                        || capture.plan.transport.workspace.0 != workspace
                        || capture.plan.transport.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent fetch audit record"));
                    }
                    if result == OperationAuditResult::Interrupted {
                        capture.phase = FetchCapturePhase::Interrupted;
                    }
                    OperationAuditRecord::FetchCapture(Box::new(capture))
                }
                "import" => {
                    let mut item = self.writes.import_audit_detail(&payload)?;
                    if item.plan.transport.id != id
                        || item.plan.transport.workspace.0 != workspace
                        || item.plan.transport.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent import audit record"));
                    }
                    if result == OperationAuditResult::Interrupted {
                        item.phase = FetchImportPhase::Interrupted;
                    }
                    OperationAuditRecord::FetchImport(Box::new(item))
                }
                "push_batch" => {
                    let item = self.writes.push_batch_audit_detail(&payload)?;
                    if item.plan.id != id
                        || item.plan.workspace.0 != workspace
                        || item.plan.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent guided push queue audit record"));
                    }
                    OperationAuditRecord::PushBatch(Box::new(item))
                }
                "push_publication" => {
                    let mut item = self.writes.publication_audit_detail(&payload)?;
                    if item.plan.id != id
                        || item.plan.check.workspace.0 != workspace
                        || item.plan.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent push publication audit record"));
                    }
                    if result == OperationAuditResult::Interrupted {
                        item.phase =
                            crate::remote::push_publication::PushPublicationPhase::Interrupted;
                    }
                    OperationAuditRecord::PushPublication(Box::new(item))
                }
                "push_check" => {
                    let mut item = self.writes.push_check_audit_detail(&payload)?;
                    if item.plan.id != id
                        || item.plan.workspace.0 != workspace
                        || item.plan.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent pre-push check audit record"));
                    }
                    if result == OperationAuditResult::Interrupted {
                        item.phase = crate::remote::push_check::PushCheckPhase::Interrupted;
                    }
                    OperationAuditRecord::PushCheck(Box::new(item))
                }
                "pull" => {
                    let operation: crate::writes::pull::PullOperation =
                        serde_json::from_str(&payload)?;
                    if operation.plan.id != id
                        || operation.plan.workspace.0 != workspace
                        || operation.plan.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent Pull audit record"));
                    }
                    OperationAuditRecord::Pull(Box::new(operation))
                }
                "upstream" => {
                    let mut item = self.writes.upstream_audit_detail(&payload)?;
                    if item.plan.transport.id != id
                        || item.plan.transport.workspace.0 != workspace
                        || item.plan.transport.created_at_ms != created
                    {
                        return Err(invalid("Inconsistent upstream audit record"));
                    }
                    if result == OperationAuditResult::Interrupted {
                        item.phase = UpstreamPhase::Interrupted;
                    }
                    OperationAuditRecord::UpstreamSetup(Box::new(item))
                }
                _ => return Err(invalid("Unknown audit source")),
            };
            let entry = OperationAuditEntry {
                id,
                created_at_ms: created,
                operation_kind,
                result,
                record,
            };
            let length = serde_json::to_vec(&entry)?.len();
            if size + length > 8 * 1024 * 1024 {
                if items.is_empty() {
                    return Err(Error::with_kind(
                        ErrorKind::OutputLimit,
                        "Audit detail exceeds 8 MiB",
                    ));
                }
                more = true;
                break;
            }
            size += length;
            items.push(entry);
        }
        let next = more.then_some(query.offset + items.len());
        Ok(OperationAuditPage { items, next })
    }
}
