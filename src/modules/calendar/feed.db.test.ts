import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/calendar/[token]/route";
import { db } from "@/db/client";
import { memberships, users } from "@/db/schema";
import { forBusiness } from "@/db/scope";
import { zonedTimeToUtc } from "@/lib/time";
import { setWeeklyHours } from "@/modules/availability/hours";
import { cancelByGuest, holdSlot, loadBookingContext, submitBooking } from "@/modules/booking/engine";
import { createIndependentPractice, createSalon } from "@/modules/businesses/create";
import { createService } from "@/modules/catalog/services";
import { createProfessionalProfile } from "@/modules/identity/profiles";
import { calendarForFeed, createCalendarFeed, hasCalendarFeed, revokeCalendarFeed } from "./feed";

const TZ = "Africa/Addis_Ababa";
const now = zonedTimeToUtc("2026-12-06", 540, TZ);
const week = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 540, endMinute: 1080 }));

function stamp() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
const uniquePhone = () => `09${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;

async function seedUser(label: string) {
  const [user] = await db
    .insert(users)
    .values({ displayName: label, email: `feed-${stamp()}@example.com` })
    .returning();
  return user!;
}

/** Hana works at a salon and has her own practice; each has a one-hour service. */
async function seed() {
  const owner = await seedUser("Owner");
  const salon = await createSalon(owner.id, {
    name: "Selam Hair",
    slug: `feed-${stamp()}`,
    category: "hair",
    addressText: "Bole, near Edna Mall",
  });
  if (!salon.ok) throw new Error(salon.error);
  const hana = await seedUser("Hana Account");
  await createProfessionalProfile(hana.id, { handle: `hana-${stamp()}`, displayName: "Hana" });
  const [membership] = await db
    .insert(memberships)
    .values({ businessId: salon.business.id, userId: hana.id, role: "stylist" })
    .returning();
  const salonScope = (await forBusiness(salon.business.id, owner.id))!;
  await setWeeklyHours(salonScope, membership!.id, week);
  const braids = await createService(salonScope, {
    name: "Braids",
    durationMinutes: 60,
    bufferMinutes: 0,
    locationType: "studio",
    priceStudio: 80_000,
    priceClientPlace: null,
    providerMembershipIds: [membership!.id],
  });
  const practice = await createIndependentPractice(hana.id, {
    handle: `ignored-${stamp()}`,
    displayName: "Hana",
    category: "makeup",
  });
  if (!braids.ok || !practice.ok) throw new Error("setup failed");
  const ownScope = (await forBusiness(practice.business.id, hana.id))!;
  await setWeeklyHours(ownScope, practice.membership.id, week);
  const makeup = await createService(ownScope, {
    name: "Bridal makeup",
    durationMinutes: 60,
    bufferMinutes: 0,
    locationType: "client_place",
    priceStudio: null,
    priceClientPlace: 350_000,
    providerMembershipIds: [],
  });
  if (!makeup.ok) throw new Error(makeup.error);
  return {
    hana,
    membershipId: membership!.id,
    salonContext: (await loadBookingContext(salon.business.id, braids.service.id))!,
    ownContext: (await loadBookingContext(practice.business.id, makeup.service.id))!,
  };
}

async function book(
  context: NonNullable<Awaited<ReturnType<typeof loadBookingContext>>>,
  date: string,
  minute: number,
  guest: { name: string; addressText?: string },
  atClientPlace = false,
) {
  const held = await holdSlot(context, {
    startsAt: zonedTimeToUtc(date, minute, TZ),
    membershipId: null,
    atClientPlace,
    source: "business_page",
    now,
  });
  if (!held.ok) throw new Error(held.error);
  const done = await submitBooking(held.token, { ...guest, phone: uniquePhone() }, now);
  if (!done.ok) throw new Error(done.error);
  return held.token;
}

describe("the calendar feed (F22)", () => {
  it("shows her appointments from every place she works, and nothing private", async () => {
    const { hana, salonContext, ownContext } = await seed();
    await book(salonContext, "2026-12-08", 540, { name: "Tigist" });
    await book(ownContext, "2026-12-09", 600, { name: "Sara", addressText: "CMC, behind St. Michael" }, true);
    const cancelled = await book(salonContext, "2026-12-10", 540, { name: "Liya" });
    await cancelByGuest(cancelled, now);

    const token = await createCalendarFeed(hana.id, now);
    expect(await hasCalendarFeed(hana.id)).toBe(true);
    const ics = (await calendarForFeed(token, now))!;
    const unfolded = ics.replace(/\r\n /g, "");

    expect(unfolded).toContain("X-WR-CALNAME:Hana: Book");
    expect(unfolded).toContain("SUMMARY:Braids: Tigist");
    expect(unfolded).toContain("DTSTART:20261208T060000Z");
    expect(unfolded).toContain("LOCATION:Selam Hair\\, Bole\\, near Edna Mall");
    expect(unfolded).toContain("SUMMARY:Bridal makeup: Sara");
    expect(unfolded).toContain("LOCATION:CMC\\, behind St. Michael");
    // Cancelled visits drop out; phone numbers are never included.
    expect(unfolded).not.toContain("Liya");
    expect(unfolded).not.toMatch(/\+2519\d{8}/);
    expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it("replaces the link on request, so an old or shared one stops working", async () => {
    const { hana } = await seed();
    const first = await createCalendarFeed(hana.id, now);
    const second = await createCalendarFeed(hana.id, now);
    expect(await calendarForFeed(first, now)).toBeNull();
    expect(await calendarForFeed(second, now)).toContain("BEGIN:VCALENDAR");

    await revokeCalendarFeed(hana.id, now);
    expect(await hasCalendarFeed(hana.id)).toBe(false);
    expect(await calendarForFeed(second, now)).toBeNull();
    expect(await calendarForFeed("not-a-token", now)).toBeNull();
  });

  it("is served as a calendar file, with or without .ics on the end", async () => {
    const { hana } = await seed();
    const token = await createCalendarFeed(hana.id);
    const call = (value: string) =>
      GET(new Request(`http://localhost/api/calendar/${value}`), { params: Promise.resolve({ token: value }) });

    const response = await call(`${token}.ics`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await call(token)).status).toBe(200);
    expect((await call("f".repeat(64))).status).toBe(404);
  });
});
