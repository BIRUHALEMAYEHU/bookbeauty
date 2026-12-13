import { addDays, localDateOf, minuteOfDay, weekdayOf } from "@/lib/time";

/**
 * Opening hours as guests see them (playbook 7.2: "location, hours"). A place
 * is open when anyone who works there is working, so the hours are the union
 * of everyone's weekly shifts. Pure functions, so they are easy to test.
 */

/** Minutes after midnight on the place's own clock. */
export type Interval = { start: number; end: number };

/** Seven lists, Sunday first; an empty list is a closed day. */
export type Week = Interval[][];

/** Joins every shift into one sorted list per weekday, merging overlaps and touching shifts. */
export function mergeWeek(shifts: { weekday: number; startMinute: number; endMinute: number }[]): Week {
  const week: Week = Array.from({ length: 7 }, () => []);
  for (let weekday = 0; weekday < 7; weekday++) {
    const sorted = shifts
      .filter((shift) => shift.weekday === weekday)
      .map((shift) => ({ start: shift.startMinute, end: shift.endMinute }))
      .sort((a, b) => a.start - b.start);
    for (const interval of sorted) {
      const last = week[weekday]!.at(-1);
      if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end);
      else week[weekday]!.push({ ...interval });
    }
  }
  return week;
}

export type OpenState =
  /** Open now, until `until` today. */
  | { state: "open"; until: number }
  /** Opens again in `inDays` days (0 is later today) at `at`, on `weekday`. */
  | { state: "closed"; inDays: number; at: number; weekday: number }
  /** No hours set on any day. */
  | { state: "unknown" };

/**
 * Whether the place is open at `now`. `closedDays` are days (on the place's
 * clock) the whole place is shut, such as holidays.
 */
export function openState(week: Week, now: Date, timeZone: string, closedDays: Set<string> = new Set()): OpenState {
  if (week.every((day) => day.length === 0)) return { state: "unknown" };
  const today = localDateOf(now, timeZone);
  const minute = minuteOfDay(now, timeZone);

  for (let inDays = 0; inDays <= 14; inDays++) {
    const date = addDays(today, inDays);
    if (closedDays.has(date)) continue;
    const weekday = weekdayOf(date);
    for (const interval of week[weekday]!) {
      if (inDays === 0 && interval.end <= minute) continue;
      if (inDays === 0 && interval.start <= minute) return { state: "open", until: interval.end };
      return { state: "closed", inDays, at: interval.start, weekday };
    }
  }
  return { state: "unknown" };
}
