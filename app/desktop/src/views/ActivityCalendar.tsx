import { DatePicker } from "./DatePicker";
import { useState, type CSSProperties, type ReactNode } from "react";
import type { ActivityReport } from "../services/response.generated";

export function ActivityCalendar({
  days,
  report,
  hideZeroDays,
  onHideZeroDays,
  onOpenDay,
  selectedDay: selected,
  onSelectedDay,
  children,
}: {
  children?: ReactNode;
  days: string[];
  report: ActivityReport;
  hideZeroDays: boolean;
  onHideZeroDays: (hide: boolean) => void;
  onOpenDay: (day: string) => void;
  selectedDay?: string;
  onSelectedDay?: (day: string) => void;
}) {
  const [localDay, setLocalDay] = useState("");
  const selectedDay = selected ?? localDay;
  const setSelectedDay = onSelectedDay ?? setLocalDay;
  const counts = new Map<string, number>();
  for (const item of report.items) {
    const day = new Date(item.commit.committer_time * 1000)
      .toISOString()
      .slice(0, 10);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const complete = report.complete && report.issues.length === 0;
  const countLabel = (day: string) => {
    const count = counts.get(day) ?? 0;
    return !complete
      ? count
        ? `at least ${count} observed commits`
        : "not fully checked"
      : `${count} commits`;
  };
  const listedDays = days.filter(
    (day) => !hideZeroDays || !complete || (counts.get(day) ?? 0) > 0,
  );
  const offset = new Date(`${days[0]}T00:00:00Z`).getUTCDay();
  const weeks = Math.ceil((offset + days.length) / 7);
  const focusDay = selectedDay || days.at(-1)!;
  return (
    <div className="activity-calendar">
      <div className="overview-calendar-scroll">
        <div
          className="overview-calendar"
          style={
            {
              "--calendar-weeks": weeks,
              minWidth: Math.min(720, weeks * 20 + 38),
              width: weeks * 20 + 38,
            } as CSSProperties
          }
        >
          <div className="calendar-months" aria-hidden="true">
            {Array.from({ length: weeks }, (_, week) => {
              const day = days[Math.max(0, week * 7 - offset)];
              const previous = days[Math.max(0, (week - 1) * 7 - offset)];
              return (
                <span key={week}>
                  {day &&
                  (week === 0 || day.slice(0, 7) !== previous.slice(0, 7))
                    ? new Date(`${day}T00:00:00Z`).toLocaleString(undefined, {
                        month: "short",
                        timeZone: "UTC",
                      })
                    : ""}
                </span>
              );
            })}
          </div>
          <div className="calendar-weekdays" aria-hidden="true">
            <span>Mon</span>
            <span>Wed</span>
            <span>Fri</span>
          </div>
          <div
            className="calendar-days"
            role="group"
            aria-label="Daily commits. Use arrow keys to move, Enter to open a day."
          >
            {Array.from({ length: offset }, (_, i) => (
              <span key={`empty-${i}`} aria-hidden="true" />
            ))}
            {days.map((day, index) => (
              <button
                key={day}
                type="button"
                className={`calendar-day intensity-${!complete && !counts.get(day) ? "unknown" : Math.min(counts.get(day) ?? 0, 4)}`}
                aria-label={`${day}: ${countLabel(day)}`}
                title={`${day}: ${countLabel(day)}`}
                aria-current={selectedDay === day ? "date" : undefined}
                tabIndex={
                  day === (days.includes(focusDay) ? focusDay : days.at(-1))
                    ? 0
                    : -1
                }
                onFocus={() => setSelectedDay(day)}
                onClick={() => onOpenDay(day)}
                onKeyDown={(event) => {
                  const delta = {
                    ArrowLeft: -7,
                    ArrowRight: 7,
                    ArrowUp: -1,
                    ArrowDown: 1,
                    Home: -index,
                    End: days.length - 1 - index,
                  }[event.key];
                  if (delta == null) return;
                  event.preventDefault();
                  const next = Math.max(
                    0,
                    Math.min(days.length - 1, index + delta),
                  );
                  event.currentTarget.parentElement
                    ?.querySelectorAll<HTMLButtonElement>("button")
                    [next]?.focus();
                }}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="calendar-controls">
        <label>
          Activity date{" "}
          <DatePicker
            label="Activity date"
            min={days[0]}
            max={days.at(-1)}
            value={focusDay}
            onChange={setSelectedDay}
          />
        </label>
        <button
          disabled={!days.includes(focusDay)}
          onClick={() => onOpenDay(focusDay)}
        >
          View day
        </button>
        <span>
          {days.includes(focusDay)
            ? `${focusDay}: ${countLabel(focusDay)}`
            : "Choose a date in this period."}
        </span>
        <span className="calendar-legend">
          Less{" "}
          {[0, 1, 2, 3, 4].map((level) => (
            <span
              key={level}
              className={`intensity-${level}`}
              aria-hidden="true"
            />
          ))}{" "}
          More
        </span>
      </div>
      {children}
      <details className="calendar-counts">
        <summary>Daily activity counts</summary>
        <label className="calendar-counts-filter">
          <input
            type="checkbox"
            checked={hideZeroDays}
            onChange={(event) => onHideZeroDays(event.target.checked)}
          />
          Hide days with no commits
        </label>
        {hideZeroDays && !complete && (
          <p className="muted">
            Unchecked days remain visible because their counts are unknown.
          </p>
        )}
        {listedDays.length === 0 && (
          <p role="status">No days with commits in this period.</p>
        )}
        <table>
          <caption>
            Daily commits · UTC{!complete && " · Partial history"}
          </caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Commits</th>
            </tr>
          </thead>
          <tbody>
            {listedDays.map((day) => (
              <tr key={day}>
                <th scope="row">
                  <button onClick={() => onOpenDay(day)}>{day}</button>
                </th>
                <td>{countLabel(day)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
