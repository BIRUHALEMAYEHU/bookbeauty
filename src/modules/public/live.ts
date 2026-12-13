import "server-only";
import { and, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db/client";
import { locationClosures } from "@/db/schema";
import { addDays, localDateOf, zonedTimeToUtc, type LocalDate } from "@/lib/time";
import { getOpenSlots, loadBookingContext } from "@/modules/booking/engine";
import type { PublicService } from "./pages";

/**
 * The parts of a public page that change by the minute: whether the place is
 * closed on a given day, and the next time a customer could book. These are
 * worked out on each visit, never cached.
 */

/** How far ahead the page looks for closures and free times. */
const LOOK_AHEAD_DAYS = 14;

/** Days (on the place's clock) that a closure covers from start to end, such as a holiday. */
export async function closedDays(businessId: string, timeZone: string, now = new Date()): Promise<Set<LocalDate>> {
  const today = localDateOf(now, timeZone);
  const until = zonedTimeToUtc(addDays(today, LOOK_AHEAD_DAYS + 1), 0, timeZone);
  const rows = await db
    .select({ startsAt: locationClosures.startsAt, endsAt: locationClosures.endsAt })
    .from(locationClosures)
    .where(
      and(
        eq(locationClosures.businessId, businessId),
        gt(locationClosures.endsAt, now),
        lt(locationClosures.startsAt, until),
      ),
    );

  const closed = new Set<LocalDate>();
  for (let offset = 0; offset <= LOOK_AHEAD_DAYS; offset++) {
    const date = addDays(today, offset);
    const start = zonedTimeToUtc(date, 0, timeZone);
    const end = zonedTimeToUtc(date, 1440, timeZone);
    if (rows.some((row) => row.startsAt <= start && row.endsAt >= end)) closed.add(date);
  }
  return closed;
}

/**
 * The earliest time anyone can be booked, for the shortest service (so it is
 * the soonest a customer could come in). Null when nothing is free in the
 * next two weeks.
 */
export async function nextFreeTime(
  businessId: string,
  services: PublicService[],
  now = new Date(),
): Promise<Date | null> {
  const shortest = [...services].sort((a, b) => a.durationMinutes - b.durationMinutes)[0];
  if (!shortest) return null;
  const context = await loadBookingContext(businessId, shortest.id);
  if (!context || context.providers.length === 0) return null;

  const timeZone = context.business.timeZone;
  const today = localDateOf(now, timeZone);
  const days = Math.min(LOOK_AHEAD_DAYS, context.business.maxAdvanceDays);
  for (let offset = 0; offset <= days; offset++) {
    const slots = await getOpenSlots(context, {
      date: addDays(today, offset),
      membershipId: null,
      atClientPlace: shortest.locationType === "client_place",
      now,
    });
    if (slots[0]) return slots[0].startsAt;
  }
  return null;
}
