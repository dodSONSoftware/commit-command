export function utcCalendar(now: Date): string[] {
  const end = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const year = now.getUTCFullYear() - 1;
  const lastDay = new Date(
    Date.UTC(year, now.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const start = Date.UTC(
    year,
    now.getUTCMonth(),
    Math.min(now.getUTCDate(), lastDay),
  );
  const days: string[] = [];
  for (let t = start; t <= end; t += 86400000)
    days.push(new Date(t).toISOString().slice(0, 10));
  return days;
}
export function activityDateRange(start: string, end: string) {
  const parse = (date: string) => {
    const time = Date.parse(`${date}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(time) ||
      time < 0 ||
      new Date(time).toISOString().slice(0, 10) !== date
    )
      throw new Error("Choose valid UTC dates on or after 1970-01-01.");
    return time;
  };
  const first = parse(start);
  const last = parse(end);
  if (first > last)
    throw new Error("The start date must precede the end date.");
  const length = (last - first) / 86400000 + 1;
  if (length > 400) throw new Error("Choose at most 400 calendar days.");
  return {
    since: first / 1000,
    until: last / 1000 + 86399,
    days: Array.from({ length }, (_, i) =>
      new Date(first + i * 86400000).toISOString().slice(0, 10),
    ),
  };
}
