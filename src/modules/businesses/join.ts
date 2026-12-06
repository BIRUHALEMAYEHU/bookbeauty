import "server-only";
import { and, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/db/client";
import {
  businesses,
  invitations,
  memberships,
  membershipLocations,
  professionalProfiles,
} from "@/db/schema";
import { hashToken } from "@/lib/tokens";
import { logActivity } from "@/modules/audit/log";
import { entitlement } from "@/modules/entitlements/resolve";
import { createProfessionalProfile } from "@/modules/identity/profiles";

/**
 * Accepting an invitation (F29). Platform code: the person joining is not a
 * member yet, so no business scope exists for her until this has run.
 */

export type InvitationView = {
  businessId: string;
  businessName: string;
  role: "owner" | "branch_manager" | "receptionist" | "stylist";
};

export type JoinError =
  | "invalid"
  | "team_full"
  | "needs_profile"
  | "invalid_input"
  | "handle_taken"
  | "handle_reserved";

const ACTING = ["active", "notice"] as const;

async function findOpen(token: string, now: Date) {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const [row] = await db
    .select({ invitation: invitations, businessName: businesses.name })
    .from(invitations)
    .innerJoin(businesses, eq(businesses.id, invitations.businessId))
    .where(
      and(
        eq(invitations.tokenHash, hashToken(token)),
        isNull(invitations.acceptedAt),
        gt(invitations.expiresAt, now),
        eq(businesses.status, "active"),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** What the invitation is for, if the link still works. */
export async function viewInvitation(token: string, now = new Date()): Promise<InvitationView | null> {
  const row = await findOpen(token, now);
  return row
    ? { businessId: row.invitation.businessId, businessName: row.businessName, role: row.invitation.role }
    : null;
}

/** Her membership there, if she already works there. */
export async function existingMembership(businessId: string, userId: string) {
  const [row] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.businessId, businessId),
        eq(memberships.userId, userId),
        inArray(memberships.status, ACTING),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function hasProfessionalProfile(userId: string) {
  const [row] = await db
    .select({ id: professionalProfiles.id })
    .from(professionalProfiles)
    .where(eq(professionalProfiles.userId, userId))
    .limit(1);
  return Boolean(row);
}

/**
 * Joins the team. A stylist serves customers, so she needs a professional
 * profile; if she has none, `profile` gives its name and handle.
 */
export async function acceptInvitation(
  userId: string,
  token: string,
  profile?: { displayName: string; handle: string },
  now = new Date(),
): Promise<{ ok: true; businessId: string } | { ok: false; error: JoinError }> {
  const found = await findOpen(token, now);
  if (!found) return { ok: false, error: "invalid" };
  const { invitation } = found;

  // Opening the link again after joining just takes her in.
  if (await existingMembership(invitation.businessId, userId)) {
    return { ok: true, businessId: invitation.businessId };
  }

  if (!(await hasProfessionalProfile(userId))) {
    if (!profile) return { ok: false, error: "needs_profile" };
    const created = await createProfessionalProfile(userId, profile);
    if (!created.ok) {
      const error = created.error;
      return {
        ok: false,
        error: error === "handle_taken" || error === "handle_reserved" ? error : "invalid_input",
      };
    }
  }

  const seats = await entitlement(invitation.businessId, "staff_seats");
  const staff = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.businessId, invitation.businessId),
        inArray(memberships.status, ACTING),
        ne(memberships.role, "owner"),
      ),
    );
  const limit = seats.enabled ? seats.limit : 0;
  if (limit !== null && staff.length >= limit) return { ok: false, error: "team_full" };

  const joined = await db.transaction(async (tx) => {
    // Only one person can use a link: the first to get here.
    const [used] = await tx
      .update(invitations)
      .set({ acceptedAt: now, acceptedByUserId: userId })
      .where(and(eq(invitations.id, invitation.id), isNull(invitations.acceptedAt)))
      .returning({ id: invitations.id });
    if (!used) return false;

    const [membership] = await tx
      .insert(memberships)
      .values({
        businessId: invitation.businessId,
        userId,
        role: invitation.role,
        status: "active",
        startedAt: now,
      })
      .returning();
    if (invitation.locationIds.length > 0) {
      await tx
        .insert(membershipLocations)
        .values(invitation.locationIds.map((locationId) => ({ membershipId: membership!.id, locationId })));
    }
    await logActivity(
      {
        businessId: invitation.businessId,
        actorUserId: userId,
        action: "membership.joined",
        entityType: "membership",
        entityId: membership!.id,
        after: { role: invitation.role, invitationId: invitation.id },
      },
      tx,
    );
    return true;
  });
  return joined ? { ok: true, businessId: invitation.businessId } : { ok: false, error: "invalid" };
}
