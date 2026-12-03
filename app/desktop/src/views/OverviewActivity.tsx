import { useEffect, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import type { ActivityReport } from "../services/response.generated";
import { ActivityCalendar } from "./ActivityCalendar";
import { utcCalendar } from "./activityDates";
export function OverviewActivity({
  bridge,
  suppressOverlay = false,
  workspace,
  enabled,
  revision,
  collapsed,
  onCollapsed,
  hideZeroDays,
  onHideZeroDays,
  onOpenDay,
  onOpenActivity,
}: {
  bridge: Bridge;
  suppressOverlay?: boolean;
  workspace: string;
  enabled: boolean;
  revision: number;
  hideZeroDays: boolean;
  onHideZeroDays: (hide: boolean) => void;
  collapsed: boolean;
  onCollapsed: (collapsed: boolean) => void;
  onOpenDay: (day: string) => void;
  onOpenActivity: () => void;
}) {
  const [days, setDays] = useState(() => utcCalendar(new Date()));
  const [report, setReport] = useState<ActivityReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled || collapsed) return;
    let live = true;
    const owner = Symbol("overview activity");
    void Promise.resolve().then(async () => {
      if (!live) return;
      const range = utcCalendar(new Date());
      setDays(range);
      setLoading(true);
      setError("");
      try {
        const data = await bridge.request(
          {
            kind: "activity",
            workspace,
            worktree: null,
            author: null,
            reference: null,
            since: Date.parse(`${range[0]}T00:00:00Z`) / 1000,
            until: Date.parse(`${range.at(-1)}T00:00:00Z`) / 1000 + 86399,
          },
          owner,
        );
        if (live) setReport(value(data, "activity"));
      } catch (error) {
        if (live) {
          setError(String(error));
          setReport(null);
        }
      } finally {
        if (live) setLoading(false);
      }
    });
    return () => {
      live = false;
      void bridge.cancel(owner).catch(() => undefined);
    };
  }, [bridge, workspace, enabled, collapsed, revision, retry]);
  const refreshing = enabled && loading && !suppressOverlay;
  const complete = !!report?.complete && report.issues.length === 0;
  return (
    <section
      className="overview-activity"
      aria-label="Workspace commit activity"
    >
      <div className="overview-activity-title">
        <button
          aria-expanded={!collapsed}
          onClick={() => onCollapsed(!collapsed)}
        >
          Workspace commit activity
        </button>
        <button onClick={onOpenActivity}>View activity…</button>
      </div>
      {!collapsed && (
        <div className="activity-card-body">
          <div inert={refreshing}>
            <p className="muted activity-scope">
              All authors · All local branches · UTC · {days[0]} – {days.at(-1)}
            </p>
            {!refreshing && (loading || !enabled) && (
              <p role="status">
                {!enabled
                  ? "Activity will refresh when the workspace is ready."
                  : "Loading workspace activity…"}
              </p>
            )}
            {error && (
              <p role="status">
                Activity unavailable.{" "}
                <button onClick={() => setRetry((value) => value + 1)}>
                  Retry activity
                </button>
                <span className="sr-only">{error}</span>
              </p>
            )}
            {report && (
              <>
                <p role="status">
                  {complete
                    ? report.items.length === 0
                      ? "No commits in this period."
                      : `${report.items.length} commits in this period.`
                    : `Partial history · At least ${report.items.length} observed commits. Unchecked days are not confirmed zero.`}
                </p>
                {report.issues.length > 0 && (
                  <details>
                    <summary>Activity coverage details</summary>
                    {report.issues.map((issue, index) => (
                      <p key={index}>{issue.message}</p>
                    ))}
                  </details>
                )}
                <ActivityCalendar
                  days={days}
                  report={report}
                  hideZeroDays={hideZeroDays}
                  onHideZeroDays={onHideZeroDays}
                  onOpenDay={onOpenDay}
                />
              </>
            )}
          </div>
          {refreshing && (
            <div className="activity-card-loading" role="status">
              <span className="workspace-spinner" aria-hidden="true" />
              Refreshing workspace activity…
            </div>
          )}
        </div>
      )}
    </section>
  );
}
