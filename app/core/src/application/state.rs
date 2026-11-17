use super::*;
use rusqlite::{params, OptionalExtension};
use std::collections::BTreeMap;
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RepositoryTab {
    pub worktree: String,
    #[serde(default)]
    pub pinned: bool,
    /// Compatibility mirror; DesktopState.repository_view is authoritative.
    pub view: String,
    pub path: Option<NativePath>,
    pub commit: Option<String>,
    pub parent: Option<String>,
    pub source: ContentSource,
    pub scroll: f64,
    pub filter: String,
}
impl Default for RepositoryTab {
    fn default() -> Self {
        Self {
            worktree: String::new(),
            pinned: false,
            view: "changes".into(),
            path: None,
            commit: None,
            parent: None,
            source: ContentSource::WorkingTree,
            scroll: 0.,
            filter: String::new(),
        }
    }
}
#[derive(Debug, Default, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OverviewFilter {
    #[default]
    All,
    Modified,
    Staged,
    Unstaged,
    Untracked,
    Conflicted,
    Ahead,
    Behind,
    Issues,
}
#[derive(Debug, Default, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OverviewDensity {
    #[default]
    Comfortable,
    Compact,
}
/// Additive string variants preserve version-1 path/changes navigation records.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OverviewSort {
    Path,
    PathDesc,
    Name,
    NameDesc,
    Branch,
    BranchDesc,
    Staged,
    StagedDesc,
    Unstaged,
    UnstagedDesc,
    Untracked,
    UntrackedDesc,
    Conflicts,
    ConflictsDesc,
    Ahead,
    AheadDesc,
    Behind,
    BehindDesc,
    LastCommit,
    LastCommitDesc,
    Trust,
    TrustDesc,
    Status,
    StatusDesc,
    Changes,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ActivityViewState {
    pub mode: ActivityMode,
    #[serde(default)]
    pub period: ActivityPeriod,
    #[serde(default)]
    pub selected_day: Option<String>,
    pub worktree: Option<String>,
    pub author: String,
    pub reference: String,
    pub since: Option<u64>,
    pub until: Option<u64>,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ActivityMode {
    #[default]
    Timeline,
    Lanes,
    Heatmap,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ActivityPeriod {
    #[default]
    Week,
    Today,
    Month,
    Year,
    Custom,
}
impl ActivityViewState {
    fn validate(&self) -> Result<()> {
        let dates_valid = match (self.since, self.until) {
            (None, None) => true,
            (Some(first), Some(last)) => {
                first <= last
                    && last <= 253_402_300_799
                    && last - first < 400 * 86400
                    && first % 86400 == 0
                    && last % 86400 == 86399
            }
            _ => false,
        };
        let selected_day_valid = self.selected_day.as_ref().is_none_or(|day| {
            day.len() == 10
                && day.bytes().enumerate().all(|(i, c)| {
                    if i == 4 || i == 7 {
                        c == b'-'
                    } else {
                        c.is_ascii_digit()
                    }
                })
        });
        if (matches!(self.period, ActivityPeriod::Custom) && self.since.is_none())
            || !selected_day_valid
            || !dates_valid
            || self.author.len() > 512
            || self.reference.len() > 1024
            || self.author.contains('\0')
            || self.reference.contains('\0')
            || self
                .worktree
                .as_ref()
                .is_some_and(|id| id.is_empty() || id.len() > 4096 || id.contains('\0'))
        {
            return Err(invalid("Invalid Activity navigation filters"));
        }
        Ok(())
    }
}
#[derive(Debug, Default, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WorkspaceDestination {
    #[default]
    Repositories,
    Activity,
    Operations,
    BulkCommit,
}
/// Last observed upstream state for presentation only; never a write capability.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct UpstreamCheckState {
    pub generation: String,
    pub checked: u64,
    pub comparison: Option<crate::writes::UpstreamComparison>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DesktopState {
    #[serde(default)]
    pub destination: WorkspaceDestination,
    pub version: u32,
    /// Shared view; per-tab views are compatibility mirrors of this selection.
    #[serde(default)]
    pub repository_view: Option<String>,
    pub tabs: Vec<RepositoryTab>,
    pub active_tab: Option<String>,
    pub selected: Vec<String>,
    pub drafts: BTreeMap<String, String>,
    #[serde(default)]
    pub upstream_checks: BTreeMap<String, UpstreamCheckState>,
    pub filter: String,
    pub layout: String,
    pub sort: OverviewSort,
    #[serde(default)]
    pub attention: OverviewFilter,
    #[serde(default)]
    pub collapsed: Vec<String>,
    #[serde(default)]
    pub density: OverviewDensity,
    #[serde(default)]
    pub overview_details: bool,
    #[serde(default)]
    pub overview_calendar_collapsed: bool,
    #[serde(default)]
    pub overview_hide_zero_days: bool,
    #[serde(default)]
    pub sidebar_collapsed: bool,
    #[serde(default)]
    pub activity: ActivityViewState,
    pub theme: String,
    pub sidebar_width: u32,
    pub inspector_width: u32,
}
impl Default for DesktopState {
    fn default() -> Self {
        Self {
            destination: WorkspaceDestination::default(),
            version: 1,
            repository_view: None,
            tabs: Vec::new(),
            active_tab: None,
            selected: Vec::new(),
            drafts: BTreeMap::new(),
            upstream_checks: BTreeMap::new(),
            filter: String::new(),
            layout: "table".into(),
            sort: OverviewSort::Path,
            attention: OverviewFilter::All,
            collapsed: Vec::new(),
            density: OverviewDensity::Comfortable,
            overview_details: false,
            overview_calendar_collapsed: false,
            overview_hide_zero_days: false,
            sidebar_collapsed: false,
            activity: ActivityViewState::default(),
            theme: "system".into(),
            sidebar_width: 240,
            inspector_width: 400,
        }
    }
}
impl DesktopState {
    pub(super) fn normalize_repository_view(&mut self) {
        let view = self
            .repository_view
            .clone()
            .or_else(|| {
                self.tabs
                    .iter()
                    .find(|tab| Some(&tab.worktree) == self.active_tab.as_ref())
                    .or_else(|| self.tabs.first())
                    .map(|tab| tab.view.clone())
            })
            .unwrap_or_else(|| "changes".into());
        for tab in &mut self.tabs {
            tab.view = view.clone();
        }
        self.repository_view = Some(view);
    }
}
pub(super) fn migrate(writes: &mut ControlledWrites) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    let dir = writes.workspace.data_directory().to_path_buf();
    let version: u32 =
        writes
            .workspace
            .connection()
            .pragma_query_value(None, "user_version", |r| r.get(0))?;
    if version == 2 {
        writes.workspace.migration_backup(2)?;
        let db = writes.workspace.connection();
        let backup = dir.join(format!("state.pre-m3-{}.db", Uuid::new_v4()));
        db.backup(
            rusqlite::MAIN_DB,
            &backup,
            None::<fn(rusqlite::backup::Progress)>,
        )?;
        std::fs::set_permissions(&backup, std::fs::Permissions::from_mode(0o600))?;
        std::fs::File::open(&backup)?.sync_all()?;
        std::fs::File::open(&dir)?.sync_all()?;
        let tx = db.transaction()?;
        tx.execute_batch("CREATE TABLE desktop_state(workspace_id TEXT PRIMARY KEY,payload TEXT NOT NULL); CREATE INDEX write_operations_workspace ON write_operations(json_extract(payload,'$.proposal.workspace_id')); PRAGMA user_version=3;")?;
        tx.commit()?;
    } else if version != 3 {
        return Err(Error::with_kind(
            ErrorKind::NewerSchema,
            "Unsupported desktop schema",
        ));
    }
    writes.workspace.connection().execute_batch("CREATE INDEX IF NOT EXISTS write_operations_workspace ON write_operations(json_extract(payload,'$.proposal.workspace_id'));")?;
    Ok(())
}
pub(super) fn load(writes: &mut ControlledWrites, id: &WorkspaceId) -> Result<DesktopState> {
    let raw: Option<String> = writes
        .workspace
        .connection()
        .query_row(
            "SELECT payload FROM desktop_state WHERE workspace_id=?1",
            [&id.0],
            |r| r.get(0),
        )
        .optional()?;
    let mut state = raw
        .map(|s| serde_json::from_str::<DesktopState>(&s))
        .transpose()?
        .unwrap_or_default();
    validate(&state)?;
    state.normalize_repository_view();
    Ok(state)
}
pub(super) fn validate(s: &DesktopState) -> Result<()> {
    s.activity.validate()?;
    if s.upstream_checks.len() > 10_000
        || s.upstream_checks.iter().any(|(id, check)| {
            id.is_empty()
                || id.len() > 4096
                || id.contains('\0')
                || check.generation.len() > 256
                || check.checked > 253_402_300_799_999
                || (check.comparison.is_none() && check.error.is_none())
                || check
                    .error
                    .as_ref()
                    .is_some_and(|error| error.len() > 4096 || error.contains('\0'))
                || check.comparison.as_ref().is_some_and(|comparison| {
                    comparison.upstream_tip.len() > 64
                        || comparison.observed_at_ms > 253_402_300_799_999
                        || comparison.incoming.len() > 50
                        || comparison.outgoing.len() > 50
                        || comparison
                            .incoming
                            .iter()
                            .chain(&comparison.outgoing)
                            .any(|line| line.len() > 4096 || line.contains('\0'))
                })
        })
    {
        return Err(invalid("Invalid or oversized upstream presentation state"));
    }

    if s.version != 1 {
        return Err(Error::with_kind(
            ErrorKind::NewerSchema,
            "Unsupported navigation schema",
        ));
    }
    if s.repository_view
        .as_ref()
        .is_some_and(|view| !["changes", "history", "remotes"].contains(&view.as_str()))
        || !(180..=420).contains(&s.sidebar_width)
        || !(240..=800).contains(&s.inspector_width)
        || s.collapsed.len() > 10_000
        || s.collapsed
            .iter()
            .any(|key| key.is_empty() || key.len() > 4096 || key.contains('\0'))
        || s.collapsed
            .iter()
            .collect::<std::collections::BTreeSet<_>>()
            .len()
            != s.collapsed.len()
        || s.tabs.len() > 100
        || s.selected.len() > 10000
        || s.drafts.len() > 100
        || !["system", "light", "dark"].contains(&s.theme.as_str())
        || !["table", "tree"].contains(&s.layout.as_str())
        || s.tabs.iter().any(|t| {
            !["changes", "history", "remotes"].contains(&t.view.as_str())
                || !t.scroll.is_finite()
                || t.scroll < 0.
        })
        || s.drafts.values().any(|s| s.len() > 512 * 1024)
        || serde_json::to_vec(s)?.len() > 2 * 1024 * 1024
    {
        return Err(invalid("Invalid or oversized navigation state"));
    }
    let unique = s
        .tabs
        .iter()
        .map(|t| &t.worktree)
        .collect::<std::collections::BTreeSet<_>>();
    if unique.len() != s.tabs.len()
        || s.active_tab.as_ref().is_some_and(|id| !unique.contains(id))
        || s.selected
            .iter()
            .collect::<std::collections::BTreeSet<_>>()
            .len()
            != s.selected.len()
    {
        return Err(invalid("Duplicate or invalid tab/selection state"));
    }
    for tab in &s.tabs {
        if let Some(path) = &tab.path {
            path.relative()?;
        }
    }
    Ok(())
}
pub(super) fn save(
    writes: &mut ControlledWrites,
    id: &WorkspaceId,
    s: &DesktopState,
) -> Result<()> {
    validate(s)?;
    let mut s = s.clone();
    s.normalize_repository_view();
    writes.workspace.connection().execute("INSERT INTO desktop_state(workspace_id,payload) VALUES(?1,?2) ON CONFLICT(workspace_id) DO UPDATE SET payload=excluded.payload",params![id.0,serde_json::to_string(&s)?])?;
    Ok(())
}

