import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { appointments, customerRecords } from "./booking";
import { businesses } from "./businesses";
import { users } from "./identity";

/** What a photo is for (data-model Section 10). Layer 1 uses `logo` and `business_photo`. */
export const mediaPurposeEnum = pgEnum("media_purpose", [
  "portfolio",
  "business_photo",
  "before_after",
  "logo",
  "avatar",
]);

/**
 * Photos. The file itself is in storage under `storage_key`; this row says
 * whose it is and how big, so storage can be capped per plan (playbook 20).
 */
export const media = pgTable(
  "media",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    // Null only for a professional's own portfolio (a later layer).
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
    uploadedByUserId: uuid("uploaded_by_user_id")
      .notNull()
      .references(() => users.id),
    purpose: mediaPurposeEnum("purpose").notNull(),
    storageKey: text("storage_key").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    customerRecordId: uuid("customer_record_id").references(() => customerRecords.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id").references(() => appointments.id, { onDelete: "set null" }),
    // Before-and-after photos of customers need her consent (D48); a business's own photos do not.
    consentStore: boolean("consent_store").notNull().default(false),
    consentPublic: boolean("consent_public").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    uniqueIndex("media_storage_key_unique").on(table.storageKey),
    index("media_business_id_idx").on(table.businessId, table.purpose),
    check("media_size_positive", sql`${table.bytes} > 0 and ${table.width} > 0 and ${table.height} > 0`),
  ],
);

export type Media = typeof media.$inferSelect;
