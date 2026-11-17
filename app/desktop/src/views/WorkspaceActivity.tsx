import { WorkspacePageHeader } from "./WorkspacePageHeader";
import { RefreshingOverlay } from "./RefreshingOverlay";
import { useEffect, useId, useMemo, useState } from "react";
import { value, type Bridge, type Payload } from "../services/bridge";
import type {
  ActivityReport,
  ActivityViewState,
  StoredWorktree,
} from "../services/response.generated";
import { bytes, repoName, initialActivityState } from "../stores/model";
import { DatePicker } from "./DatePicker";
import { ActivityCalendar } from "./ActivityCalendar";
import { commitIdentity } from "./HistoryInspector";
import { activityDateRange, utcCalendar } from "./activityDates";
export { activityDateRange, utcCalendar } from "./activityDates";

type Period = NonNullable<ActivityViewState["period"]>;
type References = Extract<Payload, { kind: "graph" }>["value"]["references"];
const dateText = (seconds?: number | null) =>
  seconds == null ? "" : new Date(seconds * 1000).toISOString().slice(0, 10);
export function activityPeriodRange(
  period: Period,
  start: string,
  end: string,
  now: Date,
) {
  if (period === "custom") return activityDateRange(start, end);
  const days = utcCalendar(now);
  const last = days.at(-1)!;
  if (period === "today") return activityDateRange(last, last);
  return activityDateRange(
    period === "year" ? days[0] : days.at(period === "month" ? -30 : -7)!,
    last,
  );
}
const friendlyDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const validReference = (ref: string) =>
  !ref ||
  (/^refs\/(heads|tags|remotes)\/.+/.test(ref) &&
    !/[\x00-\x20\x7f~^:?*\[\\]/.test(ref) &&
    !ref.includes("..") &&
    !ref.includes("@{") &&
    !ref.includes("//") &&
    !ref.endsWith("/") &&
    !ref.endsWith(".") &&
    ref.split("/").every((p) => !p.startsWith(".") && !p.endsWith(".lock")));

export function WorkspaceActivity({
  bridge,
  workspace,
  workspaceName,
  headerDock,
  entries,
  act,
  openCommit,
  state = initialActivityState,
  onStateChange,
  hideZeroDays = false,
  onHideZeroDays = () => {},
}: {
  bridge: Bridge;
  workspace: string;
  workspaceName?: string;
  headerDock?: HTMLElement | null;
  entries: StoredWorktree[];
  act: (action: () => Promise<void>) => Promise<void>;
  openCommit: (worktree: string, oid: string) => void;
  state?: ActivityViewState;
  onStateChange?: (state: ActivityViewState) => void;
  hideZeroDays?: boolean;
  onHideZeroDays?: (hide: boolean) => void;
}) {
  const hasDates = state.since != null && state.until != null;
  const initialPeriod = hasDates ? "custom" : (state.period ?? "week");
  const [mode, setMode] = useState(state.mode);
  const [selectedDay, setSelectedDay] = useState(state.selected_day ?? "");
  const [worktree, setWorktree] = useState(state.worktree ?? "");
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [author, setAuthor] = useState(state.author);
  const [reference, setReference] = useState(state.reference);
  const [startDate, setStartDate] = useState(dateText(state.since));
  const [endDate, setEndDate] = useState(dateText(state.until));
  const [more, setMore] = useState(!!state.author || !!state.reference);
  const [validation, setValidation] = useState({ dates: "", reference: "" });
  const [filter, setFilter] = useState(() => ({
    worktree: state.worktree ?? "",
    author: state.author,
    reference: state.reference,
    period: initialPeriod as Period,
    start: dateText(state.since),
    end: dateText(state.until),
    at: Date.now(),
  }));
  const [revision, setRevision] = useState(0);
  const [report, setReport] = useState<ActivityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [references, setReferences] = useState<{
    worktree: string;
    items: References;
  } | null>(null);
  const [referenceError, setReferenceError] = useState("");
  const [referenceRevision, setReferenceRevision] = useState(0);
  const helpId = useId();
  const range = useMemo(
    () =>
      activityPeriodRange(
        filter.period,
        filter.start,
        filter.end,
        new Date(filter.at),
      ),
    [filter],
  );
  const remember = (next: typeof filter, view = mode, day = selectedDay) => {
    const dates =
      next.period === "custom" ? activityDateRange(next.start, next.end) : null;
    onStateChange?.({
      mode: view,
      worktree: next.worktree || null,
      author: next.author,
      reference: next.reference,
      period: next.period,
      since: dates?.since ?? null,
      until: dates?.until ?? null,
      selected_day: day || null,
    });
  };
  useEffect(() => {
    let live = true;
    const owner = Symbol("workspace activity");
    void act(async () => {
      try {
        const data = value(
          await bridge.request(
            {
              kind: "activity",
              workspace,
              worktree: filter.worktree || null,
              author: filter.author || null,
              reference: filter.reference || null,
              since: range.since,
              until: range.until,
            },
            owner,
          ),
          "activity",
        );
        if (live) {
          setReport(data);
          setError("");
        }
      } catch (e) {
        if (live) setError(String(e));
      } finally {
        if (live) setLoading(false);
      }
    });
    return () => {
      live = false;
      void bridge.cancel(owner).catch(() => undefined);
    };
  }, [bridge, workspace, filter, range, revision, act]);
  useEffect(() => {
    if (!more || !worktree) return;
    let live = true;
    const owner = Symbol("activity references");
    void bridge
      .request(
        {
          kind: "graph",
          workspace,
          worktree,
          scope: { kind: "local_branches" },
          cursor: null,
        },
        owner,
      )
      .then((data) => {
        if (live) {
          setReferences({
            worktree,
            items: value(data, "graph").references.filter(
              (r) => r.object_type === "commit" || r.peeled,
            ),
          });
          setReferenceError("");
        }
      })
      .catch((e) => {
        if (live) setReferenceError(String(e));
      });
    return () => {
      live = false;
      void bridge.cancel(owner).catch(() => undefined);
    };
  }, [bridge, workspace, worktree, more, referenceRevision]);
  const pending =
    worktree !== filter.worktree ||
    period !== filter.period ||
    author !== filter.author ||
    reference !== filter.reference ||
    (period === "custom" &&
      (startDate !== filter.start || endDate !== filter.end));
  const complete = !!report?.complete && report.issues.length === 0;
  const items = useMemo(
    () =>
      [...(report?.items ?? [])].sort(
        (a, b) =>
          b.commit.committer_time - a.commit.committer_time ||
          a.repository.localeCompare(b.repository) ||
          a.commit.oid.hex.localeCompare(b.commit.oid.hex),
      ),
    [report],
  );
  const name = (id: string) => {
    const entry = entries.find((e) => e.id === id);
    return entry ? repoName(entry) : "Unavailable repository";
  };
  const dayOf = (item: ActivityReport["items"][number]) =>
    dateText(item.commit.committer_time);
  const selectedItems = items.filter((item) => dayOf(item) === selectedDay);
  const restart = () => {
    setLoading(true);
    setReport(null);
    setError("");
    setFilter((current) => ({ ...current, at: Date.now() }));
    setRevision((r) => r + 1);
  };
  const apply = (reset = false) => {
    const next = reset
      ? {
          worktree: "",
          author: "",
          reference: "",
          period: "week" as Period,
          start: "",
          end: "",
          at: Date.now(),
        }
      : {
          worktree,
          author: author.trim(),
          reference: reference.trim(),
          period,
          start: startDate,
          end: endDate,
          at: Date.now(),
        };
    let datesError = "";
    try {
      activityPeriodRange(next.period, next.start, next.end, new Date(next.at));
    } catch (e) {
      datesError = e instanceof Error ? e.message : String(e);
    }
    const refError = !validReference(next.reference)
      ? "Choose a full reference such as refs/heads/main or refs/tags/v1.0."
      : "";
    setValidation({ dates: datesError, reference: refError });
    if (datesError || refError) return;
    if (reset) {
      setWorktree("");
      setAuthor("");
      setReference("");
      setPeriod("week");
      setStartDate("");
      setEndDate("");
    }
    setSelectedDay("");
    setLoading(true);
    setReport(null);
    setError("");
    setFilter(next);
    remember(next, mode, "");
  };
  const renderCommit = (item: ActivityReport["items"][number]) => (
    <button
      className="activity-commit"
      key={`${item.repository}/${item.commit.oid.hex}`}
      onClick={() => openCommit(item.worktree, item.commit.oid.hex)}
    >
      <strong>{bytes(item.commit.subject) || "Untitled commit"}</strong>
      <span>
        {name(item.worktree)} · {commitIdentity(item.commit.author)} ·{" "}
        <time
          dateTime={new Date(item.commit.committer_time * 1000).toISOString()}
        >
          {new Date(item.commit.committer_time * 1000).toLocaleTimeString(
            undefined,
            { hour: "numeric", minute: "2-digit", timeZone: "UTC" },
          )}{" "}
          UTC
        </time>
      </span>
      <small>
        <code>{item.commit.oid.hex.slice(0, 8)}</code> · Open in History →
      </small>
    </button>
  );
  const groups = (list: typeof items) =>
    [...new Set(list.map(dayOf))].map((day) => (
      <section className="activity-day" key={day}>
        <h3>{friendlyDate(day)}</h3>
        {list.filter((i) => dayOf(i) === day).map(renderCommit)}
      </section>
    ));
  const refsReady = references?.worktree === worktree;
  return (
    <section className="workspace-activity">
      <RefreshingOverlay open={loading} label="Refreshing workspace activity" />
      <WorkspacePageHeader target={headerDock} className="workspace-activity">
        <header className="activity-header">
          <div>
            <h1>Workspace Activity</h1>
            {workspaceName && <strong>{workspaceName}</strong>}
            <p className="muted">Explore commits across this workspace.</p>
          </div>
          <button disabled={loading} onClick={restart}>
            Refresh activity
          </button>
        </header>
        <details className="activity-explanation">
          <summary>About activity and coverage</summary>
          <p>
            Commits are read locally across local branches unless a branch or
            tag filter is applied. Dates use commit time in UTC. Linked
            worktrees share one repository identity, so the same commit is
            counted once per repository. Repository groups do not represent
            branch ancestry. Refresh activity does not contact a remote server.
          </p>
        </details>
        <form
          className="activity-filter-panel"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <div className="activity-filters">
            <label>
              Repository
              <select
                aria-label="Activity repository"
                value={worktree}
                onChange={(e) => {
                  setWorktree(e.target.value);
                  setReference("");
                  setReferenceError("");
                  setReferences(null);
                }}
              >
                <option value="">Entire workspace</option>
                {worktree && !entries.some((e) => e.id === worktree) && (
                  <option value={worktree}>
                    Unavailable repository · {worktree}
                  </option>
                )}
                {entries.map((e) => (
                  <option key={e.id} value={e.id}>
                    {repoName(e)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Period
              <select
                aria-label="Activity period"
                value={period}
                onChange={(e) => {
                  const next = e.target.value as Period;
                  if (next === "custom" && !startDate && !endDate) {
                    const current = activityPeriodRange(
                      period,
                      startDate,
                      endDate,
                      new Date(),
                    );
                    setStartDate(current.days[0]);
                    setEndDate(current.days.at(-1)!);
                  }
                  setPeriod(next);
                }}
              >
                <option value="today">Today</option>
                <option value="week">Last 7 days</option>
                <option value="month">Last 30 days</option>
                <option value="year">Last 12 months</option>
                <option value="custom">Custom dates</option>
              </select>
            </label>
            {period === "custom" && (
              <fieldset className="activity-custom-dates">
                <legend>Custom dates · UTC</legend>
                <label>
                  Start date
                  <DatePicker
                    label="Activity start date"
                    min="1970-01-01"
                    value={startDate}
                    onChange={setStartDate}
                    invalid={!!validation.dates}
                    describedBy={`${helpId}-dates`}
                  />
                </label>
                <label>
                  End date
                  <DatePicker
                    label="Activity end date"
                    min="1970-01-01"
                    value={endDate}
                    onChange={setEndDate}
                    invalid={!!validation.dates}
                    describedBy={`${helpId}-dates`}
                  />
                </label>
                <p id={`${helpId}-dates`}>
                  {validation.dates ||
                    "YYYY-MM-DD · UTC. Both dates are included. Choose up to 400 days."}
                </p>
                {validation.dates && (
                  <span role="alert" className="sr-only">
                    {validation.dates}
                  </span>
                )}
              </fieldset>
            )}
          </div>
          <details
            open={more}
            onToggle={(e) => setMore(e.currentTarget.open)}
            className="activity-more-filters"
          >
            <summary>
              More filters{filter.author || filter.reference ? " · Active" : ""}
            </summary>
            <div className="activity-filters">
              <label>
                Author
                <input
                  aria-label="Activity author"
                  placeholder="Name or email contains…"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                />
              </label>
              <label>
                Branch or tag
                {worktree ? (
                  <select
                    aria-label="Activity reference"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  >
                    <option value="">All local branches</option>
                    {reference &&
                      !references?.items.some((r) => r.name === reference) && (
                        <option value={reference}>
                          {reference} · saved reference
                        </option>
                      )}
                    {refsReady &&
                      references.items.map((r) => (
                        <option key={r.name} value={r.name}>
                          {r.name.startsWith("refs/heads/")
                            ? `Branch · ${r.name.slice(11)}`
                            : r.name.startsWith("refs/tags/")
                              ? `Tag · ${r.name.slice(10)}`
                              : `Cached remote · ${r.name.replace(/^refs\/remotes\//, "")}`}
                        </option>
                      ))}
                  </select>
                ) : (
                  <input
                    aria-label="Activity reference"
                    value={reference}
                    placeholder="All local branches"
                    onChange={(e) => setReference(e.target.value)}
                    aria-describedby={`${helpId}-reference`}
                    aria-invalid={!!validation.reference}
                  />
                )}
              </label>
            </div>
            <p id={`${helpId}-reference`} className="muted">
              {worktree
                ? "Choose a locally recorded branch or tag."
                : "Optional exact full reference, for example refs/heads/main. Applied to each repository; repositories without that reference report incomplete coverage."}
            </p>
            {worktree && !refsReady && !referenceError && (
              <p role="status">Loading branches and tags…</p>
            )}
            {referenceError && (
              <p role="alert">
                Could not load branches and tags.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setReferenceError("");
                    setReferenceRevision((r) => r + 1);
                  }}
                >
                  Retry branches and tags
                </button>
              </p>
            )}
            {validation.reference && <p role="alert">{validation.reference}</p>}
          </details>
          <div className="activity-filter-actions">
            <button
              className={pending ? "filters-pending" : undefined}
              disabled={loading}
            >
              Apply filters
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => apply(true)}
            >
              Reset filters
            </button>
            {pending && (
              <span role="status">Filter changes have not been applied.</span>
            )}
          </div>
        </form>
        <nav className="activity-view-switch" aria-label="Activity view">
          {(
            [
              ["timeline", "Timeline"],
              ["lanes", "By repository"],
              ["heatmap", "Calendar"],
            ] as const
          ).map(([view, label]) => (
            <button
              key={view}
              aria-pressed={mode === view}
              onClick={() => {
                setMode(view);
                remember(filter, view);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        <p className="activity-applied-scope">
          {friendlyDate(range.days[0])}
          {range.days.length > 1
            ? ` – ${friendlyDate(range.days.at(-1)!)}`
            : ""}{" "}
          · UTC · {filter.worktree ? name(filter.worktree) : "Entire workspace"}{" "}
          ·{" "}
          {filter.author ? `Author contains “${filter.author}”` : "All authors"}{" "}
          · {filter.reference || "All local branches"}
        </p>
      </WorkspacePageHeader>
      {loading ? (
        <p aria-hidden="true">Loading activity…</p>
      ) : error ? (
        <div role="alert">
          <p>Activity unavailable: {error}</p>
          <button onClick={restart}>Retry activity</button>
        </div>
      ) : (
        report && (
          <>
            <WorkspacePageHeader
              target={headerDock}
              className="workspace-activity"
            >
              <p role="status" className="activity-result-summary">
                {complete ? "" : "Partial activity · At least "}
                {items.length} {items.length === 1 ? "commit" : "commits"} ·{" "}
                {new Set(items.map((i) => i.repository)).size}{" "}
                {new Set(items.map((i) => i.repository)).size === 1
                  ? "repository"
                  : "repositories"}
                {!complete && " · Unchecked days are not confirmed zero."}
              </p>
              {!complete && (
                <details className="activity-coverage">
                  <summary>Activity coverage details</summary>
                  <p>
                    Query limits, shallow history, or unavailable repositories
                    can limit the results.
                  </p>
                  {report.issues.map((issue, i) => (
                    <p key={i}>{issue.message}</p>
                  ))}
                </details>
              )}
            </WorkspacePageHeader>
            {mode === "heatmap" ? (
              <>
                <WorkspacePageHeader
                  target={headerDock}
                  className="workspace-activity"
                >
                  <ActivityCalendar
                    days={range.days}
                    report={report}
                    hideZeroDays={hideZeroDays}
                    onHideZeroDays={onHideZeroDays}
                    selectedDay={selectedDay}
                    onSelectedDay={(day) => {
                      setSelectedDay(day);
                      remember(filter, mode, day);
                    }}
                    onOpenDay={(day) => {
                      setSelectedDay(day);
                      remember(filter, mode, day);
                    }}
                  ></ActivityCalendar>
                </WorkspacePageHeader>
                {selectedDay && range.days.includes(selectedDay) && (
                  <section className="activity-selected-day">
                    <div className="section-title">
                      <h2>Commits on {friendlyDate(selectedDay)}</h2>
                      <button
                        onClick={() => {
                          setSelectedDay("");
                          remember(filter, mode, "");
                        }}
                      >
                        Clear selected day
                      </button>
                    </div>
                    {selectedItems.length ? (
                      selectedItems.map(renderCommit)
                    ) : (
                      <p>
                        {complete
                          ? "No commits on this day match the filters."
                          : "No commits observed on this day. Coverage is incomplete."}
                      </p>
                    )}
                  </section>
                )}
              </>
            ) : items.length ? (
              mode === "timeline" ? (
                <div className="activity-timeline">{groups(items)}</div>
              ) : (
                <div className="activity-repositories">
                  {[...new Set(items.map((i) => i.repository))].map(
                    (repository) => {
                      const list = items.filter(
                        (i) => i.repository === repository,
                      );
                      return (
                        <section
                          className="activity-repository"
                          key={repository}
                        >
                          <h2>
                            {name(list[0].worktree)}{" "}
                            <small>
                              · {list.length}{" "}
                              {list.length === 1 ? "commit" : "commits"}
                            </small>
                          </h2>
                          {groups(list)}
                        </section>
                      );
                    },
                  )}
                </div>
              )
            ) : (
              <div className="activity-empty">
                <h2>
                  {complete
                    ? "No commits match these filters"
                    : "No commits observed"}
                </h2>
                <p>
                  {complete
                    ? "Try a longer period or reset the filters."
                    : "Coverage is incomplete. Review the coverage details or retry activity."}
                </p>
                <button onClick={() => apply(true)}>Reset filters</button>
              </div>
            )}
          </>
        )
      )}
    </section>
  );
}
