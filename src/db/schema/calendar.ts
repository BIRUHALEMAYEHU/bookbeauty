import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";

/**
 * A professional's calendar feed link (F22, D33): a private address that
 * Apple, Google or Outlook Calendar subscribes to, one way. It belongs to the
 * person, not a business, because it shows her appointments everywhere she
 * works. The secret is stored only as a hash.
 */
export const calendarFeeds = pgTable(
  "calendar_feeds",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("calendar_feeds_token_hash_unique").on(table.tokenHash),
    index("calendar_feeds_user_id_idx").on(table.userId),
  ],
);

export type CalendarFeed = typeof calendarFeeds.$inferSelect;
