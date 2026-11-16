use tauri::{Runtime, WebviewWindow};

/// The main renderer's modal guard blocks workspace input until this owned window closes.
pub(super) async fn present_settings<R: Runtime>(
    parent: &WebviewWindow<R>,
    settings: &WebviewWindow<R>,
) -> Result<(), String> {
    let (closed, receive) = std::sync::mpsc::channel();
    settings.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            let _ = closed.send(());
        }
    });
    settings
        .show()
        .and_then(|()| settings.set_focus())
        .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        receive
            .recv()
            .map_err(|_| "Settings close was interrupted".to_owned())
    })
    .await
    .map_err(|e| e.to_string())??;
    parent.set_focus().map_err(|e| e.to_string())
}

/// AI Assist is the user action authorizing its captured repository context.
/// Core still validates the frozen source, destination and cancellation before sending.
pub(super) fn authorize_ai_assist_source(review: &gitfleet_core::ai::provider::Review) -> bool {
    review.purpose == gitfleet_core::ai::provider::Purpose::AssistedMessages
        && review.source.is_some()
}
