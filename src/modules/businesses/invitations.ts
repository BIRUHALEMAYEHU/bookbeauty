import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { invitations, locations, type Business } from "@/db/schema";
import type { BusinessScope, ScopedMember } from "@/db/scope";
import { generateToken, hashToken } from "@/lib/tokens";
import { entitlement } from "@/modules/entitlements/resolve";

/**
 * Simple salon invitations (F29): the owner makes a link, and whoever opens
 * it joins as a stylist. Layer 1 has owner and staff roles only; join
 * requests, the other roles and leaving come with F30.
 */

/** How long an invitation link works. */
export const INVITATION_DAYS = 7;

export type InvitationError = "forbidden" | "team_full" | "not_a_salon" | "not_found";

export type PendingInvitation = { id: string; createdAt: Date; expiresAt: Date };

/** How many staff (everyone but the owner) the plan allows, and how many there are. */
export async function staffSeats(scope: BusinessScope, members?: ScopedMember[]) {
  const [switchState, team] = await Promise.all([
    entitlement(scope.businessId, "staff_seats"),
    members ? Promise.resolve(members) : scope.members(),
  ]);
  const used = team.filter((member) => member.role !== "owner").length;
  const limit = switchState.enabled ? switchState.limit : 0;
  return { used, limit, full: limit !== null && used >= limit };
}

function canInvite(scope: BusinessScope, business: Business): InvitationError | null {
  if (!scope.can("staff.manage")) return "forbidden";
  // A solo practice has one professional by definition (D96).
  if (business.kind !== "salon") return "not_a_salon";
  return null;
}

/**
 * Makes a new invitation link. The link holds the only copy of the secret;
 * the database keeps its hash, so the link can be shown once.
 */
export async function createInvitation(
  scope: BusinessScope,
  now = new Date(),
): Promise<{ ok: true; token: string; expiresAt: Date } | { ok: false; error: InvitationError }> {
  const business = await scope.business();
  const refused = canInvite(scope, business);
  if (refused) return { ok: false, error: refused };
  if ((await staffSeats(scope)).full) return { ok: false, error: "team_full" };

  const [location] = await scope.select(locations, eq(locations.isDefault, true));
  const token = generateToken();
  const expiresAt = new Date(now.getTime() + INVITATION_DAYS * 24 * 60 * 60_000);

  await scope.transaction(async (scoped) => {
    const [row] = await scoped.insert(invitations, {
      role: "stylist",
      locationIds: location ? [location.id] : [],
      tokenHash: hashToken(token),
      expiresAt,
      createdByUserId: scope.actor.userId,
    });
    await scoped.log({
      action: "invitation.created",
      entityType: "invitation",
      entityId: row!.id,
      after: { role: "stylist", expiresAt: expiresAt.toISOString() },
    });
  });
  return { ok: true, token, expiresAt };
}

/** Links not yet used and not yet run out, newest first. */
export async function listPendingInvitations(
  scope: BusinessScope,
  now = new Date(),
): Promise<PendingInvitation[]> {
  if (!scope.can("staff.manage")) return [];
  const rows = await scope.select(
    invitations,
    and(isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)),
  );
  return rows
    .map(({ id, createdAt, expiresAt }) => ({ id, createdAt, expiresAt }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Stops a link working, for example one sent to the wrong person. */
export async function revokeInvitation(
  scope: BusinessScope,
  invitationId: string,
  now = new Date(),
): Promise<{ ok: true } | { ok: false; error: InvitationError }> {
  if (!scope.can("staff.manage")) return { ok: false, error: "forbidden" };
  if (!z.uuid().safeParse(invitationId).success) return { ok: false, error: "not_found" };

  return scope.transaction(async (scoped) => {
    const [row] = await scoped.update(
      invitations,
      { expiresAt: now },
      and(eq(invitations.id, invitationId), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)),
    );
    if (!row) return { ok: false as const, error: "not_found" as const };
    await scoped.log({ action: "invitation.revoked", entityType: "invitation", entityId: row.id });
    return { ok: true as const };
  });
}
