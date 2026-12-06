import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { activityLog, invitations, users } from "@/db/schema";
import { forBusiness } from "@/db/scope";
import { capturedEmails } from "@/integrations/email";
import { createSalon } from "./create";
import { createInvitation, sendInvitationEmail } from "./invitations";
import { acceptInvitation } from "./join";

function stamp() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function seedSalon() {
  const [owner] = await db
    .insert(users)
    .values({ displayName: "Owner", email: `owner-${stamp()}@example.com` })
    .returning();
  const salon = await createSalon(owner!.id, { name: "Selam Hair", slug: `inv-${stamp()}`, category: "hair" });
  if (!salon.ok) throw new Error(salon.error);
  return { scope: (await forBusiness(salon.business.id, owner!.id))!, businessId: salon.business.id };
}

describe("emailing an invitation link", () => {
  it("sends the link to the address the owner gives, and records who it went to", async () => {
    const { scope, businessId } = await seedSalon();
    const invite = await createInvitation(scope);
    if (!invite.ok) throw new Error(invite.error);
    const to = `bethel-${stamp()}@example.com`;
    const url = `http://localhost:3000/join/${invite.token}`;

    expect(await sendInvitationEmail(scope, invite.token, `  ${to.toUpperCase()} `, url)).toEqual({ ok: true });
    const [email] = capturedEmails().filter((message) => message.to === to);
    expect(email?.subject).toBe("Selam Hair invited you to join their team on Book");
    expect(email?.text).toContain(url);

    const [row] = await db.select().from(invitations).where(eq(invitations.businessId, businessId));
    expect(row?.invitedContact).toBe(to);
    const logged = await db
      .select()
      .from(activityLog)
      .where(and(eq(activityLog.businessId, businessId), eq(activityLog.action, "invitation.emailed")));
    expect(logged).toHaveLength(1);
  });

  it("refuses a bad address, a used link and a link from another business", async () => {
    const { scope } = await seedSalon();
    const other = await seedSalon();
    const invite = await createInvitation(scope);
    if (!invite.ok) throw new Error(invite.error);
    const url = "http://localhost:3000/join/x";

    expect(await sendInvitationEmail(scope, invite.token, "not-an-email", url)).toEqual({
      ok: false,
      error: "email_invalid",
    });
    expect(await sendInvitationEmail(other.scope, invite.token, "a@example.com", url)).toEqual({
      ok: false,
      error: "not_found",
    });
    const [joiner] = await db.insert(users).values({ displayName: "Joiner" }).returning();
    await acceptInvitation(joiner!.id, invite.token, { displayName: "Joiner", handle: `joiner-${stamp()}` });
    expect(await sendInvitationEmail(scope, invite.token, "a@example.com", url)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});
