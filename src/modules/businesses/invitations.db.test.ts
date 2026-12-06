import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { activityLog, membershipLocations, memberships, users } from "@/db/schema";
import { forBusiness } from "@/db/scope";
import { isReservedName } from "@/lib/slug";
import { loadPublicBusinessPage } from "@/modules/public/pages";
import { createIndependentPractice, createSalon } from "./create";
import { createInvitation, listPendingInvitations, revokeInvitation, staffSeats } from "./invitations";
import { acceptInvitation, viewInvitation } from "./join";

function stamp() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function seedUser(label: string) {
  const [user] = await db
    .insert(users)
    .values({ displayName: label, email: `invite-${stamp()}@example.com` })
    .returning();
  return user!;
}

async function seedSalon() {
  const owner = await seedUser("Owner");
  const slug = `team-${stamp()}`;
  const salon = await createSalon(owner.id, { name: "Team Salon", slug, category: "hair" });
  if (!salon.ok) throw new Error(salon.error);
  return { owner, slug, salon, scope: (await forBusiness(salon.business.id, owner.id))! };
}

const profile = () => ({ displayName: "Hana", handle: `hana-${stamp()}` });
const now = new Date("2026-11-17T08:00:00Z");

describe("inviting a stylist (F29)", () => {
  it("makes a link that one person uses to join as a stylist", async () => {
    const { scope, salon, slug } = await seedSalon();
    const invite = await createInvitation(scope, now);
    if (!invite.ok) throw new Error(invite.error);
    expect(invite.token).toMatch(/^[0-9a-f]{64}$/);
    expect(invite.expiresAt.getTime() - now.getTime()).toBe(7 * 24 * 60 * 60_000);
    expect(await viewInvitation(invite.token, now)).toEqual({
      businessId: salon.business.id,
      businessName: "Team Salon",
      role: "stylist",
    });
    expect(await listPendingInvitations(scope, now)).toHaveLength(1);

    const hana = await seedUser("Hana Account");
    // A stylist serves customers, so she must choose her professional name first.
    expect(await acceptInvitation(hana.id, invite.token, undefined, now)).toEqual({
      ok: false,
      error: "needs_profile",
    });
    const hanaProfile = profile();
    expect(await acceptInvitation(hana.id, invite.token, hanaProfile, now)).toEqual({
      ok: true,
      businessId: salon.business.id,
    });

    const [membership] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.businessId, salon.business.id), eq(memberships.userId, hana.id)));
    expect(membership).toMatchObject({ role: "stylist", status: "active" });
    const covered = await db
      .select()
      .from(membershipLocations)
      .where(eq(membershipLocations.membershipId, membership!.id));
    expect(covered.map((row) => row.locationId)).toEqual([salon.location.id]);

    // She can act there now, and shows on the salon's public team.
    const hanaScope = await forBusiness(salon.business.id, hana.id);
    expect(hanaScope?.actor.role).toBe("stylist");
    const page = await loadPublicBusinessPage(slug);
    expect(page?.team.map((member) => member.handle)).toContain(hanaProfile.handle);

    // The link works once.
    expect(await listPendingInvitations(scope, now)).toEqual([]);
    const meron = await seedUser("Meron");
    expect(await acceptInvitation(meron.id, invite.token, profile(), now)).toEqual({ ok: false, error: "invalid" });

    const logged = await db
      .select()
      .from(activityLog)
      .where(and(eq(activityLog.businessId, salon.business.id), eq(activityLog.action, "membership.joined")));
    expect(logged).toHaveLength(1);
  });

  it("lets someone who already has a professional profile join with one tap", async () => {
    const { scope } = await seedSalon();
    const meron = await seedUser("Meron");
    const practice = await createIndependentPractice(meron.id, {
      handle: `meron-${stamp()}`,
      displayName: "Meron",
      category: "makeup",
    });
    if (!practice.ok) throw new Error(practice.error);
    const invite = await createInvitation(scope, now);
    if (!invite.ok) throw new Error(invite.error);
    expect((await acceptInvitation(meron.id, invite.token, undefined, now)).ok).toBe(true);
  });

  it("refuses run-out and stopped links, and made-up ones", async () => {
    const { scope } = await seedSalon();
    const hana = await seedUser("Hana");
    const old = await createInvitation(scope, now);
    const stopped = await createInvitation(scope, now);
    if (!old.ok || !stopped.ok) throw new Error("setup failed");

    const eightDaysLater = new Date(now.getTime() + 8 * 24 * 60 * 60_000);
    expect(await acceptInvitation(hana.id, old.token, profile(), eightDaysLater)).toEqual({ ok: false, error: "invalid" });

    const [row] = await listPendingInvitations(scope, now);
    expect(await revokeInvitation(scope, row!.id, now)).toEqual({ ok: true });
    expect(await viewInvitation(stopped.token, new Date(now.getTime() + 1000))).toBeNull();
    expect(await acceptInvitation(hana.id, "a".repeat(64), profile(), now)).toEqual({ ok: false, error: "invalid" });
    expect(await viewInvitation("not-a-token", now)).toBeNull();
  });

  it("keeps to the plan's staff places", async () => {
    const { scope } = await seedSalon();
    // The free business plan has 3 staff places.
    for (let index = 0; index < 3; index++) {
      const invite = await createInvitation(scope, now);
      if (!invite.ok) throw new Error(invite.error);
      const person = await seedUser(`Stylist ${index}`);
      expect((await acceptInvitation(person.id, invite.token, profile(), now)).ok).toBe(true);
    }
    expect(await staffSeats(scope)).toMatchObject({ used: 3, limit: 3, full: true });
    expect(await createInvitation(scope, now)).toEqual({ ok: false, error: "team_full" });
  });

  it("is the owner's to do, only for a salon, and only for her own business", async () => {
    const { scope, salon } = await seedSalon();
    const other = await seedSalon();
    const invite = await createInvitation(scope, now);
    if (!invite.ok) throw new Error(invite.error);
    const hana = await seedUser("Hana");
    await acceptInvitation(hana.id, invite.token, profile(), now);
    const hanaScope = (await forBusiness(salon.business.id, hana.id))!;
    expect(await createInvitation(hanaScope, now)).toEqual({ ok: false, error: "forbidden" });

    const meron = await seedUser("Meron");
    const practice = await createIndependentPractice(meron.id, {
      handle: `meron-${stamp()}`,
      displayName: "Meron",
      category: "makeup",
    });
    if (!practice.ok) throw new Error(practice.error);
    const soloScope = (await forBusiness(practice.business.id, meron.id))!;
    expect(await createInvitation(soloScope, now)).toEqual({ ok: false, error: "not_a_salon" });

    const pending = await createInvitation(scope, now);
    if (!pending.ok) throw new Error(pending.error);
    const [row] = await listPendingInvitations(scope, now);
    expect(await revokeInvitation(other.scope, row!.id, now)).toEqual({ ok: false, error: "not_found" });
    expect(await listPendingInvitations(other.scope, now)).toEqual([]);
  });

  it("reserves the join address", () => {
    expect(isReservedName("join")).toBe(true);
  });
});
