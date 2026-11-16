export type SaveState = "saved" | "saving" | "error";
export function SettingsSaveStatus({
  state,
  onRetry,
}: {
  state: SaveState;
  onRetry?: () => void;
}) {
  return (
    <div className={`settings-save-status ${state}`}>
      <span role="status" aria-live="polite">
        {state === "saving"
          ? "Saving…"
          : state === "error"
            ? "Couldn’t save changes."
            : "Saved · Changes save automatically."}
      </span>
      {state === "error" && onRetry && (
        <button type="button" onClick={onRetry}>
          Retry saving
        </button>
      )}
    </div>
  );
}