/// Native presentation geometry in physical desktop coordinates. Never an IPC request.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WindowPlacement {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}
impl WindowPlacement {
    fn validate(&self) -> Result<()> {
        if self.x.unsigned_abs() > 100_000
            || self.y.unsigned_abs() > 100_000
            || !(200..=32_768).contains(&self.width)
            || !(200..=32_768).contains(&self.height)
        {
            return Err(invalid("Invalid native window placement"));
        }
        Ok(())
    }
}

impl Application {
    pub fn ui_scale_percent(&mut self) -> Result<u16> {
        let value: Option<String> = self
            .writes
            .workspace
            .connection()
            .query_row(
                "SELECT value FROM state WHERE key='ui_scale_percent'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        let percent = value
            .map(|raw| {
                raw.parse::<u16>()
                    .map_err(|_| invalid("Invalid saved UI scale"))
            })
            .transpose()?
            .unwrap_or(100);
        if !(75..=200).contains(&percent) || !percent.is_multiple_of(5) {
            return Err(invalid(
                "UI scale must be 75–200 percent in increments of five",
            ));
        }
        Ok(percent)
    }
    pub fn save_ui_scale_percent(&mut self, percent: u16) -> Result<()> {
        if !(75..=200).contains(&percent) || !percent.is_multiple_of(5) {
            return Err(invalid(
                "UI scale must be 75–200 percent in increments of five",
            ));
        }
        self.writes.workspace.connection().execute(
            "INSERT OR REPLACE INTO state(key,value) VALUES('ui_scale_percent',?1)",
            [percent.to_string()],
        )?;
        Ok(())
    }
    pub fn window_placement(&mut self) -> Result<Option<WindowPlacement>> {
        let raw: Option<String> = self
            .writes
            .workspace
            .connection()
            .query_row(
                "SELECT value FROM state WHERE key='native_window_placement'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        let placement = raw
            .map(|s| serde_json::from_str::<WindowPlacement>(&s))
            .transpose()?;
        if let Some(p) = &placement {
            p.validate()?;
        }
        Ok(placement)
    }
    pub fn save_window_placement(&mut self, placement: WindowPlacement) -> Result<()> {
        placement.validate()?;
        self.writes.workspace.connection().execute(
            "INSERT OR REPLACE INTO state(key,value) VALUES('native_window_placement',?1)",
            [serde_json::to_string(&placement)?],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod sort_tests {
    use super::*;
    #[test]
    fn legacy_sort_values_remain_compatible_and_unknown_values_fail_closed() {
        let mut value = serde_json::to_value(DesktopState::default()).unwrap();
        value.as_object_mut().unwrap().remove("attention");
        value.as_object_mut().unwrap().remove("collapsed");
        value.as_object_mut().unwrap().remove("density");
        value.as_object_mut().unwrap().remove("sidebar_collapsed");
        value.as_object_mut().unwrap().remove("activity");
        for (raw, expected) in [
            ("path", OverviewSort::Path),
            ("changes", OverviewSort::Changes),
            ("last_commit_desc", OverviewSort::LastCommitDesc),
        ] {
            value["sort"] = serde_json::json!(raw);
            let restored: DesktopState = serde_json::from_value(value.clone()).unwrap();
            assert_eq!(restored.sort, expected);
            assert_eq!(restored.attention, OverviewFilter::All);
            assert!(restored.collapsed.is_empty());
            assert_eq!(restored.density, OverviewDensity::Comfortable);
            assert!(!restored.sidebar_collapsed);
            assert!(matches!(restored.activity.mode, ActivityMode::Timeline));
            assert!(restored.activity.since.is_none());
            validate(&restored).unwrap();
            assert_eq!(serde_json::to_value(restored).unwrap()["sort"], raw);
        }
        value["sort"] = serde_json::json!("unsupported");
        assert!(serde_json::from_value::<DesktopState>(value).is_err());
    }
    #[test]
    fn activity_navigation_requires_bounded_paired_utc_days_and_text() {
        let mut state = DesktopState::default();
        for (since, until) in [
            (Some(0), None),
            (None, Some(86399)),
            (Some(86400), Some(86399)),
            (Some(1), Some(86399)),
            (Some(0), Some(86400)),
            (Some(0), Some(400 * 86400)),
            (Some(253_402_300_800), Some(253_402_387_199)),
        ] {
            state.activity.since = since;
            state.activity.until = until;
            assert!(validate(&state).is_err());
        }
        state.activity.since = Some(0);
        state.activity.until = Some(400 * 86400 - 1);
        validate(&state).unwrap();
        state.activity.author = "a".repeat(513);
        assert!(validate(&state).is_err());
        state.activity.author.clear();
        state.activity.reference = "bad\0reference".into();
        assert!(validate(&state).is_err());
        let mut raw = serde_json::to_value(DesktopState::default()).unwrap();
        raw["activity"]["mode"] = serde_json::json!("unknown");
        assert!(serde_json::from_value::<DesktopState>(raw).is_err());
    }
    #[test]
    fn activity_period_and_day_are_additive_and_validated() {
        let mut raw = serde_json::to_value(DesktopState::default()).unwrap();
        raw["activity"].as_object_mut().unwrap().remove("period");
        raw["activity"]
            .as_object_mut()
            .unwrap()
            .remove("selected_day");
        let mut state: DesktopState = serde_json::from_value(raw).unwrap();
        assert!(matches!(state.activity.period, ActivityPeriod::Week));
        assert!(state.activity.selected_day.is_none());
        state.activity.period = ActivityPeriod::Today;
        validate(&state).unwrap();
        let saved = serde_json::to_value(&state).unwrap();
        assert_eq!(saved["activity"]["period"], "today");
        state.activity.period = ActivityPeriod::Year;
        state.activity.selected_day = Some("2024-02-29".into());
        validate(&state).unwrap();
        state.activity.selected_day = Some("invalid".into());
        assert!(validate(&state).is_err());
        state.activity.selected_day = None;
        state.activity.period = ActivityPeriod::Custom;
        assert!(validate(&state).is_err());
    }
    #[test]
    fn collapse_state_is_bounded_and_cannot_duplicate_keys() {
        let mut state = DesktopState::default();
        for keys in [
            vec![String::new()],
            vec!["nul\0key".into()],
            vec!["x".repeat(4097)],
            vec!["/same".into(), "/same".into()],
        ] {
            state.collapsed = keys;
            assert!(validate(&state).is_err());
        }
        state.collapsed = (0..10_000).map(|n| format!("/group-{n}")).collect();
        validate(&state).unwrap();
        state.collapsed.push("/overflow".into());
        assert!(validate(&state).is_err());
    }
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum TextareaField {
    CommitMessage,
    CommitSubject,
    CommitBody,
    BulkMessage,
    BulkSubject,
    BulkBody,
    AiSystem,
    AiStop,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(default, deny_unknown_fields)]
pub struct AppPreferences {
    pub textarea_heights: BTreeMap<TextareaField, u16>,
    pub scoped_textarea_heights: BTreeMap<String, BTreeMap<TextareaField, u16>>,
    pub generation_timeout_seconds: u16,
}
impl Default for AppPreferences {
    fn default() -> Self {
        Self {
            textarea_heights: BTreeMap::new(),
            scoped_textarea_heights: BTreeMap::new(),
            generation_timeout_seconds: 60,
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum PreferenceChange {
    TextareaHeight {
        field: TextareaField,
        height: u16,
        #[serde(default)]
        scope: Option<String>,
    },
    GenerationTimeout {
        seconds: u16,
    },
}
impl AppPreferences {
    fn validate(&self) -> Result<()> {
        if !(1..=3600).contains(&self.generation_timeout_seconds)
            || self
                .textarea_heights
                .values()
                .any(|h| !(48..=4096).contains(h))
        {
            return Err(invalid("Invalid application preference value"));
        }
        if self.scoped_textarea_heights.len() > 4096
            || self.scoped_textarea_heights.iter().any(|(scope, fields)| {
                scope.is_empty()
                    || scope.len() > 256
                    || scope.contains('\0')
                    || fields.values().any(|height| !(48..=4096).contains(height))
            })
        {
            return Err(invalid("Invalid scoped textarea dimensions"));
        }
        Ok(())
    }
}
impl Application {
    pub fn app_preferences(&mut self) -> Result<AppPreferences> {
        let raw: Option<String> = self
            .writes
            .workspace
            .connection()
            .query_row(
                "SELECT value FROM state WHERE key='app_preferences'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        let preferences = raw
            .map(|s| serde_json::from_str::<AppPreferences>(&s))
            .transpose()?
            .unwrap_or_default();
        preferences.validate()?;
        Ok(preferences)
    }
    pub fn save_app_preference(&mut self, change: PreferenceChange) -> Result<AppPreferences> {
        let mut preferences = self.app_preferences()?;
        match change {
            PreferenceChange::TextareaHeight {
                field,
                height,
                scope,
            } => {
                if let Some(scope) = scope {
                    preferences
                        .scoped_textarea_heights
                        .entry(scope)
                        .or_default()
                        .insert(field, height);
                } else {
                    preferences.textarea_heights.insert(field, height);
                }
            }
            PreferenceChange::GenerationTimeout { seconds } => {
                preferences.generation_timeout_seconds = seconds
            }
        }
        preferences.validate()?;
        self.writes.workspace.connection().execute(
            "INSERT OR REPLACE INTO state(key,value) VALUES('app_preferences',?1)",
            [serde_json::to_string(&preferences)?],
        )?;
        Ok(preferences)
    }
    pub fn settings_window_placement(&mut self) -> Result<Option<WindowPlacement>> {
        let raw: Option<String> = self
            .writes
            .workspace
            .connection()
            .query_row(
                "SELECT value FROM state WHERE key='settings_window_placement'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        let placement = raw
            .map(|s| serde_json::from_str::<WindowPlacement>(&s))
            .transpose()?;
        if let Some(p) = &placement {
            p.validate()?;
        }
        Ok(placement)
    }
    pub fn save_settings_window_placement(&mut self, placement: WindowPlacement) -> Result<()> {
        placement.validate()?;
        self.writes.workspace.connection().execute(
            "INSERT OR REPLACE INTO state(key,value) VALUES('settings_window_placement',?1)",
            [serde_json::to_string(&placement)?],
        )?;
        Ok(())
    }
}
