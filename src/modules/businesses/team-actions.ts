"use server";

import { updateTag } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { forBusiness } from "@/db/scope";
import { cacheTags } from "@/lib/cache-tags";
import { getSessionUser } from "@/modules/identity/session";
import { appUrl } from "@/env";
import { createInvitation, revokeInvitation, sendInvitationEmail } from "./invitations";
import { PENDING_INVITE_COOKIE } from "./invite-cookie";
import { acceptInvitation } from "./join";

async function scopeFor(businessId: string) {
  const user = await getSessionUser();
  if (!user) {
    // TEMPORARY (6 Dec 2026): find out why this request arrives without a login on the live
    // server. Logs which address and which cookie names arrived, never their values.
    const h = await headers();
    console.warn(
      "[team-action] no session",
      JSON.stringify({
        host: h.get("host"),
        forwardedHost: h.get("x-forwarded-host"),
        origin: h.get("origin"),
        cookies: (await cookies()).getAll().map((cookie) => cookie.name),
      }),
    );
    redirect("/login");
  }
  return forBusiness(businessId, user.id);
}

export async function createInvitationAction(businessId: string) {
  // TEMPORARY (9 Dec 2026): shows whether the button's request reaches the server at all.
  console.info("[team-action] invite pressed");
  const scope = await scopeFor(businessId);
  const result = scope ? await createInvitation(scope) : { ok: false as const, error: "forbidden" };
  // The link is shown once, on the next page: only its hash is stored.
  redirect(
    result.ok
      ? `/dashboard/${businessId}/team?invite=${result.token}`
      : `/dashboard/${businessId}/team?notice=${result.error}`,
  );
}

/** Emails the link just made; the page keeps showing it, so it can still be copied or shared. */
export async function sendInvitationEmailAction(businessId: string, token: string, formData: FormData) {
  const scope = await scopeFor(businessId);
  const result = scope
    ? await sendInvitationEmail(scope, token, String(formData.get("email") ?? ""), appUrl(`/join/${token}`))
    : { ok: false as const, error: "forbidden" };
  redirect(`/dashboard/${businessId}/team?invite=${token}&notice=${result.ok ? "emailed" : result.error}`);
}

export async function revokeInvitationAction(businessId: string, invitationId: string) {
  const scope = await scopeFor(businessId);
  if (scope) await revokeInvitation(scope, invitationId);
  redirect(`/dashboard/${businessId}/team`);
}

/** Logged out: keep the invitation for after login or signup, then go there. */
export async function rememberInvitationAction(token: string, formData: FormData) {
  if (/^[0-9a-f]{64}$/.test(token)) {
    (await cookies()).set(PENDING_INVITE_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 24 * 60 * 60,
    });
  }
  redirect(formData.get("to") === "signup" ? "/signup" : "/login");
}

export type JoinFormState = { error?: string };

export async function acceptInvitationAction(
  token: string,
  _prev: JoinFormState,
  formData: FormData,
): Promise<JoinFormState> {
  const user = await getSessionUser();
  if (!user) redirect(`/join/${token}`);

  const displayName = String(formData.get("displayName") ?? "");
  const handle = String(formData.get("handle") ?? "");
  const result = await acceptInvitation(
    user.id,
    token,
    displayName || handle ? { displayName, handle } : undefined,
  );
  if (!result.ok) return { error: result.error };

  (await cookies()).delete(PENDING_INVITE_COOKIE);
  // She now shows in the team on the salon's public page.
  updateTag(cacheTags.business(result.businessId));
  redirect(`/dashboard/${result.businessId}`);
}
