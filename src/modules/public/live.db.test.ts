import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { memberships, users } from "@/db/schema";
import { forBusiness } from "@/db/scope";
import { zonedTimeToUtc } from "@/lib/time";
import { addClosure, setWeeklyHours } from "@/modules/availability/hours";
import { createSalon } from "@/modules/businesses/create";
import { createService } from "@/modules/catalog/services";
import { createProfessionalProfile } from "@/modules/identity/profiles";
import { closedDays, nextFreeTime } from "./live";
import { loadPublicBusinessPage } from "./pages";

const TZ = "Africa/Addis_Ababa";
// Monday 16 November 2026, 9:00 AM in Addis. Hana works Tuesdays and Thursdays, 9:00 AM to 12:00 PM.
const now = zonedTimeToUtc("2026-11-16", 540, TZ);

function stamp() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function seedUser(label: string) {
  const [user] = await db
    .insert(users)
    .values({ displayName: label, email: `live-${stamp()}@example.com` })
    .returning();
  return user!;
}

async function seed() {
  const owner = await seedUser("Live Owner");
  const slug = `live-${stamp()}`;
  const salon = await createSalon(owner.id, { name: "Live Salon", slug, category: "hair" });
  if (!salon.ok) throw new Error(salon.error);
  const hana = await seedUser("Live Hana");
  await createProfessionalProfile(hana.id, { handle: `live-hana-${stamp()}`, displayName: "Hana" });
  const [membership] = await db
    .insert(memberships)
    .values({ businessId: salon.business.id, userId: hana.id, role: "stylist" })
    .returning();
  const scope = (await forBusiness(salon.business.id, owner.id))!;
  await setWeeklyHours(scope, membership!.id, [
    { weekday: 2, startMinute: 540, endMinute: 720 },
    { weekday: 4, startMinute: 540, endMinute: 720 },
  ]);
  for (const [name, durationMinutes] of [
    ["Long", 120],
    ["Short", 30],
  ] as const) {
    const made = await createService(scope, {
      name,
      durationMinutes,
      bufferMinutes: 0,
      locationType: "studio",
      priceStudio: 10_000,
      priceClientPlace: null,
      providerMembershipIds: [membership!.id],
    });
    if (!made.ok) throw new Error(made.error);
  }
  return { scope, businessId: salon.business.id, slug };
}

describe("live parts of the public page", () => {
  it("finds the first free time for the shortest service", async () => {
    const { businessId, slug } = await seed();
    const page = await loadPublicBusinessPage(slug);
    // Minimum notice is two hours, so Tuesday 9:00 AM is the first time.
    expect(await nextFreeTime(businessId, page!.services, now)).toEqual(zonedTimeToUtc("2026-11-17", 540, TZ));
  });

  it("skips closed days, and lists them", async () => {
    const { scope, businessId, slug } = await seed();
    expect((await addClosure(scope, { startDate: "2026-11-17", endDate: "2026-11-17", reason: "Holiday" })).ok).toBe(
      true,
    );
    expect([...(await closedDays(businessId, TZ, now))]).toEqual(["2026-11-17"]);
    const page = await loadPublicBusinessPage(slug);
    expect(await nextFreeTime(businessId, page!.services, now)).toEqual(zonedTimeToUtc("2026-11-19", 540, TZ));
  });

  it("has no free time without services", async () => {
    const { businessId } = await seed();
    expect(await nextFreeTime(businessId, [], now)).toBeNull();
  });
});
