import { describe, expect, it } from "vitest";
import { zonedTimeToUtc } from "@/lib/time";
import { mergeWeek, openState } from "./opening";

const TZ = "Africa/Addis_Ababa";
// 2026-12-14 is a Monday.
const at = (date: string, hour: number, minute = 0) => zonedTimeToUtc(date, hour * 60 + minute, TZ);

describe("mergeWeek", () => {
  it("joins overlapping and touching shifts from several people", () => {
    const week = mergeWeek([
      { weekday: 1, startMinute: 540, endMinute: 720 },
      { weekday: 1, startMinute: 600, endMinute: 780 },
      { weekday: 1, startMinute: 780, endMinute: 900 },
      { weekday: 1, startMinute: 960, endMinute: 1140 },
    ]);
    expect(week[1]).toEqual([
      { start: 540, end: 900 },
      { start: 960, end: 1140 },
    ]);
    expect(week[0]).toEqual([]);
  });
});

describe("openState", () => {
  const week = mergeWeek([
    { weekday: 1, startMinute: 540, endMinute: 720 },
    { weekday: 1, startMinute: 780, endMinute: 1140 },
    { weekday: 3, startMinute: 600, endMinute: 1080 },
  ]);

  it("is open inside a shift, until its end", () => {
    expect(openState(week, at("2026-12-14", 10), TZ)).toEqual({ state: "open", until: 720 });
  });

  it("opens again after a lunch break the same day", () => {
    expect(openState(week, at("2026-12-14", 12, 30), TZ)).toEqual({ state: "closed", inDays: 0, at: 780, weekday: 1 });
  });

  it("points to the next working day after closing", () => {
    expect(openState(week, at("2026-12-14", 20), TZ)).toEqual({ state: "closed", inDays: 2, at: 600, weekday: 3 });
  });

  it("skips days the whole place is closed", () => {
    expect(openState(week, at("2026-12-14", 20), TZ, new Set(["2026-12-16"]))).toEqual({
      state: "closed",
      inDays: 7,
      at: 540,
      weekday: 1,
    });
  });

  it("says nothing when no hours are set", () => {
    expect(openState(mergeWeek([]), at("2026-12-14", 10), TZ)).toEqual({ state: "unknown" });
  });
});
