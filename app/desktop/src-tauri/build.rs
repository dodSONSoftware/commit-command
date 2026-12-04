fn main() {
    let version_path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../VERSION");
    println!("cargo:rerun-if-changed={}", version_path.display());
    let version = std::fs::read_to_string(version_path).expect("Read root VERSION");
    assert_eq!(
        version.trim(),
        env!("CARGO_PKG_VERSION"),
        "Desktop version differs from VERSION; run npm run version:sync in app/desktop"
    );
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "open_settings",
            "open_history_viewer",
            "open_ai_suggestions",
            "use_ai_suggestion",
            "set_settings_theme",
            "desktop_capabilities",
            "set_ui_scale",
            "manage_ai_token",
            "open_project_repository",
            "repository_path_action",
            "dispatch",
            "pick_directory",
            "pick_ai_import",
            "pick_authentication_file",
            "job_status",
            "cancel_job",
            "close_snapshot",
            "settings_flush_done",
        ]),
    ))
    .expect("Tauri command permission generation failed");
}
