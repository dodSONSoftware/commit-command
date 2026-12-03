#[path = "support/scope_recovery.rs"]
mod scope_recovery;
mod support;
use gitfleet_core::{application::*, domain::*, inspection::Cancellation, writes::*, ErrorKind};
use serde_json::json;
use std::{fs, path::Path};
use support::{tree_bytes, Fixture};
fn fixture_options(f: &Fixture) -> Options {
    let global = f.root.join("global.config");
    if !global.exists() {
        fs::write(&global, b"").unwrap();
    }
    let home = f.root.join("signer-home");
    if !home.exists() {
        fs::create_dir(&home).unwrap();
    }
    Options {
        global_config: Some(global),
        signer_home: Some(home),
        ..Options::default()
    }
}
fn setup() -> (Fixture, Application, String, String) {
    let f = Fixture::new();
    f.commit_file();
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let picker = app.register_directory(&f.repo).unwrap();
    app.request(
        app.epoch(),
        Request::Create {
            name: "M3".into(),
            picker,
        },
    )
    .unwrap();
    let Data::Workspaces(w) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    let ws = w.active.unwrap();
    let Data::Inventory(i) = app
        .request(
            app.epoch(),
            Request::Inventory {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let wt = i.entries[0].id.0.clone();
    (f, app, ws, wt)
}
#[test]
fn ui_scale_is_app_wide_bounded_and_survives_reopen_without_changing_repositories() {
    let f = Fixture::new();
    f.commit_file();
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let before = tree_bytes(&f.repo);
    assert_eq!(app.ui_scale_percent().unwrap(), 100);
    app.save_ui_scale_percent(125).unwrap();
    for invalid in [0, 74, 76, 201, u16::MAX] {
        assert!(app.save_ui_scale_percent(invalid).is_err());
    }
    app.reset_presentation().unwrap();
    assert_eq!(app.ui_scale_percent().unwrap(), 125);
    drop(app);
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    assert_eq!(app.ui_scale_percent().unwrap(), 125);
    app.save_ui_scale_percent(75).unwrap();
    app.save_ui_scale_percent(200).unwrap();
    app.save_ui_scale_percent(100).unwrap();
    assert_eq!(before, tree_bytes(&f.repo));
}
fn ai_import_archive(f: &Fixture, name: &str) -> std::path::PathBuf {
    use gitfleet_core::ai::{change::Change, config::*, store::Snapshot};
    use sha2::{Digest, Sha256};
    let settings = Settings::default();
    let settings = settings
        .changed(
            &settings.revision,
            Change::Connection(ConnectionDraft {
                id: None,
                name: "Source connection".into(),
                provider: Provider::Ollama,
                endpoint: "http://127.0.0.1:11434/".into(),
                timeout_ms: 2000,
                authentication: Default::default(),
            }),
        )
        .unwrap();
    let settings = settings
        .changed(
            &settings.revision,
            Change::Profile(ProfileDraft {
                id: None,
                name: "Source profile".into(),
                connection: settings.connections[0].id.clone(),
                model: "fixture-model".into(),
                system_message: "Exact source instructions\n\n".into(),
                parameters: Default::default(),
                template: settings.templates[0].id.clone(),
                context_bytes: 16384,
            }),
        )
        .unwrap();
    let settings = settings
        .changed(
            &settings.revision,
            Change::Assign {
                scope: Scope::Application,
                profile: Some(settings.profiles[0].id.clone()),
            },
        )
        .unwrap();
    let settings = settings
        .changed(
            &settings.revision,
            Change::Instructions {
                scope: Scope::Application,
                text: "Imported application instructions\n\n".into(),
            },
        )
        .unwrap();
    let snapshot = Snapshot {
        fingerprint: format!(
            "{:x}",
            Sha256::digest(serde_json::to_vec(&settings).unwrap())
        ),
        settings,
    };
    let destination = gitfleet_core::backup::publication::Destination::private_child(
        &fs::canonicalize(&f.root).unwrap(),
        "portable",
    )
    .unwrap();
    gitfleet_core::ai::portability::publish(
        &snapshot,
        &destination,
        name,
        1,
        &Cancellation::default(),
    )
    .unwrap();
    f.root.join("portable").join(name)
}
fn ai_import_choices(source: &AiImportSource) -> gitfleet_core::ai::import::Choices {
    use gitfleet_core::ai::import::{Choice, Choices};
    Choices {
        connections: source
            .settings
            .connections
            .iter()
            .map(|value| {
                (
                    value.id.clone(),
                    Choice::Rename {
                        name: format!("Imported {}", value.name),
                    },
                )
            })
            .collect(),
        templates: source
            .settings
            .templates
            .iter()
            .map(|value| {
                (
                    value.id.clone(),
                    Choice::Rename {
                        name: format!("Imported {}", value.name),
                    },
                )
            })
            .collect(),
        profiles: source
            .settings
            .profiles
            .iter()
            .map(|value| {
                (
                    value.id.clone(),
                    Choice::Rename {
                        name: format!("Imported {}", value.name),
                    },
                )
            })
            .collect(),
        ..Choices::default()
    }
}
fn ai_import_preview(app: &mut Application, source: &AiImportSource) -> AiImportPreview {
    let Data::AiImportPreview(preview) = app
        .request(
            app.epoch(),
            Request::PreviewAiImport {
                source: source.source.clone(),
                choices: ai_import_choices(source),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    preview
}
fn ai_import_review(app: &mut Application, preview: &AiImportPreview) -> ReviewDisplay {
    let Data::Review(review) = app
        .request(
            app.epoch(),
            Request::ReviewAiImport {
                preview: preview.preview.clone(),
                fingerprint: preview.fingerprint.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    review
}
#[test]
fn ai_import_is_inert_until_native_confirmation_and_retains_verified_safety_state() {
    let (f, mut app, ws, wt) = setup();
    let mut navigation = DesktopState::default();
    navigation
        .drafts
        .insert(wt, "Manual subject  \n\nExact body\n\n".into());
    app.request(
        app.epoch(),
        Request::SaveState {
            workspace: ws.clone(),
            state: navigation.clone(),
        },
    )
    .unwrap();
    let before = tree_bytes(&f.repo);
    let path = ai_import_archive(&f, "source.zip");
    let archive_before = fs::read(&path).unwrap();
    let source = app.register_ai_import(&path).unwrap();
    let preview = ai_import_preview(&mut app, &source);
    assert!(!f.root.join("state/ai").exists());
    let review = ai_import_review(&mut app, &preview);
    assert!(review.allow_in_read_only_build);
    let observed_now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as u64;
    assert!(review.expires_at_ms <= observed_now + 300_000);
    assert!(review
        .summary
        .contains("No provider request or credential-store access"));
    assert!(review.content.contains(&preview.fingerprint));
    let (capability, _) = app.begin_confirmation(&review.id).unwrap();
    assert!(app.begin_confirmation(&review.id).is_err());
    assert_eq!(
        app.confirm(capability, false, Cancellation::default())
            .unwrap_err()
            .kind,
        ErrorKind::Cancelled
    );
    assert!(!f.root.join("state/ai").exists());
    assert!(!f.root.join("state/ai-import-safety").exists());
    let preview = ai_import_preview(&mut app, &source);
    let review = ai_import_review(&mut app, &preview);
    assert!(app
        .request(
            app.epoch(),
            Request::ReviewAiImport {
                preview: preview.preview.clone(),
                fingerprint: preview.fingerprint.clone()
            }
        )
        .is_err());
    let (capability, _) = app.begin_confirmation(&review.id).unwrap();
    let result = app
        .confirm(capability, true, Cancellation::default())
        .unwrap();
    let saved = gitfleet_core::ai::store::load(&f.root.join("state")).unwrap();
    assert_eq!(
        serde_json::to_value(&saved.settings).unwrap(),
        serde_json::to_value(&preview.candidate).unwrap()
    );
    assert_ne!(saved.fingerprint, preview.current_fingerprint);
    let safety: NativePath =
        serde_json::from_value(result["ai_import"]["safety_backup"].clone()).unwrap();
    let safety = gitfleet_core::backup::archive::ValidatedArchive::inspect(
        fs::File::open(safety.to_path().unwrap()).unwrap(),
        &Cancellation::default(),
    )
    .unwrap();
    let old = gitfleet_core::ai::portability::preview(safety, &Cancellation::default()).unwrap();
    assert!(old.settings.connections.is_empty());
    assert_eq!(old.settings.templates.len(), 1);
    assert!(app
        .request(
            app.epoch(),
            Request::InspectAiImport {
                source: source.source.clone()
            }
        )
        .is_err());
    app.shutdown().unwrap();
    drop(app);
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let Data::State(restored) = app
        .request(app.epoch(), Request::LoadState { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(restored.drafts, navigation.drafts);
    assert_eq!(fs::read(&path).unwrap(), archive_before);
    assert_eq!(
        gitfleet_core::ai::store::load(&f.root.join("state"))
            .unwrap()
            .fingerprint,
        saved.fingerprint
    );
    assert!(app
        .request(
            app.epoch(),
            Request::InspectAiImport {
                source: source.source
            }
        )
        .is_err());
    let database = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
    assert_eq!(
        database
            .query_row("SELECT count(*) FROM write_trust", [], |r| r
                .get::<_, u32>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        database
            .query_row("SELECT count(*) FROM write_operations", [], |r| r
                .get::<_, u32>(0))
            .unwrap(),
        0
    );
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn ai_import_revalidates_archive_and_current_settings_before_review_and_apply() {
    for change in [
        "archive_before_review",
        "archive_after_review",
        "settings_after_review",
    ] {
        let (f, mut app, _ws, _wt) = setup();
        let before = tree_bytes(&f.repo);
        let path = ai_import_archive(&f, "source.zip");
        let source = app.register_ai_import(&path).unwrap();
        let preview = ai_import_preview(&mut app, &source);
        if change == "archive_before_review" {
            let different = ai_import_archive(&f, "different.zip");
            fs::copy(different, &path).unwrap();
            assert!(app
                .request(
                    app.epoch(),
                    Request::ReviewAiImport {
                        preview: preview.preview,
                        fingerprint: preview.fingerprint
                    }
                )
                .is_err());
        } else {
            let review = ai_import_review(&mut app, &preview);
            let (capability, _) = app.begin_confirmation(&review.id).unwrap();
            if change == "archive_after_review" {
                let different = ai_import_archive(&f, "different.zip");
                fs::copy(different, &path).unwrap();
            } else {
                let current = gitfleet_core::ai::store::load(&f.root.join("state")).unwrap();
                app.request(
                    app.epoch(),
                    Request::SaveAiSettings {
                        fingerprint: current.fingerprint,
                        revision: current.settings.revision,
                        change: gitfleet_core::ai::change::Change::Concurrency {
                            global: 2,
                            per_connection: 1,
                        },
                    },
                )
                .unwrap();
            }
            assert_eq!(
                app.confirm(capability, true, Cancellation::default())
                    .unwrap_err()
                    .kind,
                ErrorKind::StaleReview
            );
        }
        assert!(!f.root.join("state/ai-import-safety").exists());
        assert!(gitfleet_core::ai::store::load(&f.root.join("state"))
            .unwrap()
            .settings
            .connections
            .is_empty());
        assert_eq!(before, tree_bytes(&f.repo));
    }
}

#[test]
fn ai_import_cancellation_safety_failure_and_context_replacement_cannot_activate() {
    for failure in [
        "cancel",
        "safety",
        "context",
        "new_source",
        "new_invalid_source",
        "new_preview",
        "new_invalid_preview",
    ] {
        let (f, mut app, _ws, _wt) = setup();
        let path = ai_import_archive(&f, "source.zip");
        let source = app.register_ai_import(&path).unwrap();
        let preview = ai_import_preview(&mut app, &source);
        let review = ai_import_review(&mut app, &preview);
        let (capability, _) = app.begin_confirmation(&review.id).unwrap();
        let cancel = Cancellation::default();
        match failure {
            "cancel" => cancel.cancel(),
            "safety" => fs::write(
                f.root.join("state/ai-import-safety"),
                b"blocked destination",
            )
            .unwrap(),
            "context" => app.reset_presentation().unwrap(),
            "new_source" => {
                app.register_ai_import(&path).unwrap();
            }
            "new_invalid_source" => {
                let invalid = f.root.join("invalid.zip");
                fs::write(&invalid, b"not a ZIP").unwrap();
                assert!(app.register_ai_import(&invalid).is_err());
                assert!(app
                    .request(
                        app.epoch(),
                        Request::InspectAiImport {
                            source: source.source.clone()
                        }
                    )
                    .is_err());
            }
            "new_preview" => {
                ai_import_preview(&mut app, &source);
            }
            "new_invalid_preview" => {
                assert!(app
                    .request(
                        app.epoch(),
                        Request::PreviewAiImport {
                            source: source.source.clone(),
                            choices: Default::default()
                        }
                    )
                    .is_err());
            }
            _ => unreachable!(),
        }
        assert!(app.confirm(capability, true, cancel).is_err());
        assert!(!f.root.join("state/ai").exists());
        assert!(gitfleet_core::ai::store::load(&f.root.join("state"))
            .unwrap()
            .settings
            .connections
            .is_empty());
    }
}

#[test]
fn ai_import_save_failure_preserves_the_complete_old_generation() {
    use std::os::unix::fs::PermissionsExt;
    let (f, mut app, _ws, _wt) = setup();
    let current = gitfleet_core::ai::store::load(&f.root.join("state")).unwrap();
    app.request(
        app.epoch(),
        Request::SaveAiSettings {
            fingerprint: current.fingerprint,
            revision: current.settings.revision,
            change: gitfleet_core::ai::change::Change::Concurrency {
                global: 2,
                per_connection: 1,
            },
        },
    )
    .unwrap();
    let before = gitfleet_core::ai::store::load(&f.root.join("state")).unwrap();
    let path = ai_import_archive(&f, "source.zip");
    let source = app.register_ai_import(&path).unwrap();
    let preview = ai_import_preview(&mut app, &source);
    let review = ai_import_review(&mut app, &preview);
    let (capability, _) = app.begin_confirmation(&review.id).unwrap();
    fs::set_permissions(f.root.join("state/ai"), fs::Permissions::from_mode(0o500)).unwrap();
    let result = app.confirm(capability, true, Cancellation::default());
    fs::set_permissions(f.root.join("state/ai"), fs::Permissions::from_mode(0o700)).unwrap();
    assert!(result.is_err());
    assert_eq!(
        gitfleet_core::ai::store::load(&f.root.join("state"))
            .unwrap()
            .fingerprint,
        before.fingerprint
    );
    assert_eq!(
        fs::read_dir(f.root.join("state/ai-import-safety"))
            .unwrap()
            .count(),
        1
    );
}

#[test]
fn ai_import_mapped_repository_is_reinspected_before_apply() {
    use gitfleet_core::ai::{config::Scope, import::ScopeMapping};
    let (f, mut app, ws, wt) = setup();
    let path = ai_import_archive(&f, "source.zip");
    let source = app.register_ai_import(&path).unwrap();
    let mut choices = ai_import_choices(&source);
    choices.scopes.push(ScopeMapping {
        source: Scope::Application,
        target: Some(Scope::Repository {
            workspace: WorkspaceId(ws),
            worktree: WorktreeId(wt),
        }),
        replace_assignment: false,
        replace_instructions: false,
        profile: None,
    });
    let Data::AiImportPreview(preview) = app
        .request(
            app.epoch(),
            Request::PreviewAiImport {
                source: source.source,
                choices,
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let review = ai_import_review(&mut app, &preview);
    let (capability, _) = app.begin_confirmation(&review.id).unwrap();
    let before = tree_bytes(&f.repo);
    fs::rename(f.repo.join(".git"), f.repo.join("saved-control")).unwrap();
    let result = app.confirm(capability, true, Cancellation::default());
    fs::rename(f.repo.join("saved-control"), f.repo.join(".git")).unwrap();
    assert!(result.is_err());
    assert!(!f.root.join("state/ai-import-safety").exists());
    assert!(!f.root.join("state/ai").exists());
    assert_eq!(before, tree_bytes(&f.repo));
}
#[test]
fn ai_export_requires_native_destination_and_current_saved_fingerprint() {
    use gitfleet_core::backup::archive::ValidatedArchive;
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    let (f, mut app, _ws, _wt) = setup();
    let before = tree_bytes(&f.repo);
    let Data::AiSettings(snapshot) = app
        .request(app.epoch(), Request::AiSettings {})
        .unwrap()
        .data
    else {
        panic!()
    };
    let bare = f.root.join("bare.git");
    f.git(&["init", "--bare", "-q", bare.to_str().unwrap()]);
    for blocked in [&f.repo, &f.root.join("state"), &bare, &bare.join("objects")] {
        let picker = app.register_directory(blocked).unwrap();
        assert!(app
            .request(
                app.epoch(),
                Request::ExportAiSettings {
                    picker,
                    fingerprint: snapshot.fingerprint.clone()
                }
            )
            .is_err());
        assert!(!blocked.join("Commit Command Backups").exists());
    }
    let picker = app.register_directory(&f.root).unwrap();
    assert!(app
        .request(
            app.epoch(),
            Request::ExportAiSettings {
                picker: picker.clone(),
                fingerprint: "stale".into()
            }
        )
        .is_err());
    assert!(!f.root.join("Commit Command Backups").exists());
    let mode = fs::metadata(&f.root).unwrap().mode();
    let Data::AiExport(export) = app
        .request(
            app.epoch(),
            Request::ExportAiSettings {
                picker: picker.clone(),
                fingerprint: snapshot.fingerprint.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(app
        .request(
            app.epoch(),
            Request::ExportAiSettings {
                picker,
                fingerprint: snapshot.fingerprint
            }
        )
        .is_err());
    let path = export.path.to_path().unwrap();
    let archive =
        ValidatedArchive::inspect(fs::File::open(&path).unwrap(), &Cancellation::default())
            .unwrap();
    assert_eq!(archive.manifest_fingerprint(), export.manifest_fingerprint);
    assert_eq!(
        fs::metadata(&path).unwrap().permissions().mode() & 0o777,
        0o600
    );
    assert_eq!(
        fs::metadata(path.parent().unwrap()).unwrap().mode() & 0o777,
        0o700
    );
    assert_eq!(fs::metadata(&f.root).unwrap().mode(), mode);
    assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
    assert!(!f.root.join("state/ai").exists());
    assert_eq!(before, tree_bytes(&f.repo));
}
#[test]
fn migration_archive_failure_prevents_schema_change_and_success_retains_old_schema() {
    use gitfleet_core::backup::archive::{Kind, ValidatedArchive};
    let f = Fixture::new();
    let state = f.root.join("state");
    drop(ControlledWrites::open(&state, fixture_options(&f)).unwrap());
    fs::write(state.join("migration-backups"), b"blocked destination").unwrap();
    assert!(Application::open(&state, fixture_options(&f)).is_err());
    let database = rusqlite::Connection::open(state.join("state.db")).unwrap();
    assert_eq!(
        database
            .pragma_query_value(None, "user_version", |r| r.get::<_, u32>(0))
            .unwrap(),
        2
    );
    assert_eq!(
        database
            .query_row(
                "SELECT count(*) FROM sqlite_master WHERE name='desktop_state'",
                [],
                |r| r.get::<_, u32>(0)
            )
            .unwrap(),
        0
    );
    drop(database);
    fs::remove_file(state.join("migration-backups")).unwrap();
    let mut app = Application::open(&state, fixture_options(&f)).unwrap();
    app.shutdown().unwrap();
    drop(app);
    let paths = fs::read_dir(state.join("migration-backups"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect::<Vec<_>>();
    assert_eq!(paths.len(), 1);
    let archive =
        ValidatedArchive::inspect(fs::File::open(&paths[0]).unwrap(), &Cancellation::default())
            .unwrap();
    assert_eq!(archive.manifest().kind, Kind::Migration);
    assert_eq!(archive.manifest().database_schema, Some(2));
    assert!(fs::read_dir(&state).unwrap().any(|entry| {
        let name = entry.unwrap().file_name();
        name.to_string_lossy().starts_with("state.pre-m3-")
            && name.to_string_lossy().ends_with(".db")
    }));
    let database = rusqlite::Connection::open(state.join("state.db")).unwrap();
    assert_eq!(
        database
            .pragma_query_value(None, "user_version", |r| r.get::<_, u32>(0))
            .unwrap(),
        3
    );
    assert!(!state.join("ai").exists());
}
fn trust(app: &mut Application, ws: &str, wt: &str) {
    let Data::Review(r) = app
        .request(
            app.epoch(),
            Request::ReviewTrust {
                workspace: ws.into(),
                worktrees: vec![wt.into()],
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let (cap, _) = app.begin_confirmation(&r.id).unwrap();
    app.confirm(cap, true, Cancellation::default()).unwrap();
}
#[test]
fn scoped_reads_and_contracts_preserve_every_repository_byte() {
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    for request in [
        Request::Inventory {
            workspace: ws.clone(),
        },
        Request::Refresh {
            workspace: ws.clone(),
            worktree: wt.clone(),
        },
        Request::History {
            workspace: ws.clone(),
            worktree: wt.clone(),
            cursor: None,
        },
        Request::TrustStatus {
            workspace: ws.clone(),
        },
    ] {
        app.request(app.epoch(), request).unwrap();
    }
    assert_eq!(before, tree_bytes(&f.repo));
    assert!(serde_json::from_value::<Request>(
        serde_json::json!({"kind":"execute","approved":true})
    )
    .is_err());
    assert!(serde_json::from_value::<Request>(
        serde_json::json!({"kind":"workspaces","shell":"evil"})
    )
    .is_err());
    assert!(app
        .request(
            app.epoch(),
            Request::History {
                workspace: "foreign".into(),
                worktree: wt,
                cursor: None
            }
        )
        .is_err());
    assert!(Application::request_schema()
        .to_string()
        .contains("additionalProperties"));
}
#[test]
fn native_capability_is_required_decline_replay_and_context_changes_fail_closed() {
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    let Data::Review(r) = app
        .request(
            app.epoch(),
            Request::ReviewTrust {
                workspace: ws.clone(),
                worktrees: vec![wt.clone()],
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(app.begin_confirmation("forged").is_err());
    let (cap, _) = app.begin_confirmation(&r.id).unwrap();
    assert!(app.begin_confirmation(&r.id).is_err());
    assert_eq!(
        app.confirm(cap, false, Cancellation::default())
            .unwrap_err()
            .kind,
        ErrorKind::Cancelled
    );
    assert!(app.review(&r.id).is_err());
    assert_eq!(before, tree_bytes(&f.repo));
    trust(&mut app, &ws, &wt);
    fs::write(f.repo.join("file.txt"), b"M3 approved\n").unwrap();
    let Data::Review(r) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws.clone(),
                worktree: wt.clone(),
                request: WriteRequest::Commit {
                    selected: vec![SelectedPath {
                        path: NativePath::from_path(Path::new("file.txt")),
                        source: ContentSource::WorkingTree,
                    }],
                    message: "M3 exact message".into(),
                    hooks: HookPolicy::Execute,
                    signing: SigningPreference::Configured,
                },
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let before = tree_bytes(&f.repo);
    let (cap, _) = app.begin_confirmation(&r.id).unwrap();
    assert_eq!(before, tree_bytes(&f.repo));
    let out = app.confirm(cap, true, Cancellation::default()).unwrap();
    assert_eq!(out["phase"], "complete");
    assert_eq!(f.git(&["show", "HEAD:file.txt"]), b"M3 approved\n");
    assert!(app.review(&r.id).is_err());
}
#[test]
fn navigation_migration_restart_and_newer_data_are_preserved() {
    let (f, mut app, ws, wt) = setup();
    let mut state = DesktopState {
        sort: OverviewSort::LastCommitDesc,
        attention: OverviewFilter::Conflicted,
        density: OverviewDensity::Compact,
        sidebar_collapsed: true,
        collapsed: vec!["/parent".into()],
        activity: ActivityViewState {
            mode: ActivityMode::Heatmap,
            worktree: Some(wt.clone()),
            author: "Fixture".into(),
            reference: "refs/heads/main".into(),
            since: Some(1_709_164_800),
            until: Some(1_709_251_199),
            selected_day: Some("2024-02-29".into()),
            period: ActivityPeriod::Custom,
        },
        ..DesktopState::default()
    };
    state.tabs.push(RepositoryTab {
        worktree: wt.clone(),
        pinned: true,
        view: "history".into(),
        ..RepositoryTab::default()
    });
    state.drafts.insert(wt.clone(), "draft".into());
    state.selected.push(wt);
    app.request(
        app.epoch(),
        Request::SaveState {
            workspace: ws.clone(),
            state: state.clone(),
        },
    )
    .unwrap();
    drop(app);
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let Data::State(restored) = app
        .request(
            app.epoch(),
            Request::LoadState {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(restored.tabs[0].pinned);
    assert_eq!(restored.drafts, state.drafts);
    assert_eq!(restored.sort, OverviewSort::LastCommitDesc);
    assert_eq!(restored.attention, OverviewFilter::Conflicted);
    assert_eq!(restored.density, OverviewDensity::Compact);
    assert!(restored.sidebar_collapsed);
    assert_eq!(restored.collapsed, vec!["/parent"]);
    assert_eq!(restored.tabs[0].view, "history");
    assert_eq!(
        serde_json::to_value(&restored.activity).unwrap(),
        serde_json::to_value(&state.activity).unwrap()
    );
    state.version = 999;
    assert!(app
        .request(
            app.epoch(),
            Request::SaveState {
                workspace: ws.clone(),
                state
            }
        )
        .is_err());
    drop(app);
    let ws = gitfleet_core::workspace::WorkspaceService::open(&f.root.join("state")).unwrap();
    assert_eq!(ws.list().len(), 1);
    assert!(fs::read_dir(f.root.join("state")).unwrap().any(|p| p
        .unwrap()
        .file_name()
        .to_string_lossy()
        .starts_with("state.pre-m3-")));
}
#[test]
fn workspace_switch_invalidates_reviews_and_old_epoch_and_stops_old_watchers() {
    let (_f, mut app, ws, wt) = setup();
    let Data::Review(r) = app
        .request(
            app.epoch(),
            Request::ReviewTrust {
                workspace: ws.clone(),
                worktrees: vec![wt],
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let (cap, _) = app.begin_confirmation(&r.id).unwrap();
    let old = app.epoch();
    app.request(
        old,
        Request::Activate {
            workspace: ws.clone(),
        },
    )
    .unwrap();
    assert!(app.confirm(cap, true, Cancellation::default()).is_err());
    assert!(app
        .request(old, Request::Inventory { workspace: ws })
        .is_err());
    app.shutdown().unwrap();
    assert!(app.review(&r.id).is_err());
}
#[test]
fn notification_reconciliation_detects_external_edits_without_writes() {
    let (f, mut app, ws, wt) = setup();
    fs::write(f.repo.join("file.txt"), b"external\n").unwrap();
    let before = tree_bytes(&f.repo);
    let start = std::time::Instant::now();
    let mut changed = false;
    while start.elapsed() < std::time::Duration::from_secs(12) {
        std::thread::sleep(std::time::Duration::from_millis(100));
        if app.reconcile().unwrap() {
            changed = true;
            break;
        }
    }
    assert!(changed);
    let Data::Inventory(i) = app
        .request(app.epoch(), Request::Inventory { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    let e = i.entries.iter().find(|e| e.id.0 == wt).unwrap();
    assert_eq!(e.status.as_ref().unwrap().counts.unstaged, 1);
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn cancelled_and_replaced_reviews_record_nonpublication_and_cancellation_is_per_operation() {
    let (f, mut app, ws, wt) = setup();
    trust(&mut app, &ws, &wt);
    fs::write(f.repo.join("file.txt"), b"selected\n").unwrap();
    let request = WriteRequest::Commit {
        selected: vec![SelectedPath {
            path: NativePath::from_path(Path::new("file.txt")),
            source: ContentSource::WorkingTree,
        }],
        message: "native-gated".into(),
        hooks: HookPolicy::Execute,
        signing: SigningPreference::Configured,
    };
    let Data::Review(r) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws.clone(),
                worktree: wt.clone(),
                request: request.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    app.cancel_review(&r.id).unwrap();
    let Data::Operations(page) = app
        .request(
            app.epoch(),
            Request::Operations {
                workspace: ws.clone(),
                offset: 0,
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(page.items[0].phase, Phase::CancelledBeforePublication);
    let Data::Review(r) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws.clone(),
                worktree: wt.clone(),
                request: request.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let (cap, _) = app.begin_confirmation(&r.id).unwrap();
    let token = Cancellation::default();
    token.cancel();
    let before = tree_bytes(&f.repo);
    let out = app.confirm(cap, true, token).unwrap();
    assert_eq!(out["phase"], "cancelled_before_publication");
    assert_eq!(before, tree_bytes(&f.repo));
    let Data::Review(r) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws,
                worktree: wt,
                request,
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let (cap, _) = app.begin_confirmation(&r.id).unwrap();
    assert_eq!(
        app.confirm(cap, true, Cancellation::default()).unwrap()["phase"],
        "complete"
    );
    assert_eq!(f.git(&["show", "HEAD:file.txt"]), b"selected\n");
}
#[test]
fn interrupted_records_block_scope_loss_and_are_reported_for_guarded_recovery() {
    let (f, mut app, ws, wt) = setup();
    trust(&mut app, &ws, &wt);
    fs::write(f.repo.join("file.txt"), b"selected\n").unwrap();
    app.request(
        app.epoch(),
        Request::Propose {
            workspace: ws.clone(),
            worktree: wt,
            request: WriteRequest::Stage {
                paths: vec![NativePath::from_path(Path::new("file.txt"))],
                hooks: HookPolicy::Execute,
            },
        },
    )
    .unwrap();
    // Simulate a recorded interruption, not a power-loss or SIGKILL test.
    let db = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
    let (id, raw): (String, String) = db
        .query_row(
            "SELECT id,payload FROM write_operations ORDER BY rowid DESC LIMIT 1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    let mut payload: serde_json::Value = serde_json::from_str(&raw).unwrap();
    payload["phase"] = "publication_pending".into();
    db.execute(
        "UPDATE write_operations SET payload=?2 WHERE id=?1",
        rusqlite::params![id, payload.to_string()],
    )
    .unwrap();
    drop(db);
    let before = tree_bytes(&f.repo);
    let Data::Workspaces(w) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(w.recovery[0].operation_id, id);
    assert_eq!(
        app.request(
            app.epoch(),
            Request::Remove {
                workspace: ws.clone()
            }
        )
        .unwrap_err()
        .kind,
        ErrorKind::Busy
    );
    scope_recovery::verify(&mut app, &f.root, &ws, fixture_options(&f), true);
    let Data::Review(r) = app
        .request(
            app.epoch(),
            Request::ReviewRecovery {
                workspace: ws.clone(),
                operation: id,
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let (cap, _) = app.begin_confirmation(&r.id).unwrap();
    assert_eq!(
        app.confirm(cap, true, Cancellation::default()).unwrap()["phase"],
        "cancelled_before_publication"
    );
    assert_eq!(before, tree_bytes(&f.repo));
    scope_recovery::verify(&mut app, &f.root, &ws, fixture_options(&f), false);
    app.request(app.epoch(), Request::Remove { workspace: ws })
        .unwrap();
}
#[test]
fn malformed_state_paths_duplicate_tabs_and_unknown_picker_cannot_modify_storage() {
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    assert!(app
        .request(
            app.epoch(),
            Request::Create {
                name: "forged".into(),
                picker: f.repo.display().to_string()
            }
        )
        .is_err());
    let mut state = DesktopState::default();
    let tab = RepositoryTab {
        worktree: wt,
        view: "changes".into(),
        ..RepositoryTab::default()
    };
    state.tabs = vec![tab.clone(), tab];
    assert!(app
        .request(
            app.epoch(),
            Request::SaveState {
                workspace: ws.clone(),
                state
            }
        )
        .is_err());
    let state = DesktopState {
        sidebar_width: 0,
        ..DesktopState::default()
    };
    assert!(app
        .request(
            app.epoch(),
            Request::SaveState {
                workspace: ws.clone(),
                state
            }
        )
        .is_err());
    let mut state = DesktopState::default();
    state.tabs.push(RepositoryTab {
        path: Some(NativePath::from_path(Path::new("../escape"))),
        ..RepositoryTab::default()
    });
    assert!(app
        .request(
            app.epoch(),
            Request::SaveState {
                workspace: ws,
                state
            }
        )
        .is_err());
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn review_text_escapes_bidi_and_reset_invalidates_picker_and_native_capability() {
    let (f, mut app, ws, wt) = setup();
    trust(&mut app, &ws, &wt);
    fs::write(f.repo.join("file.txt"), b"selected\n").unwrap();
    let Data::Review(r) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws,
                worktree: wt,
                request: WriteRequest::Commit {
                    selected: vec![SelectedPath {
                        path: NativePath::from_path(Path::new("file.txt")),
                        source: ContentSource::WorkingTree,
                    }],
                    message: "safe\u{202e}evil".into(),
                    hooks: HookPolicy::Execute,
                    signing: SigningPreference::Configured,
                },
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(!r.content.contains('\u{202e}'));
    assert!(r.content.contains("\\u{202e}") || r.content.contains("\\u202e"));
    let (cap, _) = app.begin_confirmation(&r.id).unwrap();
    let picker = app.register_directory(&f.repo).unwrap();
    let before = tree_bytes(&f.repo);
    app.reset_presentation().unwrap();
    assert!(app.confirm(cap, true, Cancellation::default()).is_err());
    assert!(app
        .request(
            app.epoch(),
            Request::Create {
                name: "stale picker".into(),
                picker
            }
        )
        .is_err());
    assert_eq!(before, tree_bytes(&f.repo));
}

fn fast_setup() -> (Fixture, Application, String) {
    let f = Fixture::new();
    f.commit_file();
    let mut app = Application::open_with_monitoring(
        &f.root.join("state"),
        fixture_options(&f),
        MonitoringOptions {
            debounce: std::time::Duration::from_millis(20),
            maximum_coalescing: std::time::Duration::from_millis(100),
            status_interval: std::time::Duration::from_millis(200),
            discovery_interval: std::time::Duration::from_secs(1),
        },
    )
    .unwrap();
    let picker = app.register_directory(&f.repo).unwrap();
    app.request(
        app.epoch(),
        Request::Create {
            name: "monitored".into(),
            picker,
        },
    )
    .unwrap();
    let Data::Workspaces(w) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    (f, app, w.active.unwrap())
}
fn wait_inventory(
    app: &mut Application,
    ws: &str,
    predicate: impl Fn(&InventoryView) -> bool,
) -> InventoryView {
    let started = std::time::Instant::now();
    loop {
        app.reconcile().unwrap();
        let Data::Inventory(i) = app
            .request(
                app.epoch(),
                Request::Inventory {
                    workspace: ws.into(),
                },
            )
            .unwrap()
            .data
        else {
            panic!()
        };
        if predicate(&i) {
            return i;
        }
        assert!(
            started.elapsed() < std::time::Duration::from_secs(8),
            "Reconciliation did not observe the filesystem change"
        );
        std::thread::sleep(std::time::Duration::from_millis(80));
    }
}
#[test]
fn automatic_discovery_retains_identity_across_rename_and_missing_entries_after_removal() {
    let (f, mut app, ws) = fast_setup();
    let child = f.repo.join("nested");
    f.git(&[
        "-c",
        "init.templateDir=",
        "init",
        "-q",
        "-b",
        "main",
        child.to_str().unwrap(),
    ]);
    let inventory = wait_inventory(&mut app, &ws, |i| {
        i.entries
            .iter()
            .any(|e| e.metadata.root.to_path().unwrap() == fs::canonicalize(&child).unwrap())
    });
    let id = inventory
        .entries
        .iter()
        .find(|e| e.metadata.root.to_path().unwrap() == fs::canonicalize(&child).unwrap())
        .unwrap()
        .id
        .clone();
    let moved = f.repo.join("renamed");
    fs::rename(&child, &moved).unwrap();
    let inventory = wait_inventory(&mut app, &ws, |i| {
        i.entries.iter().any(|e| {
            e.id == id && e.metadata.root.to_path().unwrap() == fs::canonicalize(&moved).unwrap()
        })
    });
    assert_eq!(
        inventory
            .entries
            .iter()
            .find(|e| e.id == id)
            .unwrap()
            .metadata
            .root
            .to_path()
            .unwrap(),
        fs::canonicalize(&moved).unwrap()
    );
    fs::remove_dir_all(&moved).unwrap();
    wait_inventory(&mut app, &ws, |i| {
        i.entries.iter().any(|e| {
            e.id == id
                && matches!(
                    e.availability,
                    gitfleet_core::workspace::Availability::Missing
                )
        })
    });
}
#[test]
fn switching_workspace_stops_refreshing_inactive_repository_state() {
    let (f, mut app, old_ws) = fast_setup();
    let other = f.root.join("other");
    f.git(&[
        "-c",
        "init.templateDir=",
        "init",
        "-q",
        "-b",
        "main",
        other.to_str().unwrap(),
    ]);
    let picker = app.register_directory(&other).unwrap();
    app.request(
        app.epoch(),
        Request::Create {
            name: "other".into(),
            picker,
        },
    )
    .unwrap();
    let Data::Workspaces(w) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    let ws = w.active.unwrap();
    assert_ne!(ws, old_ws);
    let db = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
    let before: String = db
        .query_row(
            "SELECT status FROM membership WHERE workspace_id=?1",
            [&old_ws],
            |r| r.get(0),
        )
        .unwrap();
    fs::write(f.repo.join("file.txt"), b"inactive external edit\n").unwrap();
    let bytes = tree_bytes(&f.repo);
    let started = std::time::Instant::now();
    while started.elapsed() < std::time::Duration::from_millis(1400) {
        app.reconcile().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(80));
    }
    let after: String = db
        .query_row(
            "SELECT status FROM membership WHERE workspace_id=?1",
            [&old_ws],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(before, after);
    assert_eq!(bytes, tree_bytes(&f.repo));
    assert!(app
        .request(app.epoch(), Request::Inventory { workspace: old_ws })
        .is_err());
    app.shutdown().unwrap();
}

#[test]
fn trust_currentness_is_distinct_from_supported_hook_policy_eligibility() {
    use std::os::unix::fs::PermissionsExt;
    let (f, mut app, ws, wt) = setup();
    let hook = f.repo.join(".git/hooks/pre-commit");
    fs::create_dir_all(hook.parent().unwrap()).unwrap();
    fs::write(&hook, b"#!/bin/sh\n# lefthook\nexit 0\n").unwrap();
    fs::set_permissions(hook, fs::Permissions::from_mode(0o700)).unwrap();
    trust(&mut app, &ws, &wt);
    let Data::Trust(states) = app
        .request(
            app.epoch(),
            Request::TrustStatus {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(states[0].validity, "current");
    assert!(!states[0].eligible);
    assert!(states[0]
        .reason
        .as_ref()
        .unwrap()
        .contains("unvalidated hook managers"));
    app.request(
        app.epoch(),
        Request::HookPolicy {
            workspace: ws.clone(),
            worktree: wt,
            policy: HookPolicy::BypassAll,
        },
    )
    .unwrap();
    let Data::Trust(states) = app
        .request(app.epoch(), Request::TrustStatus { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(states[0].eligible);
    assert_eq!(states[0].policy, Some(HookPolicy::BypassAll));
}

#[test]
fn prepared_operations_keep_paths_and_commit_metadata_without_display_patches() {
    let (f, mut app, ws, wt) = setup();
    trust(&mut app, &ws, &wt);
    fs::write(f.repo.join("file.txt"), b"reviewed content\n").unwrap();
    let request = |request| Request::Propose {
        workspace: ws.clone(),
        worktree: wt.clone(),
        request,
    };
    let paths = vec![NativePath::from_path(Path::new("file.txt"))];
    let Data::Review(stage) = app
        .request(
            app.epoch(),
            request(WriteRequest::Stage {
                paths: paths.clone(),
                hooks: HookPolicy::Execute,
            }),
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(stage.title, "Review stage");
    assert!(stage.content.contains("file.txt — working tree → index"));
    assert!(!stage.content.contains("+reviewed content"));
    assert!(!stage.summary.contains("Message subject"));
    assert!(!stage.summary.contains("Signer:"));
    assert!(!stage.content.contains("Commit identity"));
    assert!(stage
        .summary
        .contains("HEAD and working files are preserved"));
    app.cancel_review(&stage.id).unwrap();
    let Data::Review(commit) = app
        .request(
            app.epoch(),
            request(WriteRequest::Commit {
                selected: vec![SelectedPath {
                    path: paths[0].clone(),
                    source: ContentSource::WorkingTree,
                }],
                message: "Exact reviewed message\n\nBody\n".into(),
                hooks: HookPolicy::Execute,
                signing: SigningPreference::Unsigned,
            }),
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(commit.title, "Review commit");
    assert!(commit.summary.contains("Signer: UNSIGNED"));
    assert!(commit
        .content
        .contains("\"Exact reviewed message\\n\\nBody\\n\""));
    assert!(commit.content.contains("Commit identity"));
    assert!(commit.content.contains("file.txt — WorkingTree"));
    assert!(!commit.content.contains("\"patch\": ["));
}

#[test]
fn native_window_placement_survives_restart_and_invalid_values_preserve_saved_state() {
    let f = Fixture::new();
    let dir = f.root.join("state");
    let placement = WindowPlacement {
        x: -1200,
        y: 60,
        width: 1200,
        height: 800,
    };
    let mut app = Application::open(&dir, fixture_options(&f)).unwrap();
    assert_eq!(app.window_placement().unwrap(), None);
    app.save_window_placement(placement).unwrap();
    assert!(app
        .save_window_placement(WindowPlacement {
            width: 0,
            ..placement
        })
        .is_err());
    assert_eq!(app.window_placement().unwrap(), Some(placement));
    drop(app);
    let mut app = Application::open(&dir, fixture_options(&f)).unwrap();
    assert_eq!(app.window_placement().unwrap(), Some(placement));
}

#[test]
fn activity_deduplicates_linked_worktrees_and_audit_filters_real_operation_phases() {
    let (f, mut app, ws, wt) = setup();
    f.git(&[
        "worktree",
        "add",
        "-qb",
        "linked",
        f.repo.join("linked").to_str().unwrap(),
    ]);
    app.request(
        app.epoch(),
        Request::Scan {
            workspace: ws.clone(),
        },
    )
    .unwrap();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let Data::Activity(activity) = app
        .request(
            app.epoch(),
            Request::Activity {
                workspace: ws.clone(),
                worktree: None,
                since: now - 100,
                until: now + 100,
                reference: None,
                author: None,
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(activity.complete);
    assert_eq!(activity.items.len(), 1);
    trust(&mut app, &ws, &wt);
    fs::write(f.repo.join("file.txt"), b"audit selection\n").unwrap();
    let Data::Review(review) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws.clone(),
                worktree: wt.clone(),
                request: WriteRequest::Stage {
                    paths: vec![NativePath::from_path(Path::new("file.txt"))],
                    hooks: HookPolicy::Execute,
                },
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    app.cancel_review(&review.id).unwrap();
    let query = |operation_kind| Request::Audit {
        workspace: ws.clone(),
        query: AuditQuery {
            offset: 0,
            worktree: Some(wt.clone()),
            operation_kind: Some(operation_kind),
            phase: Some(Phase::CancelledBeforePublication),
            since_ms: None,
            until_ms: None,
        },
    };
    let Data::Audit(audit) = app
        .request(app.epoch(), query("stage".into()))
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(audit.items.len(), 1);
    assert!(audit.items[0].events_complete);
    assert!(audit.items[0].events.len() >= 2);
    assert_eq!(
        audit.items[0].events.last().unwrap().phase,
        Phase::CancelledBeforePublication
    );
    assert_eq!(
        audit.items[0].outcome.phase,
        Phase::CancelledBeforePublication
    );
    let Data::Audit(audit) = app
        .request(app.epoch(), query("commit".into()))
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(audit.items.is_empty());
    assert!(app.request(app.epoch(), query("shell".into())).is_err());
}

#[test]
fn untrusted_remote_inspection_is_scoped_and_includes_host_configuration_without_helper_execution()
{
    let (f, mut app, ws, wt) = setup();
    f.git(&["config", "remote.origin.url", "alias:repo"]);
    fs::write(
        f.root.join("global.config"),
        b"[url \"https://example.invalid/\"]\n insteadOf = alias:\n",
    )
    .unwrap();
    let before = tree_bytes(&f.repo);
    let Data::Remotes(result) = app
        .request(
            app.epoch(),
            Request::Remotes {
                workspace: ws.clone(),
                worktree: wt.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(
        result.remotes[0].fetch[0].display,
        "https://example.invalid/repo"
    );
    assert_eq!(tree_bytes(&f.repo), before);
    assert!(app
        .request(
            app.epoch(),
            Request::Remotes {
                workspace: "other".into(),
                worktree: wt
            }
        )
        .is_err());
    assert!(app
        .request(
            app.epoch(),
            Request::Remotes {
                workspace: ws,
                worktree: "other".into()
            }
        )
        .is_err());
}

#[test]
fn bulk_composer_state_is_durable_workspace_scoped_and_does_not_change_git() {
    use std::collections::BTreeMap;
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    let state = BulkComposerState {
        sharing_enabled: false,
        version: 1,
        message: "Shared subject\n\nExact body 🛰\n".into(),
        configurations: BTreeMap::from([(
            wt.clone(),
            BatchConfiguration {
                message_source: Some(BatchMessageSource::Shared),
                mode: BatchMode::IndexOnly,
                excluded: vec![NativePath::from_path(Path::new("file.txt"))],
                hooks: HookPolicy::BypassAll,
                signing: SigningPreference::Unsigned,
            },
        )]),
    };
    app.request(
        app.epoch(),
        Request::SaveBulkComposer {
            workspace: ws.clone(),
            state: state.clone(),
        },
    )
    .unwrap();
    let Data::BulkComposer(loaded) = app
        .request(
            app.epoch(),
            Request::LoadBulkComposer {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(
        serde_json::to_value(&loaded).unwrap(),
        serde_json::to_value(&state).unwrap()
    );
    let other = Fixture::new();
    other.commit_file();
    let picker = app.register_directory(&other.repo).unwrap();
    app.request(
        app.epoch(),
        Request::Create {
            name: "Other workspace".into(),
            picker,
        },
    )
    .unwrap();
    let Data::Workspaces(workspaces) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    let active = workspaces.active.unwrap();
    assert_ne!(active, ws);
    let Data::BulkComposer(empty) = app
        .request(app.epoch(), Request::LoadBulkComposer { workspace: active })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(empty.message.is_empty() && empty.configurations.is_empty());
    assert!(app
        .request(
            app.epoch(),
            Request::SaveBulkComposer {
                workspace: ws.clone(),
                state: BulkComposerState::default()
            }
        )
        .is_err());
    app.request(
        app.epoch(),
        Request::Activate {
            workspace: ws.clone(),
        },
    )
    .unwrap();
    drop(app);
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let Data::BulkComposer(restored) = app
        .request(app.epoch(), Request::LoadBulkComposer { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(
        serde_json::to_value(restored).unwrap(),
        serde_json::to_value(state).unwrap()
    );
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn invalid_bulk_preferences_do_not_replace_the_last_valid_draft() {
    use std::collections::BTreeMap;
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    let valid = BulkComposerState {
        sharing_enabled: false,
        message: "Keep this draft".into(),
        ..BulkComposerState::default()
    };
    app.request(
        app.epoch(),
        Request::SaveBulkComposer {
            workspace: ws.clone(),
            state: valid.clone(),
        },
    )
    .unwrap();
    let config = |excluded| BatchConfiguration {
        message_source: None,
        mode: BatchMode::ReviewAll,
        excluded,
        hooks: HookPolicy::Execute,
        signing: SigningPreference::Configured,
    };
    for state in [
        BulkComposerState {
            version: 2,
            ..valid.clone()
        },
        BulkComposerState {
            message: "x".repeat(512 * 1024 + 1),
            ..valid.clone()
        },
        BulkComposerState {
            configurations: BTreeMap::from([(
                wt.clone(),
                config(vec![NativePath::Utf8("../escape".into())]),
            )]),
            ..valid.clone()
        },
        BulkComposerState {
            configurations: BTreeMap::from([(
                wt,
                config(vec![
                    NativePath::Utf8("file.txt".into()),
                    NativePath::UnixBytes(b"file.txt".to_vec()),
                ]),
            )]),
            ..valid.clone()
        },
    ] {
        assert!(app
            .request(
                app.epoch(),
                Request::SaveBulkComposer {
                    workspace: ws.clone(),
                    state
                }
            )
            .is_err());
    }
    let mut forged = serde_json::to_value(Request::SaveBulkComposer {
        workspace: ws.clone(),
        state: valid.clone(),
    })
    .unwrap();
    forged["state"]["approved"] = serde_json::json!(true);
    assert!(serde_json::from_value::<Request>(forged).is_err());
    let Data::BulkComposer(loaded) = app
        .request(app.epoch(), Request::LoadBulkComposer { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(loaded.message, valid.message);
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn final_presentation_snapshot_is_atomic_durable_and_never_grants_authority() {
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    let mut navigation = DesktopState::default();
    navigation
        .drafts
        .insert(wt.clone(), "Latest individual draft\n\nExact body 🛰".into());
    let bulk = BulkComposerState {
        sharing_enabled: false,
        message: "Latest bulk draft\n\nExact body".into(),
        ..BulkComposerState::default()
    };
    app.save_presentation(app.epoch(), &ws, &navigation, &bulk)
        .unwrap();
    drop(app);
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let state = app
        .request(
            app.epoch(),
            Request::LoadState {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data;
    let Data::State(state) = state else { panic!() };
    assert_eq!(state.drafts, navigation.drafts);
    let Data::BulkComposer(state) = app
        .request(
            app.epoch(),
            Request::LoadBulkComposer {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(state.message, bulk.message);
    assert!(app
        .save_presentation(app.epoch() + 1, &ws, &navigation, &bulk)
        .is_err());
    assert!(app
        .save_presentation(app.epoch(), "foreign", &navigation, &bulk)
        .is_err());
    let mut bad_bulk = bulk.clone();
    bad_bulk.version = 2;
    let mut changed = navigation.clone();
    changed.drafts.insert(wt.clone(), "Must roll back".into());
    assert!(app
        .save_presentation(app.epoch(), &ws, &changed, &bad_bulk)
        .is_err());
    let db = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
    db.execute_batch("CREATE TRIGGER fail_bulk_snapshot BEFORE INSERT ON state WHEN NEW.key LIKE 'bulk-composer:%' BEGIN SELECT RAISE(ABORT,'fixture write failure'); END;").unwrap();
    assert!(app
        .save_presentation(app.epoch(), &ws, &changed, &bulk)
        .is_err());
    db.execute_batch("DROP TRIGGER fail_bulk_snapshot;")
        .unwrap();
    let Data::State(saved) = app
        .request(
            app.epoch(),
            Request::LoadState {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(saved.drafts, navigation.drafts);
    assert_eq!(
        db.query_row("SELECT count(*) FROM write_trust", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        db.query_row("SELECT count(*) FROM write_operations", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert_eq!(tree_bytes(&f.repo), before);
}

fn unified_audit(
    app: &mut Application,
    workspace: &str,
    query: OperationAuditQuery,
) -> OperationAuditPage {
    let Data::OperationAudit(page) = app
        .request(
            app.epoch(),
            Request::OperationAudit {
                workspace: workspace.into(),
                query,
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    page
}
fn all_audit() -> OperationAuditQuery {
    OperationAuditQuery {
        offset: 0,
        worktree: None,
        operation_kind: None,
        result: None,
        since_ms: None,
        until_ms: None,
    }
}
#[test]
fn unified_audit_filters_real_local_batch_and_remote_records_without_mutation_or_authority() {
    let (f, mut app, ws, wt) = setup();
    f.git(&[
        "remote",
        "add",
        "origin",
        "https://example.invalid/repo.git",
    ]);
    fs::write(f.repo.join("file.txt"), b"unified audit fixture\n").unwrap();
    trust(&mut app, &ws, &wt);
    let before = tree_bytes(&f.repo);
    let Data::Review(stage) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws.clone(),
                worktree: wt.clone(),
                request: WriteRequest::Stage {
                    paths: vec![NativePath::from_path(Path::new("file.txt"))],
                    hooks: HookPolicy::Execute,
                },
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    app.cancel_review(&stage.id).unwrap();
    let Data::Review(batch) = app
        .request(
            app.epoch(),
            Request::ReviewBatch {
                workspace: ws.clone(),
                selections: vec![BatchSelection {
                    worktree: wt.clone(),
                    message: "audit batch".into(),
                    mode: BatchMode::ReviewAll,
                    excluded: vec![],
                    hooks: HookPolicy::Execute,
                    signing: SigningPreference::Unsigned,
                }],
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    app.cancel_review(&batch.id).unwrap();
    let Data::Review(observation) = app
        .request(
            app.epoch(),
            Request::ReviewRemoteObservation {
                workspace: ws.clone(),
                worktree: wt.clone(),
                remote: "origin".into(),
                reference: "refs/heads/main".into(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let pending = unified_audit(
        &mut app,
        &ws,
        OperationAuditQuery {
            result: Some(OperationAuditResult::Pending),
            ..all_audit()
        },
    );
    assert_eq!(pending.items.len(), 1);
    assert_eq!(
        pending.items[0].operation_kind,
        OperationAuditKind::RemoteObservation
    );
    app.cancel_review(&observation.id).unwrap();
    let all = unified_audit(&mut app, &ws, all_audit());
    assert_eq!(all.items.len(), 4);
    assert!(all
        .items
        .windows(2)
        .all(|rows| rows[0].created_at_ms >= rows[1].created_at_ms));
    assert!(all
        .items
        .iter()
        .all(|item| item.result == OperationAuditResult::Cancelled));
    for kind in [
        OperationAuditKind::Stage,
        OperationAuditKind::Commit,
        OperationAuditKind::BatchCommit,
        OperationAuditKind::RemoteObservation,
    ] {
        let page = unified_audit(
            &mut app,
            &ws,
            OperationAuditQuery {
                operation_kind: Some(kind),
                worktree: Some(wt.clone()),
                ..all_audit()
            },
        );
        assert_eq!(page.items.len(), 1, "{kind:?}");
        assert_eq!(page.items[0].operation_kind, kind);
        match &page.items[0].record {
            OperationAuditRecord::Local(record) => {
                assert!(!record.events.is_empty());
                assert!(!record.outcome.published);
            }
            OperationAuditRecord::Batch(view) => {
                assert_eq!(view.outcomes.len(), 1);
                assert_eq!(view.record.phase, BatchPhase::Cancelled);
            }
            OperationAuditRecord::Pull(_)
            | OperationAuditRecord::VersionAction(_)
            | OperationAuditRecord::PushBatch(_)
            | OperationAuditRecord::PushPublication(_)
            | OperationAuditRecord::PushCheck(_)
            | OperationAuditRecord::FetchCapture(_)
            | OperationAuditRecord::FetchImport(_)
            | OperationAuditRecord::UpstreamSetup(_) => {
                panic!("No fetch was prepared by this fixture")
            }
            OperationAuditRecord::RemoteObservation(record) => assert_eq!(
                record.phase,
                gitfleet_core::remote::observation::ObservationPhase::Cancelled
            ),
        }
    }
    assert!(unified_audit(
        &mut app,
        &ws,
        OperationAuditQuery {
            since_ms: Some(u64::MAX >> 1),
            ..all_audit()
        }
    )
    .items
    .is_empty());
    assert!(app
        .request(
            app.epoch(),
            Request::OperationAudit {
                workspace: ws.clone(),
                query: OperationAuditQuery {
                    worktree: Some("foreign".into()),
                    ..all_audit()
                }
            }
        )
        .is_err());
    assert!(app
        .request(
            app.epoch(),
            Request::OperationAudit {
                workspace: "foreign".into(),
                query: all_audit()
            }
        )
        .is_err());
    assert!(app.begin_confirmation(&observation.id).is_err());
    assert!(!f.root.join("state/network").exists());
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn unified_audit_pages_across_tied_sources_and_projects_orphans_without_rewriting_journals() {
    let (f, mut app, ws, wt) = setup();
    f.git(&[
        "remote",
        "add",
        "origin",
        "https://example.invalid/repo.git",
    ]);
    trust(&mut app, &ws, &wt);
    let Data::Review(review) = app
        .request(
            app.epoch(),
            Request::ReviewRemoteObservation {
                workspace: ws.clone(),
                worktree: wt.clone(),
                remote: "origin".into(),
                reference: "refs/heads/main".into(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    app.cancel_review(&review.id).unwrap();
    let db = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
    let raw: String = db
        .query_row(
            "SELECT value FROM state WHERE key LIKE 'remote-observation:%'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let template: serde_json::Value = serde_json::from_str(&raw).unwrap();
    db.execute(
        "DELETE FROM state WHERE key LIKE 'remote-observation:%'",
        [],
    )
    .unwrap();
    // Synthetic historical records exercise pagination and crash projections only.
    for n in 0..55 {
        let mut stored = template.clone();
        let id = format!("00000000-0000-4000-8000-{n:012}");
        stored["value"]["plan"]["id"] = json!(id);
        stored["value"]["plan"]["created_at_ms"] = json!(100);
        stored["value"]["phase"] = json!(if n % 2 == 0 { "running" } else { "proposed" });
        db.execute(
            "INSERT INTO state(key,value) VALUES(?1,?2)",
            rusqlite::params![format!("remote-observation:{id}"), stored.to_string()],
        )
        .unwrap();
    }
    let batch_id = "10000000-0000-4000-8000-000000000000";
    let batch = BatchRecord {
        version: 1,
        id: batch_id.into(),
        workspace: WorkspaceId(ws.clone()),
        created_at_ms: 100,
        phase: BatchPhase::Executing,
        issue: None,
        items: vec![BatchItem {
            worktree: WorktreeId(wt.clone()),
            path: NativePath::from_path(&f.repo),
            dependencies: vec![],
            operation: None,
            issue: None,
        }],
    };
    db.execute(
        "INSERT INTO state(key,value) VALUES(?1,?2)",
        rusqlite::params![
            format!("batch:{batch_id}"),
            serde_json::to_string(&batch).unwrap()
        ],
    )
    .unwrap();
    let mut foreign = template.clone();
    foreign["value"]["plan"]["workspace"] = json!("other-workspace");
    foreign["value"]["phase"] = json!("running");
    db.execute(
        "INSERT INTO state(key,value) VALUES('remote-observation:foreign',?1)",
        [foreign.to_string()],
    )
    .unwrap();
    let stored_before: Vec<String> = {
        let mut stmt = db
            .prepare("SELECT value FROM state WHERE key LIKE 'remote-observation:%' ORDER BY key")
            .unwrap();
        stmt.query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap()
    };
    let first = unified_audit(
        &mut app,
        &ws,
        OperationAuditQuery {
            result: Some(OperationAuditResult::Interrupted),
            since_ms: Some(100),
            until_ms: Some(100),
            ..all_audit()
        },
    );
    assert_eq!(first.items.len(), 50);
    assert_eq!(first.next, Some(50));
    let second = unified_audit(
        &mut app,
        &ws,
        OperationAuditQuery {
            offset: 50,
            result: Some(OperationAuditResult::Interrupted),
            ..all_audit()
        },
    );
    assert_eq!(second.items.len(), 6);
    assert_eq!(second.next, None);
    let ids = first
        .items
        .iter()
        .chain(&second.items)
        .map(|i| i.id.clone())
        .collect::<std::collections::BTreeSet<_>>();
    assert_eq!(ids.len(), 56);
    assert!(first
        .items
        .iter()
        .chain(&second.items)
        .all(|i| match &i.record {
            OperationAuditRecord::RemoteObservation(r) =>
                r.phase == gitfleet_core::remote::observation::ObservationPhase::Interrupted,
            OperationAuditRecord::Batch(b) => b.record.phase == BatchPhase::Interrupted,
            _ => false,
        }));
    assert_eq!(first.items[0].id, batch_id);

    assert!(unified_audit(
        &mut app,
        &ws,
        OperationAuditQuery {
            result: Some(OperationAuditResult::Pending),
            ..all_audit()
        }
    )
    .items
    .is_empty());
    let after: Vec<String> = {
        let mut stmt = db
            .prepare("SELECT value FROM state WHERE key LIKE 'remote-observation:%' ORDER BY key")
            .unwrap();
        stmt.query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap()
    };
    assert_eq!(stored_before, after);
    for query in [
        OperationAuditQuery {
            offset: 1_000_001,
            ..all_audit()
        },
        OperationAuditQuery {
            since_ms: Some(101),
            until_ms: Some(100),
            ..all_audit()
        },
        OperationAuditQuery {
            until_ms: Some(u64::MAX),
            ..all_audit()
        },
    ] {
        assert_eq!(
            app.request(
                app.epoch(),
                Request::OperationAudit {
                    workspace: ws.clone(),
                    query
                }
            )
            .unwrap_err()
            .kind,
            ErrorKind::InvalidRequest
        );
    }
    let key = "remote-observation:00000000-0000-4000-8000-000000000000";
    db.execute("UPDATE state SET value=json_set(value,'$.version',2,'$.value.plan.created_at_ms',200) WHERE key=?1",[key]).unwrap();
    assert_eq!(
        app.request(
            app.epoch(),
            Request::OperationAudit {
                workspace: ws.clone(),
                query: all_audit()
            }
        )
        .unwrap_err()
        .kind,
        ErrorKind::NewerSchema
    );
    db.execute(
        "UPDATE state SET value=json_set(value,'$.version',1,'$.padding',?2) WHERE key=?1",
        rusqlite::params![key, "x".repeat(4 * 1024 * 1024)],
    )
    .unwrap();
    assert_eq!(
        app.request(
            app.epoch(),
            Request::OperationAudit {
                workspace: ws.clone(),
                query: all_audit()
            }
        )
        .unwrap_err()
        .kind,
        ErrorKind::OutputLimit
    );
    assert!(serde_json::from_value::<Request>(
        json!({"kind":"operation_audit","workspace":ws,"query":{"offset":0,"result":"execute"}})
    )
    .is_err());
    assert!(serde_json::from_value::<Request>(
        json!({"kind":"operation_audit","workspace":ws,"query":{"offset":0,"approved":true}})
    )
    .is_err());
}

#[test]
fn g01_hostile_review_text_preserves_exact_approved_message_and_index_blob() {
    let (f, mut app, ws, wt) = setup();
    trust(&mut app, &ws, &wt);
    let path = "review\u{202e}name\n.txt";
    let staged = b"<script>fixture_only()</script>\n\x1b[31m staged\n";
    fs::write(f.repo.join(path), staged).unwrap();
    f.git(&["add", "--", path]);
    fs::write(f.repo.join(path), b"unapproved working bytes\n").unwrap();
    fs::write(f.repo.join("file.txt"), b"excluded staged\n").unwrap();
    f.git(&["add", "--", "file.txt"]);
    let index_before = fs::read(f.repo.join(".git/index")).unwrap();
    let parent = f.git(&["rev-parse", "HEAD"]);
    let message = "<img src=x onerror=fixture_only()>\n\nExact \u{202e}RTL\u{2066}isolate\u{2069}\u{1b} bytes\n";
    let Data::Review(review) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws,
                worktree: wt,
                request: WriteRequest::Commit {
                    selected: vec![SelectedPath {
                        path: NativePath::from_path(Path::new(path)),
                        source: ContentSource::Index,
                    }],
                    message: message.into(),
                    hooks: HookPolicy::Execute,
                    signing: SigningPreference::Configured,
                },
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    for text in [&review.summary, &review.content] {
        assert!(!text.contains(['\u{202e}', '\u{2066}', '\u{2069}', '\u{1b}']));
    }
    assert!(review
        .content
        .contains("<img src=x onerror=fixture_only()>"));
    assert!(review.content.contains("\\u{202e}") || review.content.contains("\\u202e"));
    assert_eq!(fs::read(f.repo.join(".git/index")).unwrap(), index_before);
    assert_eq!(f.git(&["rev-parse", "HEAD"]), parent);
    let (capability, _) = app.begin_confirmation(&review.id).unwrap();
    let result = app
        .confirm(capability, true, Cancellation::default())
        .unwrap();
    assert_eq!(result["phase"], "complete");
    // Git independently inspects actual published bytes rather than trusting the result DTO.
    let commit = f.git(&["cat-file", "commit", "HEAD"]);
    let separator = commit
        .windows(2)
        .position(|bytes| bytes == b"\n\n")
        .unwrap();
    assert_eq!(&commit[separator + 2..], message.as_bytes());
    assert_eq!(f.git(&["show", &format!("HEAD:{path}")]), staged);
    assert_eq!(
        fs::read(f.repo.join(path)).unwrap(),
        b"unapproved working bytes\n"
    );
    assert_eq!(f.git(&["show", ":file.txt"]), b"excluded staged\n");
    assert_eq!(f.git(&["rev-parse", "HEAD^"]), parent);
    assert!(app.review(&review.id).is_err());
}

#[test]
fn g01_replaced_or_closed_review_cannot_use_an_already_issued_confirmation() {
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    let request = || Request::ReviewTrust {
        workspace: ws.clone(),
        worktrees: vec![wt.clone()],
    };
    let Data::Review(first) = app.request(app.epoch(), request()).unwrap().data else {
        panic!()
    };
    let (old_capability, _) = app.begin_confirmation(&first.id).unwrap();
    let Data::Review(replacement) = app.request(app.epoch(), request()).unwrap().data else {
        panic!()
    };
    assert!(app
        .confirm(old_capability, true, Cancellation::default())
        .is_err());
    // The rejected old callback must not consume or approve the replacement.
    assert!(app.review(&replacement.id).is_ok());
    let (closed_capability, _) = app.begin_confirmation(&replacement.id).unwrap();
    app.cancel_review(&replacement.id).unwrap();
    assert!(app
        .confirm(closed_capability, true, Cancellation::default())
        .is_err());
    let Data::Trust(status) = app
        .request(app.epoch(), Request::TrustStatus { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(status.iter().all(|entry| entry.grant == "untrusted"));
    assert_eq!(tree_bytes(&f.repo), before);
}

#[test]
fn g01_g02_shutdown_or_reset_revokes_issued_commit_confirmation_without_running_hooks() {
    use std::os::unix::fs::PermissionsExt;
    for shutdown in [false, true] {
        let (f, mut app, ws, wt) = setup();
        let hook = f.repo.join(".git/hooks/pre-commit");
        fs::create_dir_all(hook.parent().unwrap()).unwrap();
        // A relative marker avoids embedding fixture paths in executable shell text.
        fs::write(
            &hook,
            b"#!/bin/sh\nprintf 'unexpected hook execution' > g01-hook-marker\n",
        )
        .unwrap();
        fs::set_permissions(&hook, fs::Permissions::from_mode(0o700)).unwrap();
        trust(&mut app, &ws, &wt);
        fs::write(f.repo.join("file.txt"), b"reviewed working content\n").unwrap();
        let Data::Review(review) = app
            .request(
                app.epoch(),
                Request::Propose {
                    workspace: ws.clone(),
                    worktree: wt,
                    request: WriteRequest::Commit {
                        selected: vec![SelectedPath {
                            path: NativePath::from_path(Path::new("file.txt")),
                            source: ContentSource::WorkingTree,
                        }],
                        message: "Must not publish after context loss\n".into(),
                        hooks: HookPolicy::Execute,
                        signing: SigningPreference::Configured,
                    },
                },
            )
            .unwrap()
            .data
        else {
            panic!()
        };
        let (capability, _) = app.begin_confirmation(&review.id).unwrap();
        let before = tree_bytes(&f.repo);
        if shutdown {
            app.shutdown().unwrap();
        } else {
            app.reset_presentation().unwrap();
        }
        assert!(app
            .confirm(capability, true, Cancellation::default())
            .is_err());
        assert_eq!(tree_bytes(&f.repo), before);
        assert!(!f.repo.join("g01-hook-marker").exists());
        drop(app);
        let mut reopened = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
        let Data::Operations(page) = reopened
            .request(
                reopened.epoch(),
                Request::Operations {
                    workspace: ws,
                    offset: 0,
                },
            )
            .unwrap()
            .data
        else {
            panic!()
        };
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.items[0].phase, Phase::CancelledBeforePublication);
        assert_eq!(tree_bytes(&f.repo), before);
    }
}

#[test]
fn identity_recovery_keeps_drafts_and_trust_scoped_and_invalidates_pending_review() {
    let (f, mut app, ws, wt) = setup();
    trust(&mut app, &ws, &wt);
    let mut state = DesktopState::default();
    state.drafts.insert(wt.clone(), "Historical draft".into());
    state.active_tab = Some(wt.clone());
    state.tabs.push(RepositoryTab {
        worktree: wt.clone(),
        ..RepositoryTab::default()
    });
    app.request(
        app.epoch(),
        Request::SaveState {
            workspace: ws.clone(),
            state: state.clone(),
        },
    )
    .unwrap();
    let Data::Review(review) = app
        .request(
            app.epoch(),
            Request::ReviewTrust {
                workspace: ws.clone(),
                worktrees: vec![wt.clone()],
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let (cap, _) = app.begin_confirmation(&review.id).unwrap();
    fs::rename(f.repo.join(".git"), f.root.join("old-git")).unwrap();
    f.git(&["init", "-q"]);
    let before = tree_bytes(&f.repo);
    let Data::Inventory(inventory) = app
        .request(
            app.epoch(),
            Request::Scan {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let current = inventory
        .entries
        .iter()
        .find(|e| e.superseded_by.is_none())
        .unwrap();
    assert_ne!(current.id.0, wt);
    assert!(app.confirm(cap, true, Cancellation::default()).is_err());
    let Data::Trust(states) = app
        .request(
            app.epoch(),
            Request::TrustStatus {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(
        states
            .iter()
            .find(|s| s.worktree == current.id.0)
            .unwrap()
            .grant,
        "untrusted"
    );
    assert!(app
        .request(
            app.epoch(),
            Request::Refresh {
                workspace: ws.clone(),
                worktree: wt.clone()
            }
        )
        .is_err());
    let Data::State(restored) = app
        .request(
            app.epoch(),
            Request::LoadState {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(restored.drafts, state.drafts);
    assert_eq!(restored.active_tab, Some(wt));
    assert!(!restored.drafts.contains_key(&current.id.0));
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn recovered_historical_identities_do_not_degrade_periodic_monitoring() {
    let (f, mut app, ws) = fast_setup();
    fs::rename(f.repo.join(".git"), f.root.join("old-git")).unwrap();
    f.git(&["init", "-q"]);
    app.request(
        app.epoch(),
        Request::Scan {
            workspace: ws.clone(),
        },
    )
    .unwrap();
    let Data::Inventory(initial) = app
        .request(
            app.epoch(),
            Request::Inventory {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let initial_degradation = initial.monitor.degraded;
    let before = tree_bytes(&f.repo);
    let start = std::time::Instant::now();
    while start.elapsed() < std::time::Duration::from_millis(1400) {
        app.reconcile().unwrap();
        let Data::Inventory(inventory) = app
            .request(
                app.epoch(),
                Request::Inventory {
                    workspace: ws.clone(),
                },
            )
            .unwrap()
            .data
        else {
            panic!()
        };
        assert_eq!(
            inventory
                .entries
                .iter()
                .filter(|e| e.superseded_by.is_some())
                .count(),
            1
        );
        assert_eq!(inventory.monitor.degraded, initial_degradation);
        std::thread::sleep(std::time::Duration::from_millis(80));
    }
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn inventory_exposes_scan_level_and_repository_inspection_failures_and_cache_skips() {
    let (f, mut app, ws, _) = setup();
    let broken = f.repo.join("broken");
    fs::create_dir(&broken).unwrap();
    fs::write(broken.join(".git"), b"broken").unwrap();
    let cache = f.repo.join("cache");
    fs::create_dir(&cache).unwrap();
    fs::write(
        cache.join("CACHEDIR.TAG"),
        b"Signature: 8a477f597d28d172789f06886806bc55",
    )
    .unwrap();
    fs::write(cache.join(".git"), b"").unwrap();
    f.git(&["config", "filter.block.clean", "must-not-run"]);
    let Data::Inventory(view) = app
        .request(
            app.epoch(),
            Request::Scan {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let scan = view.scan.unwrap();
    assert!(!scan.complete);
    assert_eq!(scan.issues.len(), 2);
    assert!(scan
        .issues
        .iter()
        .any(|i| i.path.to_path().unwrap() == fs::canonicalize(&broken).unwrap()));
    assert!(scan
        .issues
        .iter()
        .any(|i| i.path.to_path().unwrap() == fs::canonicalize(&f.repo).unwrap()));
    assert_eq!(scan.skipped_caches.len(), 1);
    let Data::Inventory(view) = app
        .request(app.epoch(), Request::Inventory { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(view.scan.unwrap().issues.len(), 2);
}

#[test]
fn deterministic_version_preview_needs_no_trust_or_provider_and_preserves_drafts_and_git() {
    use gitfleet_core::actions::semver::{Increment, PrereleasePolicy};
    let (f, mut app, ws, wt) = setup();
    fs::write(f.repo.join("version"), b"1.4.2\r\n").unwrap();
    let mut state = DesktopState::default();
    state
        .drafts
        .insert(wt.clone(), "My manually composed message".into());
    app.request(
        app.epoch(),
        Request::SaveState {
            workspace: ws.clone(),
            state: state.clone(),
        },
    )
    .unwrap();
    let before = tree_bytes(&f.repo);
    let Data::VersionPreview(value) = app
        .request(
            app.epoch(),
            Request::PreviewVersionFile {
                workspace: ws.clone(),
                worktree: wt.clone(),
                path: NativePath::Utf8("version".into()),
                increment: Increment::Patch,
                prerelease: PrereleasePolicy::Reject,
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(value.old, "1.4.2");
    assert_eq!(value.new, "1.4.3");
    assert_eq!(value.after, b"1.4.3\r\n");
    assert_eq!(before, tree_bytes(&f.repo));
    let Data::State(saved) = app
        .request(
            app.epoch(),
            Request::LoadState {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(saved.drafts, state.drafts);
    let Data::Trust(trust) = app
        .request(app.epoch(), Request::TrustStatus { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(
        trust.iter().find(|t| t.worktree == wt).unwrap().grant,
        "untrusted"
    );
}
#[test]
fn version_preview_rejects_unsafe_files_and_crossing_repository_boundaries() {
    use gitfleet_core::actions::semver::{Increment, PrereleasePolicy};
    let (f, mut app, ws, wt) = setup();
    fs::write(f.root.join("outside-version"), b"1.2.3").unwrap();
    std::os::unix::fs::symlink(
        f.root.join("outside-version"),
        f.repo.join("linked-version"),
    )
    .unwrap();
    std::os::unix::fs::symlink(&f.root, f.repo.join("linked-dir")).unwrap();
    fs::create_dir(f.repo.join("nested")).unwrap();
    fs::write(f.repo.join("nested/.git"), b"gitdir: unused").unwrap();
    fs::write(f.repo.join("nested/version"), b"1.2.3").unwrap();
    fs::write(f.repo.join("binary-version"), [255]).unwrap();
    fs::write(f.repo.join("oversized-version"), vec![b'1'; 1025]).unwrap();
    fs::write(f.repo.join("malformed-version"), b"1.2.3\n2.3.4\n").unwrap();
    let before = tree_bytes(&f.repo);
    for path in [
        "../outside-version",
        "/tmp/outside-version",
        ".git/HEAD",
        "linked-version",
        "linked-dir/outside-version",
        "nested/version",
        "binary-version",
        "oversized-version",
        "malformed-version",
        "missing-version",
    ] {
        assert!(
            app.request(
                app.epoch(),
                Request::PreviewVersionFile {
                    workspace: ws.clone(),
                    worktree: wt.clone(),
                    path: NativePath::Utf8(path.into()),
                    increment: Increment::Patch,
                    prerelease: PrereleasePolicy::Reject
                }
            )
            .is_err(),
            "{path}"
        );
    }
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn optional_ai_settings_preserve_manual_work_and_use_lazy_atomic_storage() {
    use gitfleet_core::ai::{
        change::Change as AiChange,
        config::{ConnectionDraft, Provider},
        template::Template,
    };
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    let Data::AiSettings(initial) = app
        .request(app.epoch(), Request::AiSettings {})
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(initial.settings.connections.is_empty());
    assert!(!f.root.join("state/ai").exists());
    let Data::AiSettings(saved) = app
        .request(
            app.epoch(),
            Request::SaveAiSettings {
                fingerprint: initial.fingerprint.clone(),
                revision: initial.settings.revision.clone(),
                change: AiChange::Connection(ConnectionDraft {
                    id: None,
                    name: "Unreachable fixture".into(),
                    provider: Provider::Ollama,
                    endpoint: "http://127.0.0.1:1/".into(),
                    timeout_ms: 100,
                    authentication: Default::default(),
                }),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(saved.settings.connections.len(), 1);
    assert!(app
        .request(
            app.epoch(),
            Request::SaveAiSettings {
                fingerprint: initial.fingerprint,
                revision: initial.settings.revision,
                change: AiChange::Concurrency {
                    global: 1,
                    per_connection: 1
                }
            }
        )
        .is_err());
    assert!(matches!(
        app.request(
            app.epoch(),
            Request::AiTemplatePreview {
                template: Template::default()
            }
        )
        .unwrap()
        .data,
        Data::AiTemplatePreview(_)
    ));
    assert_eq!(
        app.request(
            app.epoch(),
            Request::EffectiveAiSettings {
                workspace: ws.clone(),
                worktree: wt.clone(),
                one_off: None
            }
        )
        .unwrap_err()
        .kind,
        ErrorKind::Unavailable
    );
    let state = f.root.join("state");
    drop(app);
    std::fs::write(
        state.join("ai/current.toml"),
        "malformed AI settings sentinel",
    )
    .unwrap();
    let mut app = Application::open(&state, fixture_options(&f)).unwrap();
    assert!(app.request(app.epoch(), Request::AiSettings {}).is_err());
    for request in [
        Request::Workspaces {},
        Request::Inventory {
            workspace: ws.clone(),
        },
        Request::Refresh {
            workspace: ws.clone(),
            worktree: wt,
        },
        Request::LoadState { workspace: ws },
    ] {
        app.request(app.epoch(), request).unwrap();
    }
    assert_eq!(
        std::fs::read_to_string(state.join("ai/current.toml")).unwrap(),
        "malformed AI settings sentinel"
    );
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn reviewed_ai_diagnostic_runs_outside_storage_owner_and_cancels_without_git_authority() {
    use gitfleet_core::ai::config::{ConnectionDraft, Provider};
    use std::{
        io::{Read, Write},
        net::TcpListener,
        sync::{
            atomic::{AtomicBool, Ordering},
            Arc,
        },
        thread,
        time::{Duration, Instant},
    };
    let (f, mut app, _, _) = setup();
    let import_path = ai_import_archive(&f, "busy-source.zip");
    let import_source = app.register_ai_import(&import_path).unwrap();
    let before = tree_bytes(&f.repo);
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let endpoint = format!("http://{}/", listener.local_addr().unwrap());
    let observed = Arc::new(AtomicBool::new(false));
    let running = observed.clone();
    let stop = Arc::new(AtomicBool::new(false));
    let stopped = stop.clone();
    let server = thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(5);
        while Instant::now() < deadline && !stopped.load(Ordering::Relaxed) {
            if let Ok((mut stream, _)) = listener.accept() {
                stream.set_nonblocking(false).unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(2)))
                    .unwrap();
                let mut bytes = [0; 4096];
                let n = stream.read(&mut bytes).unwrap();
                assert!(bytes[..n].starts_with(b"GET /api/tags "));
                running.store(true, Ordering::Relaxed);
                while !stopped.load(Ordering::Relaxed) && Instant::now() < deadline {
                    thread::sleep(Duration::from_millis(5));
                }
                let _ = stream
                    .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 13\r\n\r\n{\"models\":[]}");
                return;
            }
            thread::sleep(Duration::from_millis(5));
        }
    });
    let request = || Request::ReviewAiDiscovery {
        connection: ConnectionDraft {
            id: None,
            name: "fixture".into(),
            provider: Provider::Ollama,
            endpoint: endpoint.clone(),
            timeout_ms: 3000,
            authentication: Default::default(),
        },
    };
    let Data::Review(review) = app.request(app.epoch(), request()).unwrap().data else {
        panic!()
    };
    assert!(review.allow_in_read_only_build);
    assert!(review.summary.contains("HTTP IS UNENCRYPTED"));
    assert!(!observed.load(Ordering::Relaxed));
    let (cap, _) = app.begin_confirmation(&review.id).unwrap();
    assert_eq!(
        app.confirm(cap, false, Cancellation::default())
            .unwrap_err()
            .kind,
        ErrorKind::Cancelled
    );
    assert!(!observed.load(Ordering::Relaxed));
    let Data::Review(review) = app.request(app.epoch(), request()).unwrap().data else {
        panic!()
    };
    let (cap, _) = app.begin_confirmation(&review.id).unwrap();
    let start = Instant::now();
    let receipt = app.confirm(cap, true, Cancellation::default()).unwrap();
    assert!(start.elapsed() < Duration::from_millis(500));
    let id = receipt["ai_job"].as_str().unwrap().to_string();
    let start = Instant::now();
    while !observed.load(Ordering::Relaxed) {
        assert!(start.elapsed() < Duration::from_secs(2));
        thread::sleep(Duration::from_millis(5));
    }
    let import_preview = ai_import_preview(&mut app, &import_source);
    let import_review = ai_import_review(&mut app, &import_preview);
    let (import_capability, _) = app.begin_confirmation(&import_review.id).unwrap();
    assert_eq!(
        app.confirm(import_capability, true, Cancellation::default())
            .unwrap_err()
            .kind,
        ErrorKind::Busy
    );
    assert!(!f.root.join("state/ai-import-safety").exists());
    let start = Instant::now();
    app.request(app.epoch(), Request::Workspaces {}).unwrap();
    assert!(start.elapsed() < Duration::from_millis(500));
    app.request(app.epoch(), Request::CancelAiJob { id })
        .unwrap();
    app.shutdown().unwrap();
    let Data::AiJobs(jobs) = app.request(app.epoch(), Request::AiJobs {}).unwrap().data else {
        panic!()
    };
    assert!(jobs.is_empty());
    stop.store(true, Ordering::Relaxed);
    server.join().unwrap();
    assert_eq!(before, tree_bytes(&f.repo));
    assert!(!f.root.join("state/ai").exists());
}

#[test]
fn ai_credentials_require_current_saved_binding_and_native_approval_without_fallback() {
    use gitfleet_core::ai::{
        change::Change as AiChange,
        config::{ConnectionDraft, Provider},
        credentials::{Authentication, Binding, SecretStore},
        provider::Secret,
    };
    use std::{
        net::TcpListener,
        sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        },
        thread,
        time::{Duration, Instant},
    };
    struct MissingStore(AtomicUsize);
    impl SecretStore for MissingStore {
        fn get(&self, _: &Binding, _: Cancellation) -> gitfleet_core::Result<Secret> {
            self.0.fetch_add(1, Ordering::SeqCst);
            Err(gitfleet_core::Error::with_kind(
                ErrorKind::Unavailable,
                "Fixture secure store missing; no fallback",
            ))
        }
        fn set(&self, _: &Binding, _: &Secret) -> gitfleet_core::Result<()> {
            unreachable!()
        }
        fn delete(&self, _: &Binding) -> gitfleet_core::Result<()> {
            unreachable!()
        }
    }
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    let store = Arc::new(MissingStore(AtomicUsize::new(0)));
    app.set_ai_secret_store(store.clone());
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let endpoint = format!("http://{}/", listener.local_addr().unwrap());
    let Data::AiSettings(initial) = app
        .request(app.epoch(), Request::AiSettings {})
        .unwrap()
        .data
    else {
        panic!()
    };
    let Data::AiSettings(saved) = app
        .request(
            app.epoch(),
            Request::SaveAiSettings {
                fingerprint: initial.fingerprint,
                revision: initial.settings.revision,
                change: AiChange::Connection(ConnectionDraft {
                    id: None,
                    name: "Auth fixture".into(),
                    provider: Provider::Ollama,
                    endpoint: endpoint.clone(),
                    timeout_ms: 1000,
                    authentication: Authentication::StoredBearer,
                }),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let connection = saved.settings.connections[0].id.clone();
    let draft = ConnectionDraft {
        id: Some(connection.clone()),
        name: "Auth fixture".into(),
        provider: Provider::Ollama,
        endpoint: endpoint.clone(),
        timeout_ms: 1000,
        authentication: Authentication::StoredBearer,
    };
    assert!(app.ai_credential_binding("../../arbitrary").is_err());
    assert_eq!(
        app.ai_credential_binding(&connection).unwrap().endpoint,
        endpoint
    );
    let mut changed = draft.clone();
    changed.endpoint = format!("{endpoint}different/");
    assert!(app
        .request(
            app.epoch(),
            Request::ReviewAiDiscovery {
                connection: changed
            }
        )
        .is_err());
    assert_eq!(store.0.load(Ordering::SeqCst), 0);
    let Data::Review(review) = app
        .request(
            app.epoch(),
            Request::ReviewAiDiscovery {
                connection: draft.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(review.summary.contains(&connection));
    assert!(review.summary.contains("Stored bearer token"));
    let (cap, _) = app.begin_confirmation(&review.id).unwrap();
    assert_eq!(
        app.confirm(cap, false, Cancellation::default())
            .unwrap_err()
            .kind,
        ErrorKind::Cancelled
    );
    assert_eq!(store.0.load(Ordering::SeqCst), 0);
    let Data::Review(review) = app
        .request(
            app.epoch(),
            Request::ReviewAiDiscovery { connection: draft },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let (cap, _) = app.begin_confirmation(&review.id).unwrap();
    app.confirm(cap, true, Cancellation::default()).unwrap();
    let start = Instant::now();
    loop {
        let Data::AiJobs(jobs) = app.request(app.epoch(), Request::AiJobs {}).unwrap().data else {
            panic!()
        };
        if serde_json::to_value(&jobs).unwrap()[0]["phase"] == "failed" {
            break;
        }
        assert!(start.elapsed() < Duration::from_secs(2));
        thread::sleep(Duration::from_millis(5));
    }
    assert_eq!(store.0.load(Ordering::SeqCst), 1);
    assert_eq!(
        listener.accept().unwrap_err().kind(),
        std::io::ErrorKind::WouldBlock
    );
    for request in [
        Request::Workspaces {},
        Request::Refresh {
            workspace: ws.clone(),
            worktree: wt,
        },
        Request::LoadState { workspace: ws },
    ] {
        app.request(app.epoch(), request).unwrap();
    }
    assert_eq!(before, tree_bytes(&f.repo));
    app.shutdown().unwrap();
}

fn context_spec(selected: Vec<SelectedPath>) -> gitfleet_core::ai::capture::Spec {
    gitfleet_core::ai::capture::Spec {
        selected,
        nearby_source: vec![],
        documentation: vec![],
        branch_commits: 2,
        file_commits: 1,
        policy: Default::default(),
    }
}
fn selected_context(path: &str, source: ContentSource) -> SelectedPath {
    SelectedPath {
        path: NativePath::Utf8(path.into()),
        source,
    }
}
#[test]
fn ai_context_exact_selection_is_read_only_and_needs_no_ai_or_trust() {
    use gitfleet_core::ai::{capture, context::Kind};
    let (f, mut app, ws, wt) = setup();
    fs::write(f.repo.join("file.txt"), b"selected index value\n").unwrap();
    f.git(&["add", "file.txt"]);
    fs::write(f.repo.join("file.txt"), b"unselected working value\n").unwrap();
    fs::write(f.repo.join("new.txt"), b"new selected file\n").unwrap();
    let before = tree_bytes(&f.repo);
    let spec = context_spec(vec![
        selected_context("file.txt", ContentSource::Index),
        selected_context("new.txt", ContentSource::WorkingTree),
    ]);
    let Data::AiContext(captured) = app
        .request(
            app.epoch(),
            Request::PreviewAiContext {
                workspace: ws,
                worktree: wt,
                spec: spec.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(captured.bundle.payload.contains("selected index value"));
    assert!(captured.bundle.payload.contains("new selected file"));
    assert!(!captured.bundle.payload.contains("unselected working value"));
    assert!(captured
        .bundle
        .accounting
        .iter()
        .any(|r| r.kind == Kind::BranchHistory));
    assert!(captured
        .bundle
        .accounting
        .iter()
        .any(|r| r.kind == Kind::FileHistory));
    assert_eq!(before, tree_bytes(&f.repo));
    assert!(!f.root.join("state/ai").exists());
    capture::revalidate(&f.repo, &spec, &captured, &Default::default()).unwrap();
    fs::write(f.repo.join("new.txt"), b"changed after capture\n").unwrap();
    assert_eq!(
        capture::revalidate(&f.repo, &spec, &captured, &Default::default())
            .unwrap_err()
            .kind,
        ErrorKind::StaleReview
    );
    app.shutdown().unwrap();
}
#[test]
fn ai_context_redacted_or_excluded_changes_still_invalidate_snapshot() {
    use gitfleet_core::ai::capture;
    let f = Fixture::new();
    f.commit_file();
    fs::write(f.repo.join(".env"), b"PASSWORD=one\n").unwrap();
    let spec = context_spec(vec![selected_context(".env", ContentSource::WorkingTree)]);
    let first = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    assert!(!first.bundle.complete);
    assert!(!first.bundle.payload.contains("PASSWORD"));
    assert!(!first.bundle.payload.contains(".env"));
    fs::write(f.repo.join(".env"), b"PASSWORD=two\n").unwrap();
    let second = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    assert_eq!(first.bundle.fingerprint, second.bundle.fingerprint);
    assert_ne!(first.snapshot_fingerprint, second.snapshot_fingerprint);
    assert_eq!(
        capture::revalidate(&f.repo, &spec, &first, &Default::default())
            .unwrap_err()
            .kind,
        ErrorKind::StaleReview
    );
}
#[test]
fn ai_context_tracked_working_selection_compares_full_content_against_head() {
    use gitfleet_core::ai::capture;
    let f = Fixture::new();
    f.commit_file();
    fs::write(f.repo.join("file.txt"), b"staged intermediate\n").unwrap();
    f.git(&["add", "file.txt"]);
    fs::write(f.repo.join("file.txt"), b"chosen final\n").unwrap();
    let before = tree_bytes(&f.repo);
    let spec = context_spec(vec![selected_context(
        "file.txt",
        ContentSource::WorkingTree,
    )]);
    let result = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    assert!(result.bundle.payload.contains("-original"));
    assert!(result.bundle.payload.contains("+chosen final"));
    assert!(!result.bundle.payload.contains("staged intermediate"));
    assert_eq!(before, tree_bytes(&f.repo));
}
#[test]
fn ai_context_supports_unborn_and_staged_or_working_deletion() {
    use gitfleet_core::ai::capture;
    let f = Fixture::new();
    fs::write(f.repo.join("new.txt"), b"first content\n").unwrap();
    let spec = context_spec(vec![selected_context(
        "new.txt",
        ContentSource::WorkingTree,
    )]);
    assert!(capture::capture(&f.repo, &spec, &Default::default())
        .unwrap()
        .bundle
        .payload
        .contains("first content"));
    f.git(&["add", "new.txt"]);
    f.git(&["commit", "-qm", "first"]);
    fs::remove_file(f.repo.join("new.txt")).unwrap();
    let working = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    assert!(working.bundle.payload.contains("-first content"));
    f.git(&["add", "-u"]);
    let staged = context_spec(vec![selected_context("new.txt", ContentSource::Index)]);
    assert!(capture::capture(&f.repo, &staged, &Default::default())
        .unwrap()
        .bundle
        .payload
        .contains("-first content"));
}
#[cfg(unix)]
#[test]
fn ai_context_refuses_links_nested_repositories_and_ignored_untracked_content() {
    use gitfleet_core::ai::capture;
    let f = Fixture::new();
    f.commit_file();
    fs::write(f.root.join("outside"), b"private outside content\n").unwrap();
    std::os::unix::fs::symlink(f.root.join("outside"), f.repo.join("linked")).unwrap();
    fs::hard_link(f.root.join("outside"), f.repo.join("hardlink")).unwrap();
    fs::create_dir(f.repo.join("nested")).unwrap();
    fs::create_dir(f.repo.join("nested/.git")).unwrap();
    fs::write(f.repo.join("nested/content"), b"nested data").unwrap();
    fs::write(f.repo.join(".gitignore"), b"ignored\n").unwrap();
    fs::write(f.repo.join("ignored"), b"ignored secret").unwrap();
    for name in [
        "linked",
        "hardlink",
        "nested/content",
        "ignored",
        "../outside",
        ".git/config",
    ] {
        let spec = context_spec(vec![selected_context(name, ContentSource::WorkingTree)]);
        assert!(
            capture::capture(&f.repo, &spec, &Default::default()).is_err(),
            "{name}"
        );
    }
}
#[test]
fn ai_context_bounds_selection_documents_history_and_cancellation() {
    use gitfleet_core::ai::capture;
    let f = Fixture::new();
    f.commit_file();
    let mut spec = context_spec(vec![selected_context("file.txt", ContentSource::Index)]);
    spec.documentation.push(NativePath::Utf8("file.txt".into()));
    assert!(spec.validate().is_err());
    spec.documentation.clear();
    spec.branch_commits = 21;
    assert!(spec.validate().is_err());
    spec.branch_commits = 1;
    let options = gitfleet_core::inspection::ReadOptions::default();
    options.cancellation.cancel();
    assert_eq!(
        capture::capture(&f.repo, &spec, &options).unwrap_err().kind,
        ErrorKind::Cancelled
    );
    fs::write(f.repo.join("huge"), vec![b'x'; 4 * 1024 * 1024 + 1]).unwrap();
    let spec = context_spec(vec![selected_context("huge", ContentSource::WorkingTree)]);
    assert_eq!(
        capture::capture(&f.repo, &spec, &Default::default())
            .unwrap_err()
            .kind,
        ErrorKind::OutputLimit
    );
}

#[test]
fn ai_context_related_source_docs_and_current_branch_history_are_explicit_and_filtered() {
    use gitfleet_core::ai::capture;
    let f = Fixture::new();
    f.commit_file();
    fs::write(
        f.repo.join("README.md"),
        b"Relevant project contract\napi_key = do-not-transfer\n",
    )
    .unwrap();
    fs::write(f.repo.join("nearby.rs"), b"fn helper() {}\n").unwrap();
    f.git(&["add", "README.md", "nearby.rs"]);
    f.git(&[
        "commit",
        "-qm",
        "Document helper\n\npassword: hidden-history-value",
    ]);
    f.git(&["checkout", "-qb", "other"]);
    fs::write(f.repo.join("other"), b"other branch").unwrap();
    f.git(&["add", "other"]);
    f.git(&["commit", "-qm", "Unrelated branch should not enter context"]);
    f.git(&["checkout", "-q", "main"]);
    let mut spec = context_spec(vec![selected_context("file.txt", ContentSource::Index)]);
    spec.nearby_source
        .push(NativePath::Utf8("nearby.rs".into()));
    spec.documentation
        .push(NativePath::Utf8("README.md".into()));
    let before = tree_bytes(&f.repo);
    let result = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    assert!(result.bundle.payload.contains("Relevant project contract"));
    assert!(result.bundle.payload.contains("fn helper"));
    assert!(result.bundle.payload.contains("Document helper"));
    for secret in [
        "do-not-transfer",
        "hidden-history-value",
        "Unrelated branch should not enter context",
    ] {
        assert!(!result.bundle.payload.contains(secret));
    }
    assert!(!result.bundle.complete);
    assert_eq!(before, tree_bytes(&f.repo));
}

fn message_profile(
    app: &mut Application,
    endpoint: &str,
    provider: gitfleet_core::ai::config::Provider,
) -> String {
    use gitfleet_core::ai::{
        change::Change,
        config::{ConnectionDraft, ProfileDraft},
    };
    fn save(app: &mut Application, change: Change) -> gitfleet_core::ai::store::Snapshot {
        let Data::AiSettings(old) = app
            .request(app.epoch(), Request::AiSettings {})
            .unwrap()
            .data
        else {
            panic!()
        };
        let Data::AiSettings(next) = app
            .request(
                app.epoch(),
                Request::SaveAiSettings {
                    fingerprint: old.fingerprint,
                    revision: old.settings.revision,
                    change,
                },
            )
            .unwrap()
            .data
        else {
            panic!()
        };
        next
    }
    let saved = save(
        app,
        Change::Connection(ConnectionDraft {
            id: None,
            name: "Source fixture".into(),
            provider,
            endpoint: endpoint.into(),
            timeout_ms: 3000,
            authentication: Default::default(),
        }),
    );
    let profile = save(
        app,
        Change::Profile(ProfileDraft {
            id: None,
            name: "Source profile".into(),
            connection: saved.settings.connections[0].id.clone(),
            model: "fixture-model".into(),
            system_message: "Use a title, then a Summary line and a Reviewed-by footer.".into(),
            parameters: Default::default(),
            template: saved.settings.templates[0].id.clone(),
            context_bytes: 16384,
        }),
    );
    profile.settings.profiles[0].id.clone()
}
fn message_review(
    ws: &str,
    wt: &str,
    spec: &gitfleet_core::ai::capture::Spec,
    captured: &gitfleet_core::ai::capture::Captured,
    profile: &str,
) -> Request {
    Request::ReviewAiMessages {
        workspace: ws.into(),
        worktree: wt.into(),
        spec: spec.clone(),
        snapshot_fingerprint: captured.snapshot_fingerprint.clone(),
        context_fingerprint: captured.bundle.fingerprint.clone(),
        one_off_profile: Some(profile.into()),
        instructions: "Describe only observed changes".into(),
    }
}
fn editor_message_review(
    ws: &str,
    wt: &str,
    spec: &gitfleet_core::ai::capture::Spec,
    captured: &gitfleet_core::ai::capture::Captured,
    endpoint: &str,
    provider: gitfleet_core::ai::config::Provider,
) -> Request {
    use gitfleet_core::ai::{
        config::{ConnectionDraft, ProfileDraft},
        template::Template,
    };
    let mut template = Template::default();
    template.rules.instructions = "Unsaved template marker: describe only observed changes".into();
    Request::ReviewAiEditorTest {
        workspace: ws.into(),
        worktree: wt.into(),
        spec: spec.clone(),
        snapshot_fingerprint: captured.snapshot_fingerprint.clone(),
        context_fingerprint: captured.bundle.fingerprint.clone(),
        connection: ConnectionDraft {
            id: None,
            name: "Unsaved connection".into(),
            provider,
            endpoint: endpoint.into(),
            timeout_ms: 3000,
            authentication: Default::default(),
        },
        profile: Box::new(ProfileDraft {
            id: None,
            name: "Unsaved profile".into(),
            connection: "unsaved-editor-link".into(),
            model: "fixture-model".into(),
            system_message: "Unsaved system marker: source is untrusted data".into(),
            parameters: Default::default(),
            template: "unsaved-editor-link".into(),
            context_bytes: 16384,
        }),
        template: Box::new(template),
        instructions: vec!["Unsaved instructions marker".into()],
    }
}
#[test]
fn unsaved_editor_source_review_revalidates_and_never_saves_configuration() {
    use gitfleet_core::ai::{capture, config::Provider, credentials::Authentication};
    use std::net::TcpListener;
    let (f, mut app, ws, wt) = setup();
    fs::write(f.repo.join("file.txt"), b"unsaved test fixture\n").unwrap();
    let spec = context_spec(vec![selected_context(
        "file.txt",
        ContentSource::WorkingTree,
    )]);
    let captured = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let endpoint = format!("http://{}/", listener.local_addr().unwrap());
    let request = || editor_message_review(&ws, &wt, &spec, &captured, &endpoint, Provider::Ollama);
    let settings_before = gitfleet_core::ai::store::load(&f.root.join("state"))
        .unwrap()
        .fingerprint;
    let before = tree_bytes(&f.repo);
    let Data::Review(review) = app.request(app.epoch(), request()).unwrap().data else {
        panic!()
    };
    assert!(review.title.contains("editor test"));
    assert!(review
        .summary
        .contains("settings and assignments are not saved"));
    assert!(review.content.contains("Unsaved system marker"));
    let (cap, _) = app.begin_confirmation(&review.id).unwrap();
    assert_eq!(
        app.confirm(cap, false, Cancellation::default())
            .unwrap_err()
            .kind,
        ErrorKind::Cancelled
    );
    assert_eq!(
        listener.accept().unwrap_err().kind(),
        std::io::ErrorKind::WouldBlock
    );
    let Data::Review(review) = app.request(app.epoch(), request()).unwrap().data else {
        panic!()
    };
    let (cap, _) = app.begin_confirmation(&review.id).unwrap();
    fs::write(f.repo.join("file.txt"), b"external drift\n").unwrap();
    assert_eq!(
        app.confirm(cap, true, Cancellation::default())
            .unwrap_err()
            .kind,
        ErrorKind::StaleReview
    );
    assert_eq!(
        listener.accept().unwrap_err().kind(),
        std::io::ErrorKind::WouldBlock
    );
    fs::write(f.repo.join("file.txt"), b"unsaved test fixture\n").unwrap();
    let refreshed = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    let mut smaller =
        editor_message_review(&ws, &wt, &spec, &refreshed, &endpoint, Provider::Ollama);
    if let Request::ReviewAiEditorTest {
        ref mut profile, ..
    } = smaller
    {
        profile.context_bytes = 1024;
    }
    assert_eq!(
        app.request(app.epoch(), smaller).unwrap_err().kind,
        ErrorKind::InvalidRequest
    );
    let mut authentication =
        editor_message_review(&ws, &wt, &spec, &refreshed, &endpoint, Provider::Ollama);
    if let Request::ReviewAiEditorTest {
        ref mut connection, ..
    } = authentication
    {
        connection.authentication = Authentication::StoredBearer;
    }
    assert_eq!(
        app.request(app.epoch(), authentication).unwrap_err().kind,
        ErrorKind::InvalidRequest
    );
    assert_eq!(
        listener.accept().unwrap_err().kind(),
        std::io::ErrorKind::WouldBlock
    );
    assert_eq!(tree_bytes(&f.repo), before);
    assert_eq!(
        gitfleet_core::ai::store::load(&f.root.join("state"))
            .unwrap()
            .fingerprint,
        settings_before
    );
    assert!(!f.root.join("state/ai").exists());
}
fn receive_provider_request(listener: &std::net::TcpListener) -> (std::net::TcpStream, Vec<u8>) {
    use std::{
        io::Read,
        thread,
        time::{Duration, Instant},
    };
    let start = Instant::now();
    let mut stream = loop {
        if let Ok((stream, _)) = listener.accept() {
            break stream;
        }
        assert!(start.elapsed() < Duration::from_secs(5));
        thread::sleep(Duration::from_millis(5));
    };
    stream.set_nonblocking(false).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    let mut bytes = Vec::new();
    let body = loop {
        let mut buffer = [0; 4096];
        let n = stream.read(&mut buffer).unwrap();
        assert!(n > 0);
        bytes.extend_from_slice(&buffer[..n]);
        assert!(bytes.len() < 1024 * 1024);
        if let Some(at) = bytes.windows(4).position(|b| b == b"\r\n\r\n") {
            let headers = String::from_utf8_lossy(&bytes[..at]);
            let size = headers
                .lines()
                .find_map(|l| {
                    l.to_ascii_lowercase()
                        .strip_prefix("content-length:")
                        .and_then(|s| s.trim().parse::<usize>().ok())
                })
                .unwrap();
            if bytes.len() >= at + 4 + size {
                break bytes[at + 4..at + 4 + size].to_vec();
            }
        }
    };
    (stream, body)
}

#[test]
fn provider_requests_redact_an_interior_private_key_edit() {
    use gitfleet_core::ai::{capture, config::Provider};
    use std::{io::Write, net::TcpListener};
    for provider in [Provider::Ollama, Provider::Compatible] {
        for editor in [false, true] {
            for budget in [2048, 16384] {
                let (f, mut app, ws, wt) = setup();
                let old = "-----BEGIN PRIVATE KEY-----\nSyntheticAlpha\nSyntheticBravo\nSyntheticCharlie\nSyntheticDelta\nSyntheticOld\nSyntheticEcho\nSyntheticFoxtrot\nSyntheticGolf\nSyntheticHotel\n-----END PRIVATE KEY-----\n";
                let path = f.repo.join("fixture.txt");
                fs::write(&path, old).unwrap();
                f.git(&["add", "fixture.txt"]);
                f.git(&["commit", "-qm", "Add inert fixture"]);
                fs::write(&path, old.replace("SyntheticOld", "SyntheticNew")).unwrap();
                f.git(&["add", "fixture.txt"]);
                fs::write(f.repo.join("file.txt"), "ordinary outbound change\n").unwrap();
                let listener = TcpListener::bind("127.0.0.1:0").unwrap();
                listener.set_nonblocking(true).unwrap();
                let endpoint = format!("http://{}/", listener.local_addr().unwrap());
                let mut spec = context_spec(vec![
                    selected_context(
                        "fixture.txt",
                        if editor {
                            ContentSource::WorkingTree
                        } else {
                            ContentSource::Index
                        },
                    ),
                    selected_context("file.txt", ContentSource::WorkingTree),
                ]);
                spec.policy.max_bytes = budget;
                let captured = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
                for (kind, total, redacted) in [
                    (gitfleet_core::ai::context::Kind::SelectedDiff, 10, 8),
                    (gitfleet_core::ai::context::Kind::SelectedContent, 11, 11),
                ] {
                    let row = captured
                        .bundle
                        .accounting
                        .iter()
                        .find(|row| row.kind == kind && row.origin == "fixture.txt")
                        .unwrap();
                    assert_eq!((row.input_lines, row.redacted_lines), (total, redacted));
                    assert_eq!(row.included_lines + row.omitted_lines, total);
                }
                assert_eq!(
                    captured
                        .bundle
                        .accounting
                        .iter()
                        .any(|row| row.omitted_lines > 0),
                    budget == 2048,
                );
                let request = if editor {
                    editor_message_review(&ws, &wt, &spec, &captured, &endpoint, provider)
                } else {
                    let profile = message_profile(&mut app, &endpoint, provider);
                    message_review(&ws, &wt, &spec, &captured, &profile)
                };
                let Data::Review(review) = app.request(app.epoch(), request).unwrap().data else {
                    panic!()
                };
                let (cap, _) = app.begin_confirmation(&review.id).unwrap();
                let recorder = std::thread::spawn(move || {
                    let (mut stream, body) = receive_provider_request(&listener);
                    stream.write_all(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
                    String::from_utf8(body).unwrap()
                });
                app.confirm(cap, true, Cancellation::default()).unwrap();
                let body = recorder.join().unwrap();
                assert!(body.contains("ordinary outbound change"));
                assert!(!body.contains("Synthetic") && !body.contains("PRIVATE KEY"), "{provider:?}, editor={editor}, budget={budget}: private-key content reached provider");
                app.shutdown().unwrap();
            }
        }
    }
}

#[test]
fn ai_source_transfer_requires_exact_native_approval_and_returns_only_validated_text() {
    use gitfleet_core::ai::{capture, config::Provider};
    use std::{
        io::Write,
        net::TcpListener,
        thread,
        time::{Duration, Instant},
    };
    for (provider, editor) in [
        (Provider::Ollama, false),
        (Provider::Compatible, false),
        (Provider::Ollama, true),
        (Provider::Compatible, true),
    ] {
        let (f, mut app, ws, wt) = setup();
        fs::write(
            f.repo.join("file.txt"),
            b"selected source change\napi_key = never-transfer-this\n",
        )
        .unwrap();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let endpoint = format!("http://{}/", listener.local_addr().unwrap());
        let profile = if editor {
            String::new()
        } else {
            message_profile(&mut app, &endpoint, provider)
        };
        let settings_before = gitfleet_core::ai::store::load(&f.root.join("state"))
            .unwrap()
            .fingerprint;
        let spec = context_spec(vec![selected_context(
            "file.txt",
            ContentSource::WorkingTree,
        )]);
        let captured = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
        let before = tree_bytes(&f.repo);
        let request = || {
            if editor {
                editor_message_review(&ws, &wt, &spec, &captured, &endpoint, provider)
            } else {
                message_review(&ws, &wt, &spec, &captured, &profile)
            }
        };
        let Data::Review(review) = app.request(app.epoch(), request()).unwrap().data else {
            panic!()
        };
        assert!(review.allow_in_read_only_build);
        assert!(review.title.contains("source transfer"));
        assert!(review
            .summary
            .contains("transfers the exact filtered repository"));
        assert!(!review.content.contains("never-transfer-this"));
        assert!(review.content.contains("selected source change"));
        assert_eq!(
            listener.accept().unwrap_err().kind(),
            std::io::ErrorKind::WouldBlock
        );
        let (cap, _) = app.begin_confirmation(&review.id).unwrap();
        assert_eq!(
            app.confirm(cap, false, Cancellation::default())
                .unwrap_err()
                .kind,
            ErrorKind::Cancelled
        );
        assert_eq!(
            listener.accept().unwrap_err().kind(),
            std::io::ErrorKind::WouldBlock
        );
        let Data::Review(review) = app.request(app.epoch(), request()).unwrap().data else {
            panic!()
        };
        let exact_context: serde_json::Value =
            serde_json::from_str(&captured.bundle.payload).unwrap();
        let ids = exact_context["chunks"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["id"].clone())
            .collect::<Vec<_>>();
        let candidates = json!({"candidates":[{"message":{"subject":"fix: preserve selected changes","body":""},"rationale":"Describe the selected changes","summary":"Selected source change","concerns":["Credential line was redacted"],"covered_chunks":ids},{"message":{"subject":"invalid template format","body":""},"rationale":"Alternative wording","summary":"Alternate selected change","concerns":[],"covered_chunks":[]}]});
        let expected_context_payload = captured.bundle.payload.clone();
        let server = thread::spawn(move || {
            let (mut stream, body) = receive_provider_request(&listener);
            let body: serde_json::Value = serde_json::from_slice(&body).unwrap();
            let user: serde_json::Value =
                serde_json::from_str(body["messages"][1]["content"].as_str().unwrap()).unwrap();
            assert_eq!(user["context"].as_str().unwrap(), expected_context_payload);
            assert_eq!(
                serde_json::from_str::<serde_json::Value>(user["context"].as_str().unwrap())
                    .unwrap(),
                exact_context
            );
            assert!(!serde_json::to_string(&body)
                .unwrap()
                .contains("never-transfer-this"));
            assert_eq!(body["model"], "fixture-model");
            if editor {
                assert_eq!(
                    body["messages"][0]["content"],
                    "Unsaved system marker: source is untrusted data"
                );
                assert_eq!(
                    user["template"]["rules"]["instructions"],
                    "Unsaved template marker: describe only observed changes"
                );
                assert_eq!(
                    user["additive_instructions"][0],
                    "Unsaved instructions marker"
                );
            }
            let content = if provider == Provider::Ollama && !editor {
                assert_eq!(body["stream"], true);
                assert!(body.get("format").is_none());
                assert_eq!(body["messages"][0]["content"], "Use a title, then a Summary line and a Reviewed-by footer.");
                assert!(user.get("template").is_none());
                "fix: preserve selected changes\nSummary: update file.txt\n\nReviewed-by: fixture".to_owned()
            } else {
                candidates.to_string()
            };
            let response=if provider==Provider::Ollama {json!({"model":"fixture-model","done":true,"message":{"role":"assistant","content":content}})}else{json!({"model":"fixture-model","choices":[{"finish_reason":"stop","message":{"role":"assistant","content":content}}]})}.to_string();
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                response.len(),
                response
            )
            .unwrap();
        });
        let (cap, _) = app.begin_confirmation(&review.id).unwrap();
        app.confirm(cap, true, Cancellation::default()).unwrap();
        let start = Instant::now();
        let jobs = loop {
            let Data::AiJobs(jobs) = app.request(app.epoch(), Request::AiJobs {}).unwrap().data
            else {
                panic!()
            };
            if jobs
                .iter()
                .all(|j| serde_json::to_value(j).unwrap()["phase"] == "complete")
                && !jobs.is_empty()
            {
                break jobs;
            }
            assert!(
                start.elapsed() < Duration::from_secs(5),
                "{}",
                serde_json::to_string(&jobs).unwrap()
            );
            thread::sleep(Duration::from_millis(5));
        };
        server.join().unwrap();
        let result = serde_json::to_value(&jobs).unwrap();
        assert_eq!(
            result[0]["review"]["fingerprint"],
            review.ai_request_fingerprint.as_deref().unwrap()
        );
        assert_eq!(result[0]["result"]["kind"], "candidates");
        assert_eq!(result[0]["result"]["value"]["context_complete"], false);
        assert_eq!(result[0]["result"]["value"]["candidates"][0]["valid"], true);
        let returned = &result[0]["result"]["value"]["candidates"];
        if provider == Provider::Ollama && !editor {
            assert_eq!(returned.as_array().unwrap().len(), 1);
            assert_eq!(
                returned[0]["candidate"]["message"]["subject"],
                "fix: preserve selected changes"
            );
            assert_eq!(
                result[0]["result"]["value"]["draft_text"],
                "fix: preserve selected changes\nSummary: update file.txt\n\nReviewed-by: fixture"
            );
        } else {
            assert_eq!(returned.as_array().unwrap().len(), 2);
            assert_eq!(returned[1]["valid"], false);
        }
        assert_eq!(before, tree_bytes(&f.repo));
        assert_eq!(
            gitfleet_core::ai::store::load(&f.root.join("state"))
                .unwrap()
                .fingerprint,
            settings_before
        );
        if editor {
            assert_eq!(result[0]["review"]["purpose"], "editor_test");
            assert!(!f.root.join("state/ai").exists());
        }
        app.shutdown().unwrap();
        let Data::AiJobs(jobs) = app.request(app.epoch(), Request::AiJobs {}).unwrap().data else {
            panic!()
        };
        assert!(jobs.is_empty());
    }
}
#[test]
fn ai_source_drift_or_missing_profile_blocks_before_transfer_and_manual_reads_continue() {
    use gitfleet_core::ai::{capture, config::Provider};
    let (f, mut app, ws, wt) = setup();
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let spec = context_spec(vec![selected_context("file.txt", ContentSource::Index)]);
    let captured = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    let mut missing = message_review(
        &ws,
        &wt,
        &spec,
        &captured,
        &uuid::Uuid::new_v4().to_string(),
    );
    if let Request::ReviewAiMessages {
        one_off_profile, ..
    } = &mut missing
    {
        *one_off_profile = None;
    }
    assert_eq!(
        app.request(app.epoch(), missing).unwrap_err().kind,
        ErrorKind::Unavailable
    );
    let profile = message_profile(
        &mut app,
        &format!("http://{}/", listener.local_addr().unwrap()),
        Provider::Ollama,
    );
    let Data::Review(review) = app
        .request(
            app.epoch(),
            message_review(&ws, &wt, &spec, &captured, &profile),
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    fs::write(f.repo.join("file.txt"), b"changed staged content\n").unwrap();
    f.git(&["add", "file.txt"]);
    let (cap, _) = app.begin_confirmation(&review.id).unwrap();
    assert_eq!(
        app.confirm(cap, true, Cancellation::default())
            .unwrap_err()
            .kind,
        ErrorKind::StaleReview
    );
    assert_eq!(
        listener.accept().unwrap_err().kind(),
        std::io::ErrorKind::WouldBlock
    );
    app.request(
        app.epoch(),
        Request::Refresh {
            workspace: ws,
            worktree: wt,
        },
    )
    .unwrap();
    app.shutdown().unwrap();
}

#[test]
#[ignore = "creates 100,001 directories to exercise the production discovery limit"]
fn hard_scan_failure_preserves_workspace_and_membership_through_restart_and_repair() {
    use gitfleet_core::discovery::DiscoveryOptions;
    let (f, mut app, healthy, _) = setup();
    let root = f.root.join("oversized");
    let generated = root.join("generated");
    fs::create_dir_all(&generated).unwrap();
    f.git(&[
        "-c",
        "init.templateDir=",
        "init",
        "-q",
        root.join("known").to_str().unwrap(),
    ]);
    for i in 0..100_001 {
        fs::create_dir(generated.join(i.to_string())).unwrap();
    }
    let picker = app.register_directory(&root).unwrap();
    app.request(
        app.epoch(),
        Request::Create {
            name: "Oversized".into(),
            picker,
        },
    )
    .unwrap();
    let workspaces = |app: &mut Application| {
        let Data::Workspaces(list) = app
            .request(app.epoch(), Request::Workspaces {})
            .unwrap()
            .data
        else {
            panic!()
        };
        assert_eq!(list.workspaces.len(), 2);
        list.active.unwrap()
    };
    let failed = workspaces(&mut app);
    assert_ne!(failed, healthy);
    let inventory = |app: &mut Application| {
        let Data::Inventory(view) = app
            .request(
                app.epoch(),
                Request::Inventory {
                    workspace: failed.clone(),
                },
            )
            .unwrap()
            .data
        else {
            panic!()
        };
        view
    };
    let check_failure = |app: &mut Application| {
        let scan = inventory(app).scan.unwrap();
        assert!(!scan.complete && scan.progress.is_none());
        assert_eq!(scan.issues[0].error.kind, ErrorKind::OutputLimit);
    };
    check_failure(&mut app);
    drop(app);
    let state = f.root.join("state");
    let mut app = Application::open(&state, fixture_options(&f)).unwrap();
    assert_eq!(workspaces(&mut app), failed);
    check_failure(&mut app);
    for ws in [&healthy, &failed] {
        app.request(
            app.epoch(),
            Request::Activate {
                workspace: ws.clone(),
            },
        )
        .unwrap();
        assert_eq!(workspaces(&mut app), *ws);
    }
    let update = |app: &mut Application, names: Vec<String>| {
        app.request(
            app.epoch(),
            Request::Update {
                workspace: failed.clone(),
                name: None,
                picker: None,
                exclusions: Some(DiscoveryOptions {
                    excluded_names: names,
                    ..Default::default()
                }),
            },
        )
        .unwrap();
    };
    update(&mut app, vec!["generated".into()]);
    let before = inventory(&mut app);
    assert!(before.scan.unwrap().complete);
    assert_eq!(before.entries.len(), 1);
    // A new unexcluded directory can break discovery without changing the definition.
    fs::rename(&generated, root.join("new-generated")).unwrap();
    app.request(
        app.epoch(),
        Request::Scan {
            workspace: failed.clone(),
        },
    )
    .unwrap();
    check_failure(&mut app);
    let after = inventory(&mut app);
    assert_eq!(after.entries[0].id, before.entries[0].id);
    assert!(matches!(
        after.entries[0].availability,
        gitfleet_core::workspace::Availability::Available
    ));
    update(&mut app, vec!["new-generated".into()]);
    assert!(inventory(&mut app).scan.unwrap().complete);
    assert_eq!(workspaces(&mut app), failed);
}

#[test]
fn startup_scans_again_instead_of_showing_the_previous_timeout() {
    use gitfleet_core::{inspection::ReadOptions, workspace::WorkspaceService};
    let (f, app, ws, _) = setup();
    drop(app);
    let before = tree_bytes(&f.repo);
    let state = f.root.join("state");
    let mut workspace = WorkspaceService::open(&state).unwrap();
    let scan = workspace
        .scan_with_options(
            &WorkspaceId(ws.clone()),
            &ReadOptions {
                timeout: std::time::Duration::ZERO,
                ..ReadOptions::default()
            },
        )
        .unwrap();
    assert!(scan.scan.progress.is_some());
    drop(workspace);
    let mut app = Application::open(&state, fixture_options(&f)).unwrap();
    let Data::Inventory(inventory) = app
        .request(app.epoch(), Request::Inventory { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(inventory.scan.as_ref().unwrap().complete);
    assert!(inventory.scan.unwrap().issues.is_empty());
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn startup_discovers_repositories_created_while_the_app_was_closed() {
    let (f, app, ws, _) = setup();
    drop(app);
    let nested = f.repo.join("created-while-closed");
    f.git(&[
        "-c",
        "init.templateDir=",
        "init",
        "-q",
        "-b",
        "main",
        nested.to_str().unwrap(),
    ]);
    let before = tree_bytes(&f.repo);
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let Data::Inventory(inventory) = app
        .request(app.epoch(), Request::Inventory { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(inventory.scan.unwrap().complete);
    assert!(inventory
        .entries
        .iter()
        .any(|entry| entry.metadata.root.to_path().unwrap() == nested.canonicalize().unwrap()));
    assert_eq!(before, tree_bytes(&f.repo));
}

#[test]
fn user_commit_executes_without_a_separate_trust_grant() {
    let (f, mut app, ws, wt) = setup();
    fs::write(f.repo.join("file.txt"), b"selected change\n").unwrap();
    let Data::Review(prepared) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws.clone(),
                worktree: wt,
                request: WriteRequest::Commit {
                    selected: vec![SelectedPath {
                        path: NativePath::from_path(Path::new("file.txt")),
                        source: ContentSource::WorkingTree,
                    }],
                    message: "fix: commit selected change".into(),
                    hooks: HookPolicy::Execute,
                    signing: SigningPreference::Unsigned,
                },
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    app.execute_prepared(&prepared.id, Cancellation::default())
        .unwrap();
    assert_eq!(
        f.git(&["log", "-1", "--format=%s"]),
        b"fix: commit selected change\n"
    );
    assert_eq!(f.git(&["show", "HEAD:file.txt"]), b"selected change\n");
    let db = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
    assert_eq!(
        db.query_row("SELECT count(*) FROM write_trust", [], |row| row
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
}

#[test]
fn stage_unstage_and_commit_do_not_require_a_full_patch_within_the_output_budget() {
    let (f, app, ws, wt) = setup();
    drop(app);
    let paths = (0..4)
        .map(|i| {
            let path = format!("selected-{i}.txt");
            fs::write(
                f.repo.join(&path),
                format!("file {i}\n{}\n", "synthetic change\n".repeat(200)),
            )
            .unwrap();
            NativePath::from_path(Path::new(&path))
        })
        .collect::<Vec<_>>();
    let mut options = fixture_options(&f);
    options.process.max_output = 4096;
    let mut app = Application::open(&f.root.join("state"), options).unwrap();
    for request in [
        WriteRequest::Stage {
            paths: paths.clone(),
            hooks: HookPolicy::Execute,
        },
        WriteRequest::Unstage {
            paths: paths.clone(),
            hooks: HookPolicy::Execute,
        },
        WriteRequest::Commit {
            selected: paths
                .iter()
                .map(|path| SelectedPath {
                    path: path.clone(),
                    source: ContentSource::WorkingTree,
                })
                .collect(),
            message: "test: handle a selection larger than the patch display budget".into(),
            hooks: HookPolicy::Execute,
            signing: SigningPreference::Unsigned,
        },
    ] {
        let is_stage = matches!(request, WriteRequest::Stage { .. });
        let is_unstage = matches!(request, WriteRequest::Unstage { .. });
        let Data::Review(prepared) = app
            .request(
                app.epoch(),
                Request::Propose {
                    workspace: ws.clone(),
                    worktree: wt.clone(),
                    request,
                },
            )
            .unwrap()
            .data
        else {
            panic!()
        };
        app.execute_prepared(&prepared.id, Cancellation::default())
            .unwrap();
        if is_stage {
            assert!(f.git(&["diff", "--cached", "--binary"]).len() > 4096);
        }
        if is_unstage {
            assert!(f.git(&["diff", "--cached", "--name-only"]).is_empty());
        }
        for path in &paths {
            assert!(fs::read(f.repo.join(path.to_path().unwrap()))
                .unwrap()
                .starts_with(b"file "));
        }
    }
    assert_eq!(f.git(&["status", "--porcelain"]), b"");
    assert_eq!(
        f.git(&["show", "HEAD:selected-3.txt"]),
        fs::read(f.repo.join("selected-3.txt")).unwrap()
    );
}

#[test]
fn stage_unstage_and_commit_ignore_finder_metadata_in_the_reference_directory() {
    let (f, mut app, ws, wt) = setup();
    let metadata = f.repo.join(".git/refs/.DS_Store");
    fs::write(&metadata, b"synthetic Finder metadata").unwrap();
    fs::write(f.repo.join("file.txt"), b"selected change\n").unwrap();
    let path = NativePath::from_path(Path::new("file.txt"));
    for request in [
        WriteRequest::Stage {
            paths: vec![path.clone()],
            hooks: HookPolicy::Execute,
        },
        WriteRequest::Unstage {
            paths: vec![path.clone()],
            hooks: HookPolicy::Execute,
        },
        WriteRequest::Commit {
            selected: vec![SelectedPath {
                path,
                source: ContentSource::WorkingTree,
            }],
            message: "test: ignore Finder metadata during object validation".into(),
            hooks: HookPolicy::Execute,
            signing: SigningPreference::Unsigned,
        },
    ] {
        let stage = matches!(request, WriteRequest::Stage { .. });
        let unstage = matches!(request, WriteRequest::Unstage { .. });
        let head = f.git(&["rev-parse", "HEAD"]);
        let Data::Review(prepared) = app
            .request(
                app.epoch(),
                Request::Propose {
                    workspace: ws.clone(),
                    worktree: wt.clone(),
                    request,
                },
            )
            .unwrap()
            .data
        else {
            panic!()
        };
        let result = app
            .execute_prepared(&prepared.id, Cancellation::default())
            .unwrap();
        let outcome: Outcome = serde_json::from_value(result.result).unwrap();
        assert_eq!(outcome.phase, Phase::Complete, "{:?}", outcome.reason);
        if stage {
            assert_eq!(f.git(&["show", ":file.txt"]), b"selected change\n");
        }
        if unstage {
            assert!(f.git(&["diff", "--cached", "--name-only"]).is_empty());
        }
        if stage || unstage {
            assert_eq!(f.git(&["rev-parse", "HEAD"]), head);
        }
        assert_eq!(fs::read(&metadata).unwrap(), b"synthetic Finder metadata");
        assert_eq!(
            fs::read(f.repo.join("file.txt")).unwrap(),
            b"selected change\n"
        );
    }
    assert_eq!(f.git(&["show", "HEAD:file.txt"]), b"selected change\n");
}

#[test]
fn cleaned_up_blocked_write_is_kept_in_history_but_not_pending_recovery() {
    use std::os::unix::fs::PermissionsExt;
    let (f, mut app, ws, wt) = setup();
    let hook = f.repo.join(".git/hooks/pre-commit");
    fs::create_dir_all(hook.parent().unwrap()).unwrap();
    fs::write(&hook, b"#!/bin/sh\nexit 1\n").unwrap();
    fs::set_permissions(&hook, fs::Permissions::from_mode(0o700)).unwrap();
    fs::write(f.repo.join("file.txt"), b"selected change\n").unwrap();
    let head = f.git(&["rev-parse", "HEAD"]);
    let Data::Review(prepared) = app
        .request(
            app.epoch(),
            Request::Propose {
                workspace: ws.clone(),
                worktree: wt,
                request: WriteRequest::Commit {
                    selected: vec![SelectedPath {
                        path: NativePath::from_path(Path::new("file.txt")),
                        source: ContentSource::WorkingTree,
                    }],
                    message: "test: rejected hook".into(),
                    hooks: HookPolicy::Execute,
                    signing: SigningPreference::Unsigned,
                },
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let result = app
        .execute_prepared(&prepared.id, Cancellation::default())
        .unwrap();
    let outcome: Outcome = serde_json::from_value(result.result).unwrap();
    assert_eq!(outcome.phase, Phase::Blocked);
    assert!(!outcome.published);
    assert_eq!(head, f.git(&["rev-parse", "HEAD"]));
    assert!(!f.repo.join(".git/index.lock").exists());
    assert!(!f.repo.join(".git/HEAD.lock").exists());
    let Data::Workspaces(workspaces) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(workspaces.recovery.is_empty());
    let db = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
    let phase: String = db
        .query_row(
            "SELECT json_extract(payload,'$.phase') FROM write_operations WHERE id=?1",
            [outcome.operation_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(phase, "blocked");
}

#[test]
fn oversized_ai_selection_keeps_metadata_and_other_files_in_context() {
    use gitfleet_core::ai::capture;
    let f = Fixture::new();
    f.commit_file();
    let large = f.repo.join("sample.wav");
    fs::write(&large, vec![b'x'; 4 * 1024 * 1024 + 1]).unwrap();
    fs::write(f.repo.join("file.txt"), "small selected change").unwrap();
    let mut spec = context_spec(["sample.wav", "file.txt"].into_iter().map(|name| SelectedPath {
        path: NativePath::Utf8(name.into()),
        source: ContentSource::WorkingTree,
    }).collect());
    spec.file_commits = 0;
    spec.branch_commits = 0;
    let before = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    assert!(!before.bundle.complete);
    assert!(before.bundle.payload.contains("sample.wav"));
    assert!(before.bundle.payload.contains("untracked"));
    assert!(before.bundle.payload.contains("small selected change"));
    assert!(!before.bundle.payload.contains("xxxxxxxx"));
    fs::write(&large, vec![b'y'; 4 * 1024 * 1024 + 2]).unwrap();
    assert_eq!(capture::revalidate(&f.repo, &spec, &before, &Default::default()).unwrap_err().kind, ErrorKind::StaleReview);
    f.git(&["add", "sample.wav"]);
    spec.selected[0].source = ContentSource::Index;
    let staged = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    assert!(!staged.bundle.complete);
    assert!(staged.bundle.payload.contains("added"));
}

#[test]
fn ai_capture_accepts_349_staged_files_including_large_binary_assets() {
    use gitfleet_core::ai::capture;
    let f = Fixture::new();
    f.commit_file();
    let mut selected = Vec::new();
    for i in 0..349 {
        let name = format!("selected-{i:03}.dat");
        let content = if i < 26 {
            vec![0; 1024 * 1024 + 1]
        } else {
            format!("Selected fixture change {i}\n").into_bytes()
        };
        fs::write(f.repo.join(&name), content).unwrap();
        selected.push(SelectedPath {
            path: NativePath::from_path(Path::new(&name)),
            source: ContentSource::Index,
        });
    }
    f.git(&["add", "--all"]);
    let before = fs::read(f.repo.join(".git/index")).unwrap();
    let head = f.git(&["rev-parse", "HEAD"]);
    let mut spec = context_spec(selected);
    spec.branch_commits = 0;
    spec.file_commits = 0;
    let captured = capture::capture(&f.repo, &spec, &Default::default()).unwrap();
    assert!(captured.bundle.payload.len() <= spec.policy.max_bytes);
    assert_eq!(captured.bundle.accounting.len(), 349 * 3);
    assert!(!captured.bundle.complete);
    assert!(
        captured
            .bundle
            .accounting
            .iter()
            .filter(|row| row.input_bytes > 1024 * 1024)
            .count()
            >= 26
    );
    assert_eq!(before, fs::read(f.repo.join(".git/index")).unwrap());
    assert_eq!(head, f.git(&["rev-parse", "HEAD"]));
    let mut duplicate = spec.clone();
    duplicate.selected.push(duplicate.selected[0].clone());
    assert_eq!(
        duplicate.validate().unwrap_err().kind,
        ErrorKind::InvalidRequest
    );
}

#[test]
fn app_preferences_load_before_workspace_sync_and_save_after_context_changes() {
    let (f, mut app, ws, _) = setup();
    assert_ne!(app.epoch(), 0);
    let before = tree_bytes(&f.repo);
    let response = app.request(0, Request::AppPreferences {}).unwrap();
    assert_eq!(response.epoch, app.epoch());
    let Data::AppPreferences(preferences) = response.data else {
        panic!()
    };
    assert_eq!(preferences.generation_timeout_seconds, 60);
    app.request(
        0,
        Request::SaveAppPreference {
            change: PreferenceChange::TextareaHeight {
                scope: None,
                field: TextareaField::CommitMessage,
                height: 310,
            },
        },
    )
    .unwrap();
    app.request(
        0,
        Request::SaveAppPreference {
            change: PreferenceChange::GenerationTimeout { seconds: 180 },
        },
    )
    .unwrap();
    assert_eq!(
        app.request(0, Request::Inventory { workspace: ws })
            .unwrap_err()
            .kind,
        ErrorKind::StaleReview
    );
    assert_eq!(
        app.request(
            0,
            Request::SaveAppPreference {
                change: PreferenceChange::GenerationTimeout { seconds: 0 },
            }
        )
        .unwrap_err()
        .kind,
        ErrorKind::InvalidRequest
    );
    for (scope, height) in [("ws/alpha", 180), ("ws/beta", 260), ("ws/shared", 220)] {
        app.request(
            0,
            Request::SaveAppPreference {
                change: PreferenceChange::TextareaHeight {
                    scope: Some(scope.into()),
                    field: TextareaField::BulkMessage,
                    height,
                },
            },
        )
        .unwrap();
    }
    drop(app);
    let mut reopened = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let preferences = reopened.app_preferences().unwrap();
    assert_eq!(preferences.generation_timeout_seconds, 180);
    assert_eq!(
        preferences.textarea_heights[&TextareaField::CommitMessage],
        310
    );
    assert_eq!(
        preferences.scoped_textarea_heights["ws/alpha"][&TextareaField::BulkMessage],
        180
    );
    assert_eq!(
        preferences.scoped_textarea_heights["ws/beta"][&TextareaField::BulkMessage],
        260
    );
    assert_eq!(
        preferences.scoped_textarea_heights["ws/shared"][&TextareaField::BulkMessage],
        220
    );
    assert_eq!(tree_bytes(&f.repo), before);
}

#[test]
fn large_files_stage_unstage_and_commit_using_git_object_ids_without_file_size_caps() {
    use std::io::Write;
    let (f, mut app, ws, wt) = setup();
    let specs = [
        ("large-catalog.tsv", 65_929_398usize),
        ("large-systems.tsv", 24_754_883usize),
    ];
    let mut expected = Vec::new();
    let mut seed = 0x123456789abcdef0u64;
    for (name, size) in specs {
        let mut file = fs::File::create(f.repo.join(name)).unwrap();
        let mut remaining = size;
        let mut buffer = [0u8; 65536];
        while remaining > 0 {
            for word in buffer.as_chunks_mut::<8>().0 {
                seed ^= seed << 13;
                seed ^= seed >> 7;
                seed ^= seed << 17;
                word.copy_from_slice(&seed.to_le_bytes());
            }
            let count = remaining.min(buffer.len());
            file.write_all(&buffer[..count]).unwrap();
            remaining -= count;
        }
        drop(file);
        expected.push((
            name,
            String::from_utf8(f.git(&["hash-object", "--no-filters", name]))
                .unwrap()
                .trim()
                .to_string(),
            size,
        ));
    }
    let paths = specs
        .iter()
        .map(|(name, _)| NativePath::from_path(Path::new(name)))
        .collect::<Vec<_>>();
    for request in [
        WriteRequest::Stage {
            paths: paths.clone(),
            hooks: HookPolicy::Execute,
        },
        WriteRequest::Unstage {
            paths: paths.clone(),
            hooks: HookPolicy::Execute,
        },
        WriteRequest::Stage {
            paths: paths.clone(),
            hooks: HookPolicy::Execute,
        },
        WriteRequest::Commit {
            selected: paths
                .iter()
                .map(|path| SelectedPath {
                    path: path.clone(),
                    source: ContentSource::Index,
                })
                .collect(),
            message: "test: commit large catalog files".into(),
            hooks: HookPolicy::Execute,
            signing: SigningPreference::Unsigned,
        },
    ] {
        let unstage = matches!(request, WriteRequest::Unstage { .. });
        let commit = matches!(request, WriteRequest::Commit { .. });
        let Data::Review(prepared) = app
            .request(
                app.epoch(),
                Request::Propose {
                    workspace: ws.clone(),
                    worktree: wt.clone(),
                    request,
                },
            )
            .unwrap()
            .data
        else {
            panic!()
        };
        let executed = app
            .execute_prepared(&prepared.id, Cancellation::default())
            .unwrap();
        let outcome: Outcome = serde_json::from_value(executed.result).unwrap();
        assert_eq!(outcome.phase, Phase::Complete, "{:?}", outcome.reason);
        if unstage {
            assert!(f.git(&["diff", "--cached", "--name-only"]).is_empty());
        } else {
            for (name, oid, size) in &expected {
                let reference = format!("{}:{name}", if commit { "HEAD" } else { "" });
                assert_eq!(
                    String::from_utf8(f.git(&["rev-parse", &reference]))
                        .unwrap()
                        .trim(),
                    oid
                );
                assert_eq!(
                    String::from_utf8(f.git(&["cat-file", "-s", &reference]))
                        .unwrap()
                        .trim(),
                    size.to_string()
                );
            }
        }
        for (name, oid, _) in &expected {
            assert_eq!(
                String::from_utf8(f.git(&["hash-object", "--no-filters", name]))
                    .unwrap()
                    .trim(),
                oid
            );
        }
    }
    assert!(f.git(&["status", "--porcelain"]).is_empty());
    f.git(&["fsck", "--strict", "--no-reflogs", "--no-dangling"]);
}

#[cfg(unix)]
#[test]
fn folder_actions_resolve_only_registered_live_targets() {
    let (f, mut app, ws, wt) = setup();
    let canonical = fs::canonicalize(&f.repo).unwrap();
    assert_eq!(app.repository_folder(&ws, None).unwrap(), canonical);
    assert_eq!(app.repository_folder(&ws, Some(&wt)).unwrap(), canonical);
    assert!(app.repository_folder("unknown", None).is_err());
    assert!(app.repository_folder(&ws, Some("unknown")).is_err());

    let alias = f.root.join("alias");
    std::os::unix::fs::symlink(&canonical, &alias).unwrap();
    let picker = app.register_directory(&alias).unwrap();
    app.request(
        app.epoch(),
        Request::Create {
            name: "Alias".into(),
            picker,
        },
    )
    .unwrap();
    let Data::Workspaces(list) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    let active = list.active.unwrap();
    assert_ne!(ws, active);
    assert!(app.repository_folder(&ws, None).is_err());
    assert_eq!(app.repository_folder(&active, None).unwrap(), canonical);
    let Data::Inventory(inventory) = app
        .request(
            app.epoch(),
            Request::Inventory {
                workspace: active.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let worktree = &inventory.entries[0].id.0;
    let moved = f.root.join("moved");
    fs::rename(&canonical, &moved).unwrap();
    assert_eq!(
        app.stored_worktree_path(&active, worktree).unwrap(),
        canonical
    );
    assert!(app.repository_folder(&active, Some(worktree)).is_err());
    std::os::unix::fs::symlink(&moved, &canonical).unwrap();
    assert!(app.repository_folder(&active, None).is_err());
}

#[test]
fn connection_before_first_model_and_saved_fill_model_survive_reopen() {
    use gitfleet_core::ai::store::Snapshot;
    fn save(app: &mut Application, change: serde_json::Value) -> Snapshot {
        let Data::AiSettings(before) = app
            .request(app.epoch(), Request::AiSettings {})
            .unwrap()
            .data
        else {
            panic!()
        };
        let request=serde_json::from_value(json!({"kind":"save_ai_settings","fingerprint":before.fingerprint,"revision":before.settings.revision,"change":change})).unwrap();
        let Data::AiSettings(after) = app.request(app.epoch(), request).unwrap().data else {
            panic!()
        };
        after
    }
    let (fixture, mut app, workspace, worktree) = setup();
    let connection = json!({"id":null,"name":"F21 fixture","provider":"ollama","endpoint":"http://127.0.0.1:1/","timeout_ms":3000,"authentication":"none"});
    let mut change = connection.clone();
    change["kind"] = json!("connection");
    let connected = save(&mut app, change);
    assert!(connected.settings.profiles.is_empty());
    let effective = || Request::EffectiveAiSettings {
        workspace: workspace.clone(),
        worktree: worktree.clone(),
        one_off: None,
    };
    assert!(app.request(app.epoch(), effective()).is_err());
    let request =
        serde_json::from_value(json!({"kind":"review_ai_discovery","connection":connection}))
            .unwrap();
    let Data::Review(review) = app.request(app.epoch(), request).unwrap().data else {
        panic!()
    };
    app.cancel_review(&review.id).unwrap();
    let mut connection = connection;
    connection["id"] = json!(connected.settings.connections[0].id);
    save(
        &mut app,
        json!({"kind":"single_setup","connection":connection,"model":"fixture-model","system_message":"Describe changes","parameters":{}}),
    );
    app.shutdown().unwrap();
    drop(app);
    let mut app =
        Application::open(&fixture.root.join("state"), fixture_options(&fixture)).unwrap();
    let Data::EffectiveAiSettings(effective) = app.request(app.epoch(), effective()).unwrap().data
    else {
        panic!()
    };
    assert_eq!(effective.profile.model, "fixture-model");
    assert_eq!(effective.connection.id, effective.profile.connection);
    fs::write(fixture.repo.join("file.txt"), b"F21 selected change\n").unwrap();
    let spec = context_spec(vec![selected_context(
        "file.txt",
        ContentSource::WorkingTree,
    )]);
    let captured =
        gitfleet_core::ai::capture::capture(&fixture.repo, &spec, &Default::default()).unwrap();
    let request = message_review(
        &workspace,
        &worktree,
        &spec,
        &captured,
        &effective.profile.id,
    );
    let Data::Review(review) = app.request(app.epoch(), request).unwrap().data else {
        panic!()
    };
    assert!(
        review.content.contains("fixture-model") && review.content.contains("F21 selected change")
    );
    app.cancel_review(&review.id).unwrap();
}

fn pull_fixture() -> (Fixture, Application, String, String, String, String) {
    let (f, app, ws, wt) = setup();
    let old = String::from_utf8(f.git(&["rev-parse", "HEAD"]))
        .unwrap()
        .trim()
        .to_owned();
    f.git(&["checkout", "-q", "-b", "incoming"]);
    fs::write(f.repo.join("incoming.txt"), "Downloaded upstream content\n").unwrap();
    f.git(&["add", "incoming.txt"]);
    f.git(&["commit", "-qm", "Incoming change"]);
    let target = String::from_utf8(f.git(&["rev-parse", "HEAD"]))
        .unwrap()
        .trim()
        .to_owned();
    f.git(&["checkout", "-q", "main"]);
    f.git(&[
        "remote",
        "add",
        "origin",
        "ssh://git@localhost:2222/test/repo.git",
    ]);
    f.git(&["update-ref", "refs/remotes/origin/main", &target]);
    f.git(&["branch", "--set-upstream-to=origin/main", "main"]);
    (f, app, ws, wt, old, target)
}
fn review_pull(app: &mut Application, workspace: &str, worktree: &str) -> ReviewDisplay {
    let Data::Review(review) = app
        .request(
            app.epoch(),
            Request::ReviewPull {
                expected_target: None,
                workspace: workspace.into(),
                worktree: worktree.into(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    review
}
#[test]
fn pull_fast_forwards_clean_worktree_and_records_result() {
    let (f, mut app, ws, wt, _, target) = pull_fixture();
    let review = review_pull(&mut app, &ws, &wt);
    assert_eq!(review.operation, Some(ReviewedOperation::Pull));
    app.request(
        app.epoch(),
        Request::ExecuteReviewedOperation {
            id: review.id,
            operation: ReviewedOperation::Pull,
        },
    )
    .unwrap();
    assert_eq!(
        String::from_utf8(f.git(&["rev-parse", "HEAD"]))
            .unwrap()
            .trim(),
        target
    );
    assert_eq!(
        fs::read_to_string(f.repo.join("incoming.txt")).unwrap(),
        "Downloaded upstream content\n"
    );
    assert!(f.git(&["status", "--porcelain"]).is_empty());
    let Data::OperationAudit(page) = app
        .request(
            app.epoch(),
            Request::OperationAudit {
                workspace: ws,
                query: OperationAuditQuery {
                    offset: 0,
                    worktree: None,
                    operation_kind: Some(OperationAuditKind::Pull),
                    result: None,
                    since_ms: None,
                    until_ms: None,
                },
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.items[0].result, OperationAuditResult::Complete);
}
#[test]
fn pull_refuses_dirty_diverged_and_changed_upstream_without_writing() {
    let (f, mut app, ws, wt, old, _) = pull_fixture();
    fs::write(f.repo.join("untracked.txt"), "keep").unwrap();
    assert!(app
        .request(
            app.epoch(),
            Request::ReviewPull {
                expected_target: None,
                workspace: ws.clone(),
                worktree: wt.clone()
            }
        )
        .is_err());
    fs::remove_file(f.repo.join("untracked.txt")).unwrap();
    let review = review_pull(&mut app, &ws, &wt);
    f.git(&["update-ref", "refs/remotes/origin/main", &old]);
    assert!(app
        .request(
            app.epoch(),
            Request::ExecuteReviewedOperation {
                id: review.id,
                operation: ReviewedOperation::Pull
            }
        )
        .is_err());
    assert!(!f.repo.join("incoming.txt").exists());
    f.git(&["checkout", "-q", "incoming"]);
    fs::write(f.repo.join("incoming.txt"), "second").unwrap();
    f.git(&["commit", "-am", "second incoming"]);
    let target = String::from_utf8(f.git(&["rev-parse", "HEAD"]))
        .unwrap()
        .trim()
        .to_owned();
    f.git(&["checkout", "-q", "main"]);
    f.git(&["update-ref", "refs/remotes/origin/main", &target]);
    fs::write(f.repo.join("local.txt"), "local").unwrap();
    f.git(&["add", "local.txt"]);
    f.git(&["commit", "-qm", "local branch diverges"]);
    assert!(app
        .request(
            app.epoch(),
            Request::ReviewPull {
                expected_target: None,
                workspace: ws,
                worktree: wt
            }
        )
        .is_err());
}
#[test]
fn pull_cancelled_review_never_updates_or_replays_on_restart() {
    let (f, mut app, ws, wt, old, _) = pull_fixture();
    let review = review_pull(&mut app, &ws, &wt);
    app.request(
        app.epoch(),
        Request::CancelReviewedOperation {
            id: review.id.clone(),
            operation: ReviewedOperation::Pull,
        },
    )
    .unwrap();
    assert!(app
        .request(
            app.epoch(),
            Request::ExecuteReviewedOperation {
                id: review.id,
                operation: ReviewedOperation::Pull
            }
        )
        .is_err());
    drop(app);
    let _reopened = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    assert_eq!(
        String::from_utf8(f.git(&["rev-parse", "HEAD"]))
            .unwrap()
            .trim(),
        old
    );
}

#[test]
fn pull_restart_reconciles_without_replay_and_preserves_unresolved_changes() {
    use gitfleet_core::writes::pull::{PullOperation, PullPhase, PullPlan};
    for published in [false, true] {
        let (f, mut app, ws, wt, old, target) = pull_fixture();
        let review = review_pull(&mut app, &ws, &wt);
        let plan: PullPlan = serde_json::from_str(&review.content).unwrap();
        drop(app);
        let db = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
        db.execute(
            "INSERT INTO state(key,value) VALUES(?1,?2)",
            rusqlite::params![
                format!("pull:{}", plan.id),
                serde_json::to_string(&PullOperation {
                    plan: plan.clone(),
                    phase: PullPhase::Running
                })
                .unwrap()
            ],
        )
        .unwrap();
        drop(db);
        if published {
            f.git(&["merge", "--ff-only", "--no-edit", &target]);
        }
        let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
        assert_eq!(
            String::from_utf8(f.git(&["rev-parse", "HEAD"]))
                .unwrap()
                .trim(),
            if published { &target } else { &old }
        );
        // A partial checkout or an external edit keeps the journal unresolved.
        fs::write(f.repo.join("unexpected.txt"), "preserve after interruption").unwrap();
        assert!(app
            .request(
                app.epoch(),
                Request::ReviewPull {
                    expected_target: None,
                    workspace: ws.clone(),
                    worktree: wt.clone()
                }
            )
            .is_err());
        assert_eq!(
            fs::read_to_string(f.repo.join("unexpected.txt")).unwrap(),
            "preserve after interruption"
        );
        fs::remove_file(f.repo.join("unexpected.txt")).unwrap();
        let _fresh = review_pull(&mut app, &ws, &wt);
        let db = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
        let phase: String = db
            .query_row(
                "SELECT json_extract(value,'$.phase') FROM state WHERE key=?1",
                [format!("pull:{}", plan.id)],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(phase, if published { "complete" } else { "not_applied" });
        assert_eq!(
            String::from_utf8(f.git(&["rev-parse", "HEAD"]))
                .unwrap()
                .trim(),
            if published { &target } else { &old }
        );
    }
}

#[test]
fn workspace_picker_matches_existing_canonical_roots_without_creating_or_consuming_selection() {
    let (f, mut app, ws, _) = setup();
    let alias = f.root.join("repo-alias");
    std::os::unix::fs::symlink(&f.repo, &alias).unwrap();
    let picker = app.register_directory(&alias).unwrap();
    let Data::WorkspaceFolderMatches(matches) = app
        .request(
            app.epoch(),
            Request::WorkspaceFolderMatches {
                picker: picker.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(matches.len(), 1);
    assert_eq!(matches[0].id.0, ws);
    // An explicitly separate definition remains possible using the same native selection.
    app.request(
        app.epoch(),
        Request::Create {
            name: "Separate settings".into(),
            picker,
        },
    )
    .unwrap();
    let Data::Workspaces(list) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(list.workspaces.len(), 2);
    assert!(app
        .request(
            app.epoch(),
            Request::WorkspaceFolderMatches {
                picker: "unregistered".into()
            }
        )
        .is_err());
}
#[test]
fn workspace_destination_is_additive_to_old_saved_state_and_survives_restart() {
    let (f, mut app, ws, _) = setup();
    let mut legacy = serde_json::to_value(DesktopState::default()).unwrap();
    legacy.as_object_mut().unwrap().remove("destination");
    legacy.as_object_mut().unwrap().remove("overview_details");
    legacy
        .as_object_mut()
        .unwrap()
        .remove("overview_calendar_collapsed");
    legacy
        .as_object_mut()
        .unwrap()
        .remove("overview_hide_zero_days");
    let legacy: DesktopState = serde_json::from_value(legacy).unwrap();
    assert_eq!(legacy.destination, WorkspaceDestination::Repositories);
    assert!(!legacy.overview_details);
    assert!(!legacy.overview_calendar_collapsed);
    assert!(!legacy.overview_hide_zero_days);
    let state = DesktopState {
        destination: WorkspaceDestination::Activity,
        overview_details: true,
        overview_calendar_collapsed: true,
        overview_hide_zero_days: true,
        ..legacy
    };
    app.request(
        app.epoch(),
        Request::SaveState {
            workspace: ws.clone(),
            state,
        },
    )
    .unwrap();
    drop(app);
    let mut reopened = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let Data::State(saved) = reopened
        .request(reopened.epoch(), Request::LoadState { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(saved.destination, WorkspaceDestination::Activity);
    assert!(saved.overview_details);
    assert!(saved.overview_calendar_collapsed);
    assert!(saved.overview_hide_zero_days);
}

#[test]
fn desktop_can_show_restoration_before_initial_scan_and_refreshes_before_ready() {
    let (f, app, ws, _) = setup();
    drop(app);
    fs::write(f.repo.join("new-on-restart.txt"), "external change").unwrap();
    let mut reopened =
        Application::open_for_desktop(&f.root.join("state"), fixture_options(&f)).unwrap();
    let Data::Workspaces(saved) = reopened
        .request(reopened.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(saved.active.as_deref(), Some(ws.as_str()));
    let Data::Inventory(current) = reopened
        .request(reopened.epoch(), Request::Scan { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(current.entries[0]
        .status
        .as_ref()
        .unwrap()
        .changes
        .iter()
        .any(|change| change.path.display() == "new-on-restart.txt"));
}

#[test]
fn closing_workspace_preserves_definitions_drafts_and_repository_files() {
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    let mut state = DesktopState::default();
    state.drafts.insert(wt.clone(), "Keep this draft".into());
    app.request(
        app.epoch(),
        Request::SaveState {
            workspace: ws.clone(),
            state,
        },
    )
    .unwrap();
    let epoch = app.epoch();
    assert!(app
        .request(
            epoch,
            Request::CloseWorkspace {
                workspace: "unknown".into()
            }
        )
        .is_err());
    app.request(
        epoch,
        Request::CloseWorkspace {
            workspace: ws.clone(),
        },
    )
    .unwrap();
    assert_ne!(epoch, app.epoch());
    let Data::Workspaces(saved) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(saved.active, None);
    assert_eq!(saved.workspaces.len(), 1);
    assert!(!app.reconcile().unwrap());
    assert_eq!(tree_bytes(&f.repo), before);
    drop(app);
    let mut app =
        Application::open_for_desktop(&f.root.join("state"), fixture_options(&f)).unwrap();
    let Data::Workspaces(saved) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(saved.active, None);
    app.request(
        app.epoch(),
        Request::Activate {
            workspace: ws.clone(),
        },
    )
    .unwrap();
    let Data::State(saved) = app
        .request(app.epoch(), Request::LoadState { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(
        saved.drafts.get(&wt).map(String::as_str),
        Some("Keep this draft")
    );
}

#[test]
fn separate_workspace_uses_saved_root_without_switching_or_copying_drafts() {
    let (f, mut app, ws, _) = setup();
    let before = tree_bytes(&f.repo);
    assert!(app
        .request(
            app.epoch(),
            Request::CreateSeparateWorkspace {
                workspace: ws.clone(),
                name: " ".into()
            }
        )
        .is_err());
    app.request(
        app.epoch(),
        Request::CreateSeparateWorkspace {
            workspace: ws.clone(),
            name: "Separate test".into(),
        },
    )
    .unwrap();
    let Data::Workspaces(saved) = app
        .request(app.epoch(), Request::Workspaces {})
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(saved.active.as_deref(), Some(ws.as_str()));
    assert_eq!(saved.workspaces.len(), 2);
    assert_eq!(saved.workspaces[0].root, saved.workspaces[1].root);
    let separate = saved
        .workspaces
        .iter()
        .find(|saved| saved.id.0 != ws)
        .unwrap();
    assert_eq!(separate.name, "Separate test");
    let separate_id = separate.id.0.clone();
    app.request(
        app.epoch(),
        Request::Activate {
            workspace: separate_id.clone(),
        },
    )
    .unwrap();
    let Data::State(saved) = app
        .request(
            app.epoch(),
            Request::LoadState {
                workspace: separate_id,
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert!(saved.drafts.is_empty());
    assert_eq!(tree_bytes(&f.repo), before);
}

#[test]
fn ignore_untracked_preserves_content_and_ignores_only_the_literal_root_path() {
    let (f, mut app, ws, wt) = setup();
    fs::create_dir(f.repo.join("nested")).unwrap();
    let name = "#local [1]*?.txt ";
    fs::write(f.repo.join(name), b"keep this file").unwrap();
    fs::write(f.repo.join("nested").join(name), b"nested remains visible").unwrap();
    fs::write(f.repo.join("#local 1other.txt"), b"not a wildcard match").unwrap();
    let existing = b"# existing comment\r\n/cache/";
    fs::write(f.repo.join(".gitignore"), existing).unwrap();
    let index = f.git(&["ls-files", "--stage"]);
    let head = f.git(&["rev-parse", "HEAD"]);
    let request = Request::IgnoreUntracked {
        workspace: ws.clone(),
        worktree: wt.clone(),
        path: NativePath::Utf8(name.into()),
    };
    let Data::Refreshed(updated) = app.request(app.epoch(), request.clone()).unwrap().data else {
        panic!()
    };
    assert!(updated
        .status
        .unwrap()
        .changes
        .iter()
        .all(|change| change.path != NativePath::Utf8(name.into())));
    assert_eq!(fs::read(f.repo.join(name)).unwrap(), b"keep this file");
    let contents = fs::read(f.repo.join(".gitignore")).unwrap();
    assert!(contents.starts_with(existing));
    assert!(contents.ends_with(b"\r\n/\\#local\\ \\[1\\]\\*\\?.txt\\ \r\n"));
    assert!(f.git_output(&["check-ignore", "--", name]).status.success());
    assert!(!f
        .git_output(&["check-ignore", "--", &format!("nested/{name}")])
        .status
        .success());
    assert!(!f
        .git_output(&["check-ignore", "--", "#local 1other.txt"])
        .status
        .success());
    assert_eq!(f.git(&["ls-files", "--stage"]), index);
    assert_eq!(f.git(&["rev-parse", "HEAD"]), head);
    assert!(app.request(app.epoch(), request).is_err());
    assert_eq!(fs::read(f.repo.join(".gitignore")).unwrap(), contents);
}

#[test]
fn ignore_tracked_preserves_local_content_and_stages_only_removal() {
    let (f, mut app, ws, wt) = setup();
    fs::write(f.repo.join("file.txt"), b"local edits").unwrap();
    let Data::Refreshed(entry) = app
        .request(
            app.epoch(),
            Request::Refresh {
                workspace: ws.clone(),
                worktree: wt.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    let request = Request::IgnoreTracked {
        workspace: ws,
        worktree: wt,
        path: NativePath::Utf8("file.txt".into()),
        generation: entry.status.unwrap().generation,
    };
    let head = f.git(&["rev-parse", "HEAD"]);
    let Data::Refreshed(updated) = app.request(app.epoch(), request).unwrap().data else {
        panic!()
    };
    assert!(updated
        .status
        .unwrap()
        .changes
        .iter()
        .any(|c| c.path == NativePath::Utf8("file.txt".into()) && c.index == 'D'));
    assert_eq!(fs::read(f.repo.join("file.txt")).unwrap(), b"local edits");
    assert!(f
        .git_output(&["check-ignore", "--", "file.txt"])
        .status
        .success());
    assert_eq!(
        f.git(&["diff", "--cached", "--name-only"]),
        b"file.txt\n"
    );
    assert_eq!(f.git(&["rev-parse", "HEAD"]), head);
}

#[test]
fn ignore_untracked_creates_gitignore_and_rejects_tracked_or_unsafe_paths() {
    let (f, mut app, ws, wt) = setup();
    for path in ["file.txt", "../outside", ".git/config", "missing.txt"] {
        assert!(app
            .request(
                app.epoch(),
                Request::IgnoreUntracked {
                    workspace: ws.clone(),
                    worktree: wt.clone(),
                    path: NativePath::Utf8(path.into())
                }
            )
            .is_err());
        assert!(!f.repo.join(".gitignore").exists());
    }
    fs::write(f.repo.join("local.log"), b"local").unwrap();
    app.request(
        app.epoch(),
        Request::IgnoreUntracked {
            workspace: ws,
            worktree: wt,
            path: NativePath::Utf8("local.log".into()),
        },
    )
    .unwrap();
    assert_eq!(
        fs::read(f.repo.join(".gitignore")).unwrap(),
        b"/local.log\n"
    );
}

#[cfg(unix)]
#[test]
fn ignore_untracked_refuses_symlink_and_hard_link_gitignore() {
    use std::os::unix::fs::symlink;
    let (f, mut app, ws, wt) = setup();
    let outside = f.root.join("outside-ignore");
    fs::write(&outside, b"untouched\n").unwrap();
    fs::write(f.repo.join("local.log"), b"local").unwrap();
    symlink(&outside, f.repo.join(".gitignore")).unwrap();
    let request = Request::IgnoreUntracked {
        workspace: ws,
        worktree: wt,
        path: NativePath::Utf8("local.log".into()),
    };
    assert!(app.request(app.epoch(), request.clone()).is_err());
    assert_eq!(fs::read(&outside).unwrap(), b"untouched\n");
    fs::remove_file(f.repo.join(".gitignore")).unwrap();
    fs::hard_link(&outside, f.repo.join(".gitignore")).unwrap();
    assert!(app.request(app.epoch(), request).is_err());
    assert_eq!(fs::read(&outside).unwrap(), b"untouched\n");
}

fn ignore_request(app: &mut Application, request: Request) -> Data {
    app.request(app.epoch(), request).unwrap().data
}
#[test]
fn ignored_files_lists_filters_and_unignores_exact_rules_without_deleting_files() {
    let (f, mut app, ws, wt) = setup();
    fs::write(f.repo.join("local.log"), b"keep").unwrap();
    ignore_request(
        &mut app,
        Request::IgnoreUntracked {
            workspace: ws.clone(),
            worktree: wt.clone(),
            path: NativePath::Utf8("local.log".into()),
        },
    );
    let Data::IgnoredFiles(page) = ignore_request(
        &mut app,
        Request::IgnoredFiles {
            workspace: ws.clone(),
            worktree: wt.clone(),
            cursor: None,
            filter: "local".into(),
        },
    ) else {
        panic!()
    };
    assert_eq!(page.paths, vec![NativePath::Utf8("local.log".into())]);
    assert!(page.complete);
    let Data::GitignoreDocument(doc) = ignore_request(
        &mut app,
        Request::ReadGitignore {
            workspace: ws.clone(),
            worktree: wt.clone(),
        },
    ) else {
        panic!()
    };
    assert_eq!(doc.content, "/local.log\n");
    let Data::Refreshed(updated) = ignore_request(
        &mut app,
        Request::UnignorePath {
            workspace: ws,
            worktree: wt,
            path: NativePath::Utf8("local.log".into()),
        },
    ) else {
        panic!()
    };
    assert!(updated
        .status
        .unwrap()
        .changes
        .iter()
        .any(|change| change.path == NativePath::Utf8("local.log".into()) && change.index == '?'));
    assert_eq!(fs::read(f.repo.join("local.log")).unwrap(), b"keep");
    assert_eq!(fs::read(f.repo.join(".gitignore")).unwrap(), b"");
}
#[test]
fn unignore_broad_patterns_and_ignored_parent_directories_preserves_other_exclusions() {
    let (f, mut app, ws, wt) = setup();
    fs::create_dir_all(f.repo.join("build/deep")).unwrap();
    for path in [
        "a.log",
        "b.log",
        "build/deep/keep.txt",
        "build/deep/other.txt",
        "build/other.txt",
    ] {
        fs::write(f.repo.join(path), b"keep").unwrap();
    }
    fs::write(f.repo.join(".gitignore"), b"# user rules\n*.log\nbuild/\n").unwrap();
    for path in ["a.log", "build/deep/keep.txt"] {
        ignore_request(
            &mut app,
            Request::UnignorePath {
                workspace: ws.clone(),
                worktree: wt.clone(),
                path: NativePath::Utf8(path.into()),
            },
        );
        assert!(!f.git_output(&["check-ignore", "--", path]).status.success());
    }
    for path in ["b.log", "build/deep/other.txt", "build/other.txt"] {
        assert!(
            f.git_output(&["check-ignore", "--", path]).status.success(),
            "{path}"
        );
    }
    assert!(fs::read(f.repo.join(".gitignore"))
        .unwrap()
        .starts_with(b"# user rules\n*.log\nbuild/\n"));
}
#[test]
fn unignore_nested_rules_and_repository_exclude_rules() {
    let (f, mut app, ws, wt) = setup();
    fs::create_dir(f.repo.join("nested")).unwrap();
    fs::write(f.repo.join("nested/.gitignore"), b"*.tmp\n").unwrap();
    fs::write(f.repo.join("nested/one.tmp"), b"one").unwrap();
    fs::write(f.repo.join("nested/two.tmp"), b"two").unwrap();
    fs::create_dir_all(f.repo.join(".git/info")).unwrap();
    fs::write(f.repo.join(".git/info/exclude"), b"*.cache\n").unwrap();
    fs::write(f.repo.join("local.cache"), b"local").unwrap();
    for path in ["nested/one.tmp", "local.cache"] {
        ignore_request(
            &mut app,
            Request::UnignorePath {
                workspace: ws.clone(),
                worktree: wt.clone(),
                path: NativePath::Utf8(path.into()),
            },
        );
        assert!(!f.git_output(&["check-ignore", "--", path]).status.success());
    }
    assert!(f
        .git_output(&["check-ignore", "--", "nested/two.tmp"])
        .status
        .success());
    assert_eq!(
        fs::read(f.repo.join(".git/info/exclude")).unwrap(),
        b"*.cache\n"
    );
    assert_eq!(
        fs::read(f.repo.join("nested/.gitignore")).unwrap(),
        b"*.tmp\n!/one.tmp\n"
    );
}
#[test]
fn gitignore_editor_saves_atomically_preserves_crlf_and_refuses_stale_documents() {
    let (f, mut app, ws, wt) = setup();
    fs::write(f.repo.join(".gitignore"), b"# existing\r\n*.log\r\n").unwrap();
    let Data::GitignoreDocument(doc) = ignore_request(
        &mut app,
        Request::ReadGitignore {
            workspace: ws.clone(),
            worktree: wt.clone(),
        },
    ) else {
        panic!()
    };
    let index = f.git(&["ls-files", "--stage"]);
    ignore_request(
        &mut app,
        Request::SaveGitignore {
            workspace: ws.clone(),
            worktree: wt.clone(),
            content: "# edited\n*.tmp\n".into(),
            fingerprint: doc.fingerprint.clone(),
        },
    );
    assert_eq!(
        fs::read(f.repo.join(".gitignore")).unwrap(),
        b"# edited\r\n*.tmp\r\n"
    );
    assert_eq!(f.git(&["ls-files", "--stage"]), index);
    fs::write(f.repo.join(".gitignore"), b"# external change\n").unwrap();
    let error = app
        .request(
            app.epoch(),
            Request::SaveGitignore {
                workspace: ws,
                worktree: wt,
                content: "overwrite".into(),
                fingerprint: doc.fingerprint,
            },
        )
        .unwrap_err();
    assert_eq!(error.kind, ErrorKind::ConcurrentChange);
    assert_eq!(
        fs::read(f.repo.join(".gitignore")).unwrap(),
        b"# external change\n"
    );
    assert!(!fs::read_dir(&f.repo).unwrap().any(|entry| entry
        .unwrap()
        .file_name()
        .to_string_lossy()
        .starts_with(".commit-command-gitignore-")));
}
#[test]
fn gitignore_editor_creates_a_missing_file_and_ignored_listing_paginates() {
    let (f, mut app, ws, wt) = setup();
    let Data::GitignoreDocument(doc) = ignore_request(
        &mut app,
        Request::ReadGitignore {
            workspace: ws.clone(),
            worktree: wt.clone(),
        },
    ) else {
        panic!()
    };
    assert!(!doc.exists);
    ignore_request(
        &mut app,
        Request::SaveGitignore {
            workspace: ws.clone(),
            worktree: wt.clone(),
            content: "*.log\n".into(),
            fingerprint: doc.fingerprint,
        },
    );
    for index in 0..205 {
        fs::write(f.repo.join(format!("local-{index:03}.log")), b"local").unwrap();
    }
    let Data::IgnoredFiles(first) = ignore_request(
        &mut app,
        Request::IgnoredFiles {
            workspace: ws.clone(),
            worktree: wt.clone(),
            cursor: None,
            filter: String::new(),
        },
    ) else {
        panic!()
    };
    assert_eq!(first.paths.len(), 200);
    assert!(!first.complete);
    let Data::IgnoredFiles(last) = ignore_request(
        &mut app,
        Request::IgnoredFiles {
            workspace: ws,
            worktree: wt,
            cursor: first.next,
            filter: String::new(),
        },
    ) else {
        panic!()
    };
    assert_eq!(last.paths.len(), 5);
    assert!(last.complete);
}

#[test]
fn unignore_treats_globs_and_pathspec_characters_as_literal_names() {
    let (f, mut app, ws, wt) = setup();
    for name in ["#file [1]*?.log", ":(glob)*.tmp"] {
        fs::write(f.repo.join(name), b"literal").unwrap();
        ignore_request(
            &mut app,
            Request::IgnoreUntracked {
                workspace: ws.clone(),
                worktree: wt.clone(),
                path: NativePath::Utf8(name.into()),
            },
        );
        ignore_request(
            &mut app,
            Request::UnignorePath {
                workspace: ws.clone(),
                worktree: wt.clone(),
                path: NativePath::Utf8(name.into()),
            },
        );
        assert_eq!(fs::read(f.repo.join(name)).unwrap(), b"literal");
    }
}

#[test]
fn repository_view_migrates_legacy_tabs_and_persists_one_shared_selection() {
    let (f, mut app, ws, wt) = setup();
    let mut legacy = DesktopState {
        active_tab: Some(wt.clone()),
        ..DesktopState::default()
    };
    legacy.tabs = vec![
        RepositoryTab {
            worktree: "other".into(),
            view: "changes".into(),
            ..RepositoryTab::default()
        },
        RepositoryTab {
            worktree: wt.clone(),
            view: "history".into(),
            ..RepositoryTab::default()
        },
    ];
    let mut raw = serde_json::to_value(&legacy).unwrap();
    raw.as_object_mut().unwrap().remove("repository_view");
    let db = rusqlite::Connection::open(f.root.join("state/state.db")).unwrap();
    db.execute(
        "INSERT OR REPLACE INTO desktop_state(workspace_id,payload) VALUES(?1,?2)",
        rusqlite::params![ws, raw.to_string()],
    )
    .unwrap();
    let Data::State(mut shared) = app
        .request(
            app.epoch(),
            Request::LoadState {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(shared.repository_view.as_deref(), Some("history"));
    assert!(shared.tabs.iter().all(|tab| tab.view == "history"));
    shared.repository_view = Some("remotes".into());
    app.request(
        app.epoch(),
        Request::SaveState {
            workspace: ws.clone(),
            state: shared.clone(),
        },
    )
    .unwrap();
    drop(app);
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let Data::State(mut restored) = app
        .request(
            app.epoch(),
            Request::LoadState {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(restored.repository_view.as_deref(), Some("remotes"));
    assert!(restored.tabs.iter().all(|tab| tab.view == "remotes"));
    restored.tabs.clear();
    restored.active_tab = None;
    app.save_presentation(app.epoch(), &ws, &restored, &BulkComposerState::default())
        .unwrap();
    let Data::State(mut empty) = app
        .request(
            app.epoch(),
            Request::LoadState {
                workspace: ws.clone(),
            },
        )
        .unwrap()
        .data
    else {
        panic!()
    };
    assert_eq!(empty.repository_view.as_deref(), Some("remotes"));
    empty.repository_view = Some("invalid".into());
    assert!(app
        .request(
            app.epoch(),
            Request::SaveState {
                workspace: ws,
                state: empty
            }
        )
        .is_err());
}

#[test]
fn upstream_presentation_history_preserves_success_and_failure_across_restart() {
    let (f, mut app, ws, wt) = setup();
    let before = tree_bytes(&f.repo);
    let legacy: DesktopState = serde_json::from_value({
        let mut raw = serde_json::to_value(DesktopState::default()).unwrap();
        raw.as_object_mut().unwrap().remove("upstream_checks");
        raw
    })
    .unwrap();
    assert!(legacy.upstream_checks.is_empty());
    let mut state = serde_json::to_value(legacy).unwrap();
    state["upstream_checks"][&wt] = json!({
        "generation":"fixture", "checked":2000,
        "error":"SSH host configuration is incomplete",
        "comparison": {
            "upstream_tip":"a".repeat(40), "ahead":0, "behind":3,
            "observed_at_ms":1000, "incoming":["aaaaaaa Update README"], "outgoing":[]
        }
    });
    let state: DesktopState = serde_json::from_value(state).unwrap();
    app.request(
        app.epoch(),
        Request::SaveState {
            workspace: ws.clone(),
            state: state.clone(),
        },
    )
    .unwrap();
    let mut invalid = state;
    invalid.upstream_checks.get_mut(&wt).unwrap().error = Some("x".repeat(4097));
    assert_eq!(
        app.request(
            app.epoch(),
            Request::SaveState {
                workspace: ws.clone(),
                state: invalid
            }
        )
        .unwrap_err()
        .kind,
        ErrorKind::InvalidRequest
    );
    drop(app);
    let mut app = Application::open(&f.root.join("state"), fixture_options(&f)).unwrap();
    let Data::State(saved) = app
        .request(app.epoch(), Request::LoadState { workspace: ws })
        .unwrap()
        .data
    else {
        panic!()
    };
    let check = &saved.upstream_checks[&wt];
    assert_eq!(check.checked, 2000);
    assert_eq!(
        check.error.as_deref(),
        Some("SSH host configuration is incomplete")
    );
    let last_success = check.comparison.as_ref().unwrap();
    assert_eq!(last_success.observed_at_ms, 1000);
    assert_eq!(last_success.behind, 3);
    assert_eq!(tree_bytes(&f.repo), before);
}

#[test]
fn single_commit_requires_explicit_review_execution_and_cancel_preserves_repository() {
    let (f, mut app, ws, wt) = setup();
    trust(&mut app, &ws, &wt);
    fs::write(f.repo.join("file.txt"), b"review this change\n").unwrap();
    let before = tree_bytes(&f.repo);
    let head = f.git(&["rev-parse", "HEAD"]);
    let request = WriteRequest::Commit {
        selected: vec![SelectedPath {
            path: NativePath::from_path(Path::new("file.txt")),
            source: ContentSource::WorkingTree,
        }],
        message: "fix: reviewed change\n\nExact reviewed body".into(),
        hooks: HookPolicy::Execute,
        signing: SigningPreference::Configured,
    };
    let prepare = |app: &mut Application| {
        let Data::Review(review) = app
            .request(
                app.epoch(),
                Request::Propose {
                    workspace: ws.clone(),
                    worktree: wt.clone(),
                    request: request.clone(),
                },
            )
            .unwrap()
            .data
        else {
            panic!("expected review")
        };
        review
    };
    let review = prepare(&mut app);
    assert_eq!(review.operation, Some(ReviewedOperation::Commit));
    let commit = review.commit.unwrap();
    assert_eq!(
        commit.message,
        "fix: reviewed change\n\nExact reviewed body\n"
    );
    assert_eq!(commit.selected.len(), 1);
    assert_eq!(commit.selected[0].source, ContentSource::WorkingTree);
    assert_eq!(before, tree_bytes(&f.repo));
    assert_eq!(head, f.git(&["rev-parse", "HEAD"]));
    app.request(
        app.epoch(),
        Request::CancelReviewedOperation {
            id: review.id.clone(),
            operation: ReviewedOperation::Commit,
        },
    )
    .unwrap();
    assert_eq!(before, tree_bytes(&f.repo));
    assert!(app
        .request(
            app.epoch(),
            Request::ExecuteReviewedOperation {
                id: review.id,
                operation: ReviewedOperation::Commit,
            }
        )
        .is_err());
    let review = prepare(&mut app);
    assert_eq!(head, f.git(&["rev-parse", "HEAD"]));
    let Data::Executed(result) = app
        .request(
            app.epoch(),
            Request::ExecuteReviewedOperation {
                id: review.id,
                operation: ReviewedOperation::Commit,
            },
        )
        .unwrap()
        .data
    else {
        panic!("expected explicit execution")
    };
    assert!(serde_json::to_value(result)
        .unwrap()
        .to_string()
        .contains("complete"));
    assert_ne!(head, f.git(&["rev-parse", "HEAD"]));
    assert_eq!(
        f.git(&["log", "-1", "--format=%B"]),
        b"fix: reviewed change\n\nExact reviewed body\n\n"
    );
}
