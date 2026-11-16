import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === value
    ? new Date(time)
    : null;
}
const iso = (date: Date) => date.toISOString().slice(0, 10);
const describe = (value: string) =>
  parseDate(value)?.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }) ?? "No date selected";

/** Date-only values stay in UTC throughout display, navigation and selection. */
export function DatePicker({
  label,
  value,
  onChange,
  min = "1970-01-01",
  max = "9999-12-31",
  invalid = false,
  describedBy,
}: {
  label: string;
  value: string;
  onChange: (date: string) => void;
  min?: string;
  max?: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const titleId = useId();
  const hintId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusRequested = useRef(false);
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState(() => iso(new Date()));
  const [focusDay, setFocusDay] = useState(value || today);
  const [month, setMonth] = useState(() =>
    (parseDate(value) ? value : today).slice(0, 7),
  );
  const [position, setPosition] = useState<CSSProperties>({
    top: 12,
    left: 12,
  });
  const within = (day: string) => day >= min && day <= max;
  const clamp = (day: string) => (day < min ? min : day > max ? max : day);
  const close = () => {
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus();
  };
  const choose = (day: string) => {
    onChange(day);
    close();
  };
  const reposition = () => {
    const rect = trigger.current?.parentElement?.getBoundingClientRect();
    const popup = dialog.current?.getBoundingClientRect();
    if (!rect || !popup) return;
    setPosition({
      left: Math.max(
        12,
        Math.min(rect.left, window.innerWidth - popup.width - 12),
      ),
      top: Math.max(
        12,
        Math.min(rect.bottom + 6, window.innerHeight - popup.height - 12),
      ),
    });
  };
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", reposition);
    return () => window.removeEventListener("resize", reposition);
  }, [open]);
  useEffect(() => {
    if (open && focusRequested.current) {
      dialog.current
        ?.querySelector<HTMLButtonElement>(`[data-date="${focusDay}"]`)
        ?.focus();
      focusRequested.current = false;
    }
  }, [open, focusDay, month]);
  const first = parseDate(`${month}-01`)!;
  const year = first.getUTCFullYear();
  const monthIndex = first.getUTCMonth();
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const previous = new Date(Date.UTC(year, monthIndex - 1, 1));
  const next = new Date(Date.UTC(year, monthIndex + 1, 1));
  const changeMonth = (date: Date) => {
    focusRequested.current = false;
    setMonth(iso(date).slice(0, 7));
    setFocusDay(clamp(iso(date)));
  };
  const move = (key: string) => {
    const date = parseDate(focusDay)!;
    const weekday = date.getUTCDay();
    let target: Date;
    if (key === "PageUp" || key === "PageDown") {
      const offset = key === "PageUp" ? -1 : 1;
      const last = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset + 1, 0),
      ).getUTCDate();
      target = new Date(
        Date.UTC(
          date.getUTCFullYear(),
          date.getUTCMonth() + offset,
          Math.min(date.getUTCDate(), last),
        ),
      );
    } else {
      const delta =
        {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowUp: -7,
          ArrowDown: 7,
          Home: -weekday,
          End: 6 - weekday,
        }[key] ?? 0;
      target = new Date(date.getTime() + delta * 86400000);
    }
    const day = iso(
      new Date(
        Math.max(
          parseDate(min)!.getTime(),
          Math.min(parseDate(max)!.getTime(), target.getTime()),
        ),
      ),
    );
    focusRequested.current = true;
    setFocusDay(day);
    setMonth(day.slice(0, 7));
  };
  return (
    <span className="date-picker-field">
      <input
        aria-label={label}
        type="text"
        inputMode="numeric"
        placeholder="YYYY-MM-DD"
        value={value}
        maxLength={10}
        aria-invalid={invalid}
        aria-describedby={[describedBy, hintId].filter(Boolean).join(" ")}
        onChange={(event) => onChange(event.target.value)}
      />
      <span id={hintId} className="sr-only">
        Enter a calendar date as year, month, day: YYYY-MM-DD. Dates use UTC.
      </span>
      <button
        ref={trigger}
        type="button"
        className="date-picker-trigger"
        aria-label={`Choose ${label.toLowerCase()}`}
        title="Choose a date"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          const currentToday = iso(new Date());
          setToday(currentToday);
          const selected = clamp(parseDate(value) ? value : currentToday);
          setFocusDay(selected);
          setMonth(selected.slice(0, 7));
          focusRequested.current = true;
          dialog.current?.showModal();
          setOpen(true);
          reposition();
        }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v5M16 3v5M7 14h3M14 14h3M7 18h3" />
        </svg>
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="date-picker-popup"
          aria-labelledby={titleId}
          style={position}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < rect.left ||
              event.clientX > rect.right ||
              event.clientY < rect.top ||
              event.clientY > rect.bottom
            )
              close();
          }}
        >
          <div className="date-picker-title">
            <h2 id={titleId}>{label} · UTC</h2>
            <button
              type="button"
              aria-label="Close date picker"
              onClick={close}
            >
              ✕
            </button>
          </div>
          <p className="date-picker-selection">
            Selected:{" "}
            <strong>
              {parseDate(value) ? describe(value) : "No valid date selected"}
            </strong>
          </p>
          <div className="date-picker-month">
            <button
              type="button"
              aria-label="Previous month"
              disabled={month <= min.slice(0, 7)}
              onClick={() => changeMonth(previous)}
            >
              ‹
            </button>
            <h3 aria-live="polite">
              {first.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })}
            </h3>
            <button
              type="button"
              aria-label="Next month"
              disabled={month >= max.slice(0, 7)}
              onClick={() => changeMonth(next)}
            >
              ›
            </button>
          </div>
          <p className="sr-only">
            Use arrow keys for days, Page Up or Page Down for months, Enter to
            choose, and Escape to close.
          </p>
          <div className="date-picker-weekdays" aria-hidden="true">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div
            className="date-picker-days"
            role="group"
            aria-label="Choose a calendar day"
            onKeyDown={(event) => {
              if (
                ![
                  "ArrowLeft",
                  "ArrowRight",
                  "ArrowUp",
                  "ArrowDown",
                  "Home",
                  "End",
                  "PageUp",
                  "PageDown",
                ].includes(event.key)
              )
                return;
              event.preventDefault();
              move(event.key);
            }}
          >
            {Array.from({ length: 42 }, (_, index) => {
              const dayNumber = index - first.getUTCDay() + 1;
              if (dayNumber < 1 || dayNumber > count)
                return <span key={index} />;
              const day = `${month}-${String(dayNumber).padStart(2, "0")}`;
              return (
                <button
                  type="button"
                  key={index}
                  data-date={day}
                  aria-label={describe(day)}
                  aria-pressed={day === value}
                  aria-current={day === today ? "date" : undefined}
                  className={`${day === value ? "selected" : ""} ${day === today ? "today" : ""}`}
                  disabled={!within(day)}
                  tabIndex={day === focusDay ? 0 : -1}
                  onFocus={() => setFocusDay(day)}
                  onClick={() => choose(day)}
                >
                  {dayNumber}
                  {day === value && (
                    <span aria-hidden="true" className="date-picker-check">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <footer>
            <span>Today (UTC): {today}</span>
            <button
              type="button"
              disabled={!within(today)}
              onClick={() => choose(today)}
            >
              Choose today
            </button>
          </footer>
        </dialog>,
        document.body,
      )}
    </span>
  );
}
