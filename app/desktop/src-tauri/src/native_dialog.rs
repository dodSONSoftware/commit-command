use tauri::{Runtime, WebviewWindow};

/// The main renderer's modal guard blocks workspace input until this owned window closes.
pub(super) async fn present<R: Runtime>(
    parent: &WebviewWindow<R>,
    dialog: &WebviewWindow<R>,
) -> Result<(), String> {
    let (closed, receive) = std::sync::mpsc::channel();
    dialog.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            let _ = closed.send(());
        }
    });
    dialog
        .show()
        .and_then(|()| dialog.set_focus())
        .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        receive
            .recv()
            .map_err(|_| "Dialog close was interrupted".to_owned())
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
