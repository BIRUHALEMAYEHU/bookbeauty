import "server-only";
import { and, count, desc, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { businesses, messages } from "@/db/schema";
import { logActivity } from "@/modules/audit/log";

/**
 * How message sending is going, for the platform administrator (playbook
 * Appendix D: "monitoring and alerts for failed messages"). Failed messages
 * stay as `failed` (technical-plan Section 8); this is where they are seen.
 * Every function here assumes the caller already checked isPlatformAdmin().
 */

export const FAILED_LIST_LIMIT = 100;
const DAY_MS = 24 * 60 * 60_000;
/** A due message still waiting this long means the sender is not running. */
export const OVERDUE_MS = 15 * 60_000;

export async function getMessageHealth(now = new Date()) {
  const since = new Date(now.getTime() - DAY_MS);
  const [byStatus, [overdue], [retrying]] = await Promise.all([
    db
      .select({ status: messages.status, total: count() })
      .from(messages)
      .where(gte(messages.updatedAt, since))
      .groupBy(messages.status),
    db
      .select({ total: count() })
      .from(messages)
      .where(
        and(eq(messages.status, "queued"), lt(messages.scheduledFor, new Date(now.getTime() - OVERDUE_MS))),
      ),
    db
      .select({ total: count() })
      .from(messages)
      .where(and(eq(messages.status, "queued"), sql`${messages.attempts} > 0`)),
  ]);
  const last24h = Object.fromEntries(byStatus.map((row) => [row.status, row.total]));
  return {
    sent: last24h.sent ?? 0,
    failed: last24h.failed ?? 0,
    retrying: retrying?.total ?? 0,
    overdue: overdue?.total ?? 0,
  };
}

/**
 * Enough of an address to tell messages apart, not enough to read it: the
 * administrator does not need customers' contact details to see what broke.
 */
export function maskRecipient(channel: string, recipient: string): string {
  if (channel === "email") {
    const [name = "", domain = ""] = recipient.split("@");
    return `${name.slice(0, 1)}***@${domain}`;
  }
  return `***${recipient.slice(-3)}`;
}

export type FailedMessageRow = Awaited<ReturnType<typeof listFailedMessages>>[number];

/** The newest failed messages across every business. */
export async function listFailedMessages() {
  const rows = await db
    .select({
      id: messages.id,
      businessId: messages.businessId,
      businessName: businesses.name,
      kind: messages.kind,
      channel: messages.channel,
      recipient: messages.recipient,
      attempts: messages.attempts,
      error: messages.error,
      failedAt: messages.updatedAt,
    })
    .from(messages)
    .innerJoin(businesses, eq(businesses.id, messages.businessId))
    .where(eq(messages.status, "failed"))
    .orderBy(desc(messages.updatedAt))
    .limit(FAILED_LIST_LIMIT);
  return rows.map(({ recipient, ...row }) => ({
    ...row,
    recipient: maskRecipient(row.channel, recipient),
  }));
}

/**
 * Puts a failed message back in the queue with fresh tries, after the cause
 * is fixed (for example an email setting). The background job sends it
 * within the minute; a reminder for a visit that has passed is dropped then.
 */
export async function retryFailedMessage(
  adminUserId: string,
  messageId: string,
  now = new Date(),
): Promise<boolean> {
  if (!z.uuid().safeParse(messageId).success) return false;
  return db.transaction(async (tx) => {
    const [message] = await tx
      .update(messages)
      .set({ status: "queued", attempts: 0, scheduledFor: now, error: null, updatedAt: now })
      .where(and(eq(messages.id, messageId), eq(messages.status, "failed")))
      .returning({ id: messages.id, businessId: messages.businessId });
    if (!message) return false;
    await logActivity(
      {
        businessId: message.businessId,
        actorUserId: adminUserId,
        action: "message.retried",
        entityType: "message",
        entityId: message.id,
        before: { status: "failed" },
        after: { status: "queued" },
      },
      tx,
    );
    return true;
  });
}
