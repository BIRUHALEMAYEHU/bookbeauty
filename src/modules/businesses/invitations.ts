import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { invitations, locations, type Business } from "@/db/schema";
import type { BusinessScope, ScopedMember } from "@/db/scope";
import { generateToken, hashToken } from "@/lib/tokens";
import { emailText } from "@/i18n/translator";
import { sendEmail } from "@/integrations/email";
import { consumeRateLimit } from "@/modules/abuse/rate-limit";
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

export type InviteEmailError = "forbidden" | "not_found" | "email_invalid" | "rate_limited";

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Emails a link the owner has just made to the person she names. The link
 * itself is the invitation; the email only carries it.
 */
export async function sendInvitationEmail(
  scope: BusinessScope,
  token: string,
  email: string,
  inviteUrl: string,
  now = new Date(),
): Promise<{ ok: true } | { ok: false; error: InviteEmailError }> {
  if (!scope.can("staff.manage")) return { ok: false, error: "forbidden" };
  const address = z.email().max(200).safeParse(email.trim().toLowerCase());
  if (!address.success) return { ok: false, error: "email_invalid" };
  if (!/^[0-9a-f]{64}$/.test(token)) return { ok: false, error: "not_found" };

  const [invitation] = await scope.select(
    invitations,
    and(eq(invitations.tokenHash, hashToken(token)), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)),
  );
  if (!invitation) return { ok: false, error: "not_found" };

  // An owner's account cannot be used to send floods of email through us.
  const limit = await consumeRateLimit({
    key: `invite-email:business:${scope.businessId}`,
    limit: 20,
    windowSeconds: 60 * 60,
  });
  if (!limit.ok) return { ok: false, error: "rate_limited" };

  const business = await scope.business();
  const t = emailText();
  const values = { business: business.name };
  const lines = [t("invite.body", values), t("invite.expiry"), t("invite.notYou")];
  const action = t("invite.action");
  await sendEmail({
    to: address.data,
    subject: t("invite.subject", values),
    text: [lines[0], "", `${action}: ${inviteUrl}`, "", lines[1], lines[2], "", t("signature")].join("\n"),
    html: [
      `<p>${escapeHtml(lines[0]!)}</p>`,
      `<p><a href="${escapeHtml(inviteUrl)}">${escapeHtml(action)}</a></p>`,
      `<p>${escapeHtml(lines[1]!)}<br>${escapeHtml(lines[2]!)}</p>`,
      `<p>${escapeHtml(t("signature"))}</p>`,
    ].join("\n"),
  });

  await scope.transaction(async (scoped) => {
    await scoped.update(invitations, { invitedContact: address.data }, eq(invitations.id, invitation.id));
    await scoped.log({
      action: "invitation.emailed",
      entityType: "invitation",
      entityId: invitation.id,
      after: { to: address.data },
    });
  });
  return { ok: true };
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
