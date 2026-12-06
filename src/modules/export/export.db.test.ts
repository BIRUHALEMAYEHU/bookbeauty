import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { activityLog, memberships, users } from "@/db/schema";
import { forBusiness, type BusinessScope } from "@/db/scope";
import { zonedTimeToUtc } from "@/lib/time";
import { setWeeklyHours } from "@/modules/availability/hours";
import { holdSlot, loadBookingContext, submitBooking } from "@/modules/booking/engine";
import { completeBooking } from "@/modules/booking/manage";
import { createSalon } from "@/modules/businesses/create";
import { createService } from "@/modules/catalog/services";
import { createProfessionalProfile } from "@/modules/identity/profiles";
import { exportData } from "./export";

const TZ = "Africa/Addis_Ababa";

function stamp() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function seedUser(label: string) {
  const [user] = await db
    .insert(users)
    .values({ displayName: label, email: `export-${stamp()}@example.com` })
    .returning();
  return user!;
}

/** A salon with Hana, one service, and one completed visit by a customer with a tricky name. */
async function seed() {
  const owner = await seedUser("Owner");
  const salon = await createSalon(owner.id, { name: "Export Salon", slug: `exp-${stamp()}`, category: "hair" });
  if (!salon.ok) throw new Error(salon.error);
  const scope = (await forBusiness(salon.business.id, owner.id))!;
  const hana = await seedUser("Hana Account");
  await createProfessionalProfile(hana.id, { handle: `hana-${stamp()}`, displayName: "Hana" });
  const [membership] = await db
    .insert(memberships)
    .values({ businessId: salon.business.id, userId: hana.id, role: "stylist" })
    .returning();
  await setWeeklyHours(scope, membership!.id, [{ weekday: 2, startMinute: 540, endMinute: 1080 }]);
  const service = await createService(scope, {
    name: "Braids, long",
    description: "Hair not included.",
    durationMinutes: 60,
    bufferMinutes: 15,
    locationType: "studio",
    priceStudio: 80_000,
    priceClientPlace: null,
    providerMembershipIds: [membership!.id],
  });
  if (!service.ok) throw new Error(service.error);
  const context = (await loadBookingContext(salon.business.id, service.service.id))!;
  const startsAt = zonedTimeToUtc("2026-12-08", 540, TZ);
  const before = zonedTimeToUtc("2026-12-07", 540, TZ);
  const held = await holdSlot(context, { startsAt, membershipId: null, atClientPlace: false, source: "business_page", now: before });
  if (!held.ok) throw new Error(held.error);
  await submitBooking(
    held.token,
    { name: "=Tigist \"T\" Alemu", phone: "0911 22 33 44", allergies: "Latex", notes: "First visit, please be gentle" },
    before,
  );
  await completeBooking(scope, held.bookingId, { amountPaid: 85_050, method: "telebirr" }, zonedTimeToUtc("2026-12-08", 600, TZ));
  return { scope, hanaScope: (await forBusiness(salon.business.id, hana.id))! };
}

const lines = (csv: string) => csv.replace(/^﻿/, "").trimEnd().split("\r\n");

async function exported(scope: BusinessScope, kind: "customers" | "bookings" | "services") {
  const result = await exportData(scope, kind, zonedTimeToUtc("2026-12-09", 540, TZ));
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe("data export (F28)", () => {
  it("gives the owner her customers, bookings and services as spreadsheets", async () => {
    const { scope } = await seed();

    const customers = await exported(scope, "customers");
    expect(customers.filename).toMatch(/^exp-[a-z0-9]+-customers-2026-12-09\.csv$/);
    const [header, row] = lines(customers.csv);
    expect(header).toBe(
      "Name,Phone,Email,Date of birth,Allergies,Visits,Total spent (ETB),Last visit,No-shows,Cancellations,First booked",
    );
    // A name that looks like a formula is kept as text; quotes are doubled.
    // The last column is the day the record was made: today, by the real clock.
    expect(row).toMatch(/^"'=Tigist ""T"" Alemu",0911 22 33 44,,,Latex,1,850\.50,2026-12-08,0,0,\d{4}-\d{2}-\d{2}$/);

    const [, booking] = lines((await exported(scope, "bookings")).csv);
    // Ends with the day it was booked: today, by the real clock.
    expect(booking).toMatch(
      /^2026-12-08,9:00 AM,"Braids, long",Hana,"'=Tigist ""T"" Alemu",0911 22 33 44,Completed,,Our place,,800\.00,850\.50,Telebirr,"First visit, please be gentle",\d{4}-\d{2}-\d{2}$/,
    );

    const [, service] = lines((await exported(scope, "services")).csv);
    expect(service).toBe(`"Braids, long",Hair not included.,60,15,Our place,800.00,,Hana,Active`);

    const logged = await db
      .select()
      .from(activityLog)
      .where(and(eq(activityLog.businessId, scope.businessId), eq(activityLog.action, "data.exported")));
    expect(logged.map((entry) => entry.after?.kind).sort()).toEqual(["bookings", "customers", "services"]);
  });

  it("is only for the owner", async () => {
    const { hanaScope } = await seed();
    expect(await exportData(hanaScope, "customers")).toEqual({ ok: false, error: "forbidden" });
  });

});
