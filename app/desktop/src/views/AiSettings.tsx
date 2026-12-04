import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type { Bridge } from "../services/bridge";
import { BackShortcut } from "./BackShortcut";
import { WorkspaceSettings } from "./WorkspaceSettings";
import { SettingsSaveStatus, type SaveState } from "./SettingsSaveStatus";
import { SingleAiSetup } from "./SingleAiSetup";

import { AuthenticationSettings } from "./AuthenticationSettings";

export const sections = {
  appearance: "Appearance",
  ai: "AI",
  authentication: "Authentication profiles",
  workspaces: "Workspaces",
} as const;
const sectionIds = [
  "appearance",
  "ai",
  "authentication",
  "workspaces",
] as const;

export function AiSettings({
  bridge,
  workspace,
  disabled,
  uiScale = 100,
  onUiScaleChange,
  theme = "system",
  onThemeChange,
  standalone = false,
  onRequestClose,
  onWorkspacesChanged,
  initialSection,
  onSectionChange,
  onFlushReady,
}: {
  initialSection?: keyof typeof sections;
  onSectionChange?: (section: keyof typeof sections) => void;
  bridge: Bridge;
  workspace: string | null;
  worktree?: string;
  disabled: boolean;
  uiScale?: number;
  onUiScaleChange?: (percent: number) => Promise<void>;
  theme?: string;
  onThemeChange?: (theme: string) => void | Promise<void>;
  standalone?: boolean;
  onWorkspacesChanged?: () => Promise<void>;
  onRequestClose?: () => void;
  onFlushReady?: (flush: () => Promise<boolean>) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const workspaceChange = useRef<Promise<void> | null>(null);
  const [changingWorkspaces, setChangingWorkspaces] = useState(false);
  const flushAi = useRef<() => Promise<boolean>>(async () => true);
  async function closeSettings() {
    await workspaceChange.current;
    await appearanceWork.current;
    if (appearanceFailed.current) {
      selectPane("appearance");
      return;
    }
    if (!(await flushAi.current())) {
      selectPane("ai");
      return;
    }
    if (onRequestClose) onRequestClose();
    else dialog.current?.close();
  }

  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [scaleDraft, setScaleDraft] = useState<number | null>(null);
  const [scaleText, setScaleText] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [canRetryAppearance, setCanRetryAppearance] = useState(false);
  const [scaleError, setScaleError] = useState("");
  const appearanceWork = useRef<Promise<void>>(Promise.resolve());
  const appearanceFailed = useRef(false);
  const failedAppearance = useRef(
    new Map<
      "scale" | "theme",
      { change: () => Promise<void>; error: string }
    >(),
  );
  const invalidScale = useRef(false);
  const appearanceVersion = useRef(0);
  const displayedScale = scaleDraft ?? uiScale;
  function saveAppearance(
    change: () => Promise<void>,
    field: "scale" | "theme" = "scale",
  ) {
    const version = ++appearanceVersion.current;
    setSaveState("saving");
    if (field === "scale") {
      invalidScale.current = false;
      setScaleError("");
    }
    const updateStatus = () => {
      if (version !== appearanceVersion.current) return;
      const errors = [...failedAppearance.current.values()].map(
        (item) => item.error,
      );
      setCanRetryAppearance(errors.length > 0);
      appearanceFailed.current = errors.length > 0 || invalidScale.current;
      setError(errors.join("\n"));
      setSaveState(appearanceFailed.current ? "error" : "saved");
    };
    appearanceWork.current = appearanceWork.current
      .then(change)
      .then(() => {
        failedAppearance.current.delete(field);
        updateStatus();
      })
      .catch((failure) => {
        failedAppearance.current.set(field, {
          change,
          error: failure instanceof Error ? failure.message : String(failure),
        });
        updateStatus();
      });
  }
  function changeScale(percent: number) {
    if (!onUiScaleChange) return;
    if (
      !Number.isFinite(percent) ||
      percent < 75 ||
      percent > 200 ||
      percent % 5 !== 0
    ) {
      setScaleError("Enter a scale from 75% to 200%, in steps of 5%.");
      setSaveState("error");
      appearanceFailed.current = true;
      invalidScale.current = true;
      setCanRetryAppearance(failedAppearance.current.size > 0);
      return;
    }
    setScaleDraft(percent);
    setScaleText(null);
    saveAppearance(async () => {
      try {
        await onUiScaleChange(percent);
      } catch (error) {
        setScaleError(error instanceof Error ? error.message : String(error));
        throw error;
      }
    });
  }
  const [tab, setTab] = useState<keyof typeof sections>(() => {
    if (initialSection) return initialSection;
    try {
      const saved = localStorage.getItem("commit-command.settings-pane");
      return sectionIds.find((id) => id === saved) ?? "appearance";
    } catch {
      return "appearance";
    }
  });
  const [aiVisited, setAiVisited] = useState(tab === "ai");
  const selectPane = useCallback((next: keyof typeof sections) => {
    if (next === "ai") setAiVisited(true);
    setTab(next);
  }, []);
  useEffect(() => {
    onFlushReady?.(async () => {
      await workspaceChange.current;
      await appearanceWork.current;
      if (appearanceFailed.current) {
        selectPane("appearance");
        return false;
      }
      const saved = await flushAi.current();
      if (!saved) selectPane("ai");
      return saved;
    });
  }, [onFlushReady, selectPane]);
  const [open, setOpen] = useState(standalone);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const authAct = useCallback(async (action: () => Promise<void>) => {
    setAuthBusy(true);
    try {
      await action();
    } catch (failure) {
      setError(String(failure));
    } finally {
      setAuthBusy(false);
    }
  }, []);
  useEffect(() => {
    if (!open || tab !== "authentication") return;
    let active = true;
    void bridge
      .capabilities()
      .then((caps) => {
        if (active) setAuthEnabled(caps.writes_enabled);
      })
      .catch((failure) => {
        if (active) setError(String(failure));
      });
    return () => {
      active = false;
    };
  }, [open, tab, bridge]);
  const [error, setError] = useState("");
  const [aiError, setAiError] = useState("");
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const pending = saveState === "saving";
  useEffect(() => {
    onSectionChange?.(tab);
    try {
      localStorage.setItem("commit-command.settings-pane", tab);
    } catch {
      /* Pane memory is optional presentation state. */
    }
  }, [tab, onSectionChange]);
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (
      ![
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Home",
        "End",
      ].includes(event.key)
    )
      return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? sectionIds.length - 1
          : (index +
              (["ArrowDown", "ArrowRight"].includes(event.key) ? 1 : -1) +
              sectionIds.length) %
            sectionIds.length;
    selectPane(sectionIds[next]);
    tabs.current[next]?.focus();
  }
  return (
    <>
      {!standalone && (
        <button
          ref={trigger}
          disabled={disabled}
          onClick={() => {
            setOpen(true);
            dialog.current?.showModal();
          }}
        >
          Settings…
        </button>
      )}
      <dialog
        ref={dialog}
        open={standalone || undefined}
        className="ai-settings-dialog"
        aria-labelledby="ai-settings-title"
        onCancel={(event) => {
          event.preventDefault();
          void closeSettings();
        }}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus();
        }}
      >
        <header>
          <div>
            <span className="settings-eyebrow">Settings</span>
            <h2 id="ai-settings-title">{sections[tab]}</h2>
          </div>
          <button onClick={() => void closeSettings()}>Close settings</button>
        </header>
        {(error || aiError) && (
          <div role="alert" className="error settings-error-banner">
            <span>{[error, aiError].filter(Boolean).join("\n")}</span>
          </div>
        )}
        <div className="settings-layout">
          <div
            className="settings-sidebar"
            role="tablist"
            aria-label="Settings sections"
            aria-orientation="vertical"
          >
            {sectionIds.map((id, i) => (
              <button
                key={id}
                disabled={changingWorkspaces}
                role="tab"
                id={`settings-tab-${id}`}
                aria-controls={`settings-panel-${id}`}
                aria-selected={tab === id}
                tabIndex={tab === id ? 0 : -1}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                onKeyDown={(e) => navigate(e, i)}
                onClick={() => selectPane(id)}
              >
                {sections[id]}
              </button>
            ))}
          </div>
          <div className="settings-content" ref={content}>
            <div
              role="tabpanel"
              id="settings-panel-appearance"
              aria-labelledby="settings-tab-appearance"
              hidden={tab !== "appearance"}
            >
              <section aria-label="Appearance settings">
                <p className="settings-description">
                  Choose how Commit Command looks on this computer.
                </p>
                <SettingsSaveStatus
                  state={saveState}
                  onRetry={
                    canRetryAppearance
                      ? () => {
                          for (const [
                            field,
                            failure,
                          ] of failedAppearance.current)
                            saveAppearance(failure.change, field);
                        }
                      : undefined
                  }
                />
                <label>
                  Color theme
                  <select
                    aria-label="Settings color theme"
                    value={theme}
                    onChange={(event) => {
                      const next = event.target.value;
                      saveAppearance(async () => {
                        await onThemeChange?.(next);
                      }, "theme");
                    }}
                    disabled={!onThemeChange}
                  >
                    <option value="system">System</option>
                    <option value="dark">Dark</option>
                    <option value="light">Light</option>
                  </select>
                </label>
                <label>
                  UI scale
                  <span className="ui-scale-control">
                    <input
                      type="range"
                      aria-label="UI scale"
                      min={75}
                      max={200}
                      step={5}
                      value={displayedScale}
                      aria-valuetext={`${displayedScale}%`}
                      disabled={!onUiScaleChange}
                      onChange={(event) =>
                        void changeScale(Number(event.target.value))
                      }
                    />
                    <span className="scale-percentage">
                      <input
                        type="number"
                        aria-label="UI scale percentage"
                        aria-describedby="scale-help scale-error"
                        aria-invalid={!!scaleError}
                        min={75}
                        max={200}
                        step={5}
                        value={scaleText ?? displayedScale}
                        disabled={!onUiScaleChange}
                        onChange={(event) => setScaleText(event.target.value)}
                        onBlur={() => {
                          if (scaleText !== null)
                            changeScale(Number(scaleText));
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") event.currentTarget.blur();
                        }}
                      />
                      %
                    </span>
                  </span>
                </label>
                <p id="scale-help">
                  75%–200%, in steps of 5%. The application updates immediately.
                  Settings uses the new scale when reopened. Saved on this
                  computer.
                </p>
                {scaleError && (
                  <p id="scale-error" className="error">
                    {scaleError}
                  </p>
                )}
                <button
                  type="button"
                  disabled={
                    pending ||
                    !onUiScaleChange ||
                    (displayedScale === 100 &&
                      scaleText === null &&
                      !scaleError)
                  }
                  onClick={() => void changeScale(100)}
                >
                  Reset UI scale to 100%
                </button>
                {open && tab === "appearance" && <BackShortcut />}
              </section>
            </div>
            <div
              role="tabpanel"
              id="settings-panel-authentication"
              aria-labelledby="settings-tab-authentication"
              hidden={tab !== "authentication"}
            >
              {open && tab === "authentication" && (
                <AuthenticationSettings
                  manager
                  bridge={bridge}
                  workspace={workspace ?? ""}
                  worktree=""
                  remotes={[]}
                  busy={authBusy}
                  enabled={authEnabled}
                  act={authAct}
                />
              )}
            </div>
            <div
              role="tabpanel"
              id="settings-panel-workspaces"
              aria-labelledby="settings-tab-workspaces"
              hidden={tab !== "workspaces"}
            >
              {open && tab === "workspaces" && (
                <WorkspaceSettings
                  trackChange={(change) => {
                    workspaceChange.current = change;
                    setChangingWorkspaces(true);
                    void change.finally(() => {
                      workspaceChange.current = null;
                      setChangingWorkspaces(false);
                    });
                  }}
                  bridge={bridge}
                  currentWorkspace={workspace}
                  onChanged={onWorkspacesChanged}
                />
              )}
            </div>
            <div
              role="tabpanel"
              id="settings-panel-ai"
              aria-labelledby="settings-tab-ai"
              hidden={tab !== "ai"}
            >
              {open && aiVisited && (
                <SingleAiSetup
                  bridge={bridge}
                  onError={setAiError}
                  onFlushReady={(flush) => {
                    flushAi.current = flush;
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
