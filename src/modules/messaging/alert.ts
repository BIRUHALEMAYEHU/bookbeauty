import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { platformAdmins, users } from "@/db/schema";
import { adminUrl } from "@/env";
import { sendEmail } from "@/integrations/email";
import { emailText } from "@/i18n/translator";
import { consumeRateLimit } from "@/modules/abuse/rate-limit";
import { configuredAdminEmails } from "@/modules/platform/admins";

/**
 * Tells the platform administrators by email that a message could not be
 * sent (playbook Appendix D: alerts for failed messages). At most one email
 * an hour, however many fail: the screen lists them all. The email itself
 * goes straight to the email service, not through the messages table, so a
 * broken sender cannot set off a loop of alerts about its own alerts.
 */

export const FAILURE_ALERT_LIMIT = { key: "alert:failed-messages", limit: 1, windowSeconds: 60 * 60 };

async function adminAddresses(): Promise<string[]> {
  const granted = await db
    .select({ email: users.email })
    .from(platformAdmins)
    .innerJoin(users, eq(users.id, platformAdmins.userId))
    .where(and(eq(users.status, "active"), isNotNull(users.email)));
  const all = [...configuredAdminEmails(), ...granted.map((row) => row.email!.toLowerCase())];
  return [...new Set(all)];
}

/** Never throws: a failing alert must not stop the messages after it from going out. */
export async function alertMessageFailed(now = new Date()): Promise<void> {
  try {
    const limit = await consumeRateLimit(FAILURE_ALERT_LIMIT, now);
    if (!limit.ok) return;
    const t = emailText();
    const link = adminUrl("/admin/messages");
    for (const to of await adminAddresses()) {
      await sendEmail({
        to,
        subject: t("messageFailed.subject"),
        text: [t("messageFailed.body"), "", `${t("messageFailed.action")}: ${link}`].join("\n"),
        html: [
          `<p>${t("messageFailed.body")}</p>`,
          `<p><a href="${link}">${t("messageFailed.action")}</a></p>`,
        ].join("\n"),
      });
    }
  } catch (error) {
    console.error("[messages] could not send the failure alert", error);
  }
}
