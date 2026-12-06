import "server-only";
import { and, asc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/db/client";
import {
  appointments,
  bookings,
  businesses,
  calendarFeeds,
  locations,
  professionalProfiles,
  services,
} from "@/db/schema";
import { buildCalendar, type IcsEvent } from "@/lib/ics";
import { generateToken, hashToken } from "@/lib/tokens";

/**
 * The calendar feed link (F22, D33). Platform code: the feed belongs to the
 * person and shows her appointments at every business she works at, read by
 * a calendar app that has no login. It shows only what she needs at work:
 * the service, the customer's name and the place. Phone numbers and notes
 * stay in the dashboard, because the feed is copied into Google or Apple.
 */

/** Window of appointments in the feed. */
const PAST_DAYS = 60;
const FUTURE_DAYS = 366;
const SHOWN = ["pending_approval", "confirmed", "arrived", "completed"] as const;

/** Whether she has a working feed link (its address cannot be shown again). */
export async function hasCalendarFeed(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: calendarFeeds.id })
    .from(calendarFeeds)
    .where(and(eq(calendarFeeds.userId, userId), isNull(calendarFeeds.revokedAt)))
    .limit(1);
  return Boolean(row);
}

/** Switches off her feed link; calendars subscribed to it stop updating. */
export async function revokeCalendarFeed(userId: string, now = new Date()) {
  await db
    .update(calendarFeeds)
    .set({ revokedAt: now })
    .where(and(eq(calendarFeeds.userId, userId), isNull(calendarFeeds.revokedAt)));
}

/** A new feed link. Any older link stops working, so a lost or shared link can be replaced. */
export async function createCalendarFeed(userId: string, now = new Date()): Promise<string> {
  const token = generateToken();
  await db.transaction(async (tx) => {
    await tx
      .update(calendarFeeds)
      .set({ revokedAt: now })
      .where(and(eq(calendarFeeds.userId, userId), isNull(calendarFeeds.revokedAt)));
    await tx.insert(calendarFeeds).values({ userId, tokenHash: hashToken(token), createdAt: now });
  });
  return token;
}

/** The calendar for a feed link, or null when the link does not work. */
export async function calendarForFeed(token: string, now = new Date()): Promise<string | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const [feed] = await db
    .select({ userId: calendarFeeds.userId })
    .from(calendarFeeds)
    .where(and(eq(calendarFeeds.tokenHash, hashToken(token)), isNull(calendarFeeds.revokedAt)))
    .limit(1);
  if (!feed) return null;

  const [profile] = await db
    .select({ name: professionalProfiles.displayName })
    .from(professionalProfiles)
    .where(eq(professionalProfiles.userId, feed.userId))
    .limit(1);

  const rows = await db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: bookings.status,
      customerName: bookings.customerName,
      atClientPlace: bookings.atClientPlace,
      clientAddressText: bookings.clientAddressText,
      serviceName: services.name,
      businessName: businesses.name,
      locationName: locations.name,
      locationAddress: locations.addressText,
    })
    .from(appointments)
    .innerJoin(bookings, eq(bookings.id, appointments.bookingId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(businesses, eq(businesses.id, appointments.businessId))
    .innerJoin(locations, eq(locations.id, bookings.locationId))
    .where(
      and(
        eq(appointments.professionalUserId, feed.userId),
        eq(appointments.status, "active"),
        inArray(bookings.status, SHOWN),
        gte(appointments.startsAt, new Date(now.getTime() - PAST_DAYS * 86_400_000)),
        lte(appointments.startsAt, new Date(now.getTime() + FUTURE_DAYS * 86_400_000)),
      ),
    )
    .orderBy(asc(appointments.startsAt));

  const events: IcsEvent[] = rows.map((row) => ({
    uid: `${row.id}@book`,
    start: row.startsAt,
    end: row.endsAt,
    summary: row.customerName ? `${row.serviceName}: ${row.customerName}` : row.serviceName,
    description: row.businessName,
    location: row.atClientPlace
      ? (row.clientAddressText ?? undefined)
      : [row.businessName, row.locationAddress].filter(Boolean).join(", "),
    status: row.status === "pending_approval" ? "TENTATIVE" : "CONFIRMED",
  }));

  return buildCalendar({ name: profile ? `${profile.name}: Book` : "Book", events, now });
}
