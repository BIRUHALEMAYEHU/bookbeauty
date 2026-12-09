import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { activityLog, messages, platformAdmins, users } from "@/db/schema";
import { capturedEmails } from "@/integrations/email";
import { createSalon } from "@/modules/businesses/create";
import { alertMessageFailed } from "@/modules/messaging/alert";
import {
  OVERDUE_MS,
  getMessageHealth,
  listFailedMessages,
  maskRecipient,
  retryFailedMessage,
} from "./message-health";

function stamp() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function seedUser(label: string) {
  const [user] = await db
    .insert(users)
    .values({ displayName: label, email: `mhealth-${stamp()}@example.com`, emailVerifiedAt: new Date() })
    .returning();
  return user!;
}

async function seedSalon() {
  const owner = await seedUser("Owner");
  const salon = await createSalon(owner.id, { name: "Signal Salon", slug: `signal-${stamp()}`, category: "hair" });
  if (!salon.ok) throw new Error(salon.error);
  return { owner, businessId: salon.business.id };
}

describe("failed messages for the platform administrator", () => {
  it("are listed with the reason, and without the customer's full address", async () => {
    const { businessId } = await seedSalon();
    const [message] = await db
      .insert(messages)
      .values({
        businessId,
        kind: "booking_confirmation",
        channel: "email",
        recipient: "selam.tesfaye@example.com",
        status: "failed",
        attempts: 5,
        error: "Resend said 422",
      })
      .returning();

    const row = (await listFailedMessages()).find((item) => item.id === message!.id);
    expect(row).toMatchObject({ businessName: "Signal Salon", error: "Resend said 422", attempts: 5 });
    expect(row!.recipient).toBe("s***@example.com");
    expect(maskRecipient("telegram", "123456789")).toBe("***789");
  });

  it("can be sent again once, which puts them back in the queue and is logged", async () => {
    const { owner, businessId } = await seedSalon();
    const [message] = await db
      .insert(messages)
      .values({ businessId, kind: "booking_reminder", channel: "telegram", recipient: "42", status: "failed", attempts: 5 })
      .returning();
    const now = new Date();

    expect(await retryFailedMessage(owner.id, message!.id, now)).toBe(true);
    const [after] = await db.select().from(messages).where(eq(messages.id, message!.id));
    expect(after).toMatchObject({ status: "queued", attempts: 0, error: null });
    expect(after!.scheduledFor.getTime()).toBe(now.getTime());

    // Already queued: a second press does nothing.
    expect(await retryFailedMessage(owner.id, message!.id, now)).toBe(false);
    expect(await retryFailedMessage(owner.id, "not-an-id")).toBe(false);

    const logged = await db
      .select()
      .from(activityLog)
      .where(and(eq(activityLog.entityId, message!.id), eq(activityLog.action, "message.retried")));
    expect(logged).toHaveLength(1);
    expect(logged[0]!.businessId).toBe(businessId);
  });

  it("are counted, and so are messages that are due but not sent", async () => {
    const { businessId } = await seedSalon();
    const now = new Date();
    const before = await getMessageHealth(now);
    await db.insert(messages).values([
      { businessId, kind: "booking_reminder", channel: "email", recipient: "a@example.com", status: "failed", updatedAt: now },
      {
        businessId,
        kind: "booking_reminder",
        channel: "email",
        recipient: "b@example.com",
        status: "queued",
        scheduledFor: new Date(now.getTime() - OVERDUE_MS - 60_000),
      },
    ]);
    const after = await getMessageHealth(now);
    expect(after.failed).toBeGreaterThanOrEqual(before.failed + 1);
    expect(after.overdue).toBeGreaterThanOrEqual(before.overdue + 1);
  });
});

describe("the alert to administrators", () => {
  it("emails each administrator, at most once an hour", async () => {
    const admin = await seedUser("Admin");
    await db.insert(platformAdmins).values({ userId: admin.id });
    // An hour of its own long ago, so test files running side by side do not share the limit.
    const hour = new Date(Date.UTC(2001, 0, 1) + Math.floor(Math.random() * 100_000) * 3_600_000);

    await alertMessageFailed(hour);
    await alertMessageFailed(new Date(hour.getTime() + 60_000));
    const mine = capturedEmails().filter((email) => email.to === admin.email);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.text).toContain("/admin/messages");
  });
});
