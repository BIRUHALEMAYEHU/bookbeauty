import "server-only";
import { inArray, isNull } from "drizzle-orm";
import { appointments, bookings, customerRecords, serviceProviders, services } from "@/db/schema";
import type { BusinessScope } from "@/db/scope";
import { birr, toCsv } from "@/lib/csv";
import { formatPhone } from "@/lib/phone";
import { formatTime, localDateOf } from "@/lib/time";
import { entitlement } from "@/modules/entitlements/resolve";

/**
 * Data export (F28, playbook 12.4: no lock-in). The owner downloads her
 * customers, her bookings with their history, and her services as CSV files
 * that open in Excel or Google Sheets. The whole customer list is sensitive,
 * so only the owner may do it, and every download is logged.
 */

export const EXPORT_KINDS = ["customers", "bookings", "services"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export type ExportResult =
  | { ok: true; filename: string; csv: string }
  | { ok: false; error: "forbidden" | "not_on_plan" };

/** Bookings worth keeping in the history: everything but holds that were never finished. */
const KEPT = ["pending_approval", "confirmed", "arrived", "completed", "cancelled", "no_show"] as const;

const WHERE = { studio: "Our place", client_place: "Customer's place", both: "Both" } as const;
const METHODS: Record<string, string> = {
  cash: "Cash",
  telebirr: "Telebirr",
  bank_transfer: "Bank transfer",
  other: "Other",
};
const STATUSES: Record<string, string> = {
  pending_approval: "Waiting for approval",
  confirmed: "Booked",
  arrived: "Arrived",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "Did not come",
};

async function customersCsv(scope: BusinessScope, timeZone: string) {
  const rows = (await scope.select(customerRecords, isNull(customerRecords.mergedIntoId))).sort(
    (a, b) => a.name.localeCompare(b.name),
  );
  return toCsv(
    [
      "Name",
      "Phone",
      "Email",
      "Date of birth",
      "Allergies",
      "Visits",
      "Total spent (ETB)",
      "Last visit",
      "No-shows",
      "Cancellations",
      "First booked",
    ],
    rows.map((row) => [
      row.name,
      formatPhone(row.phone),
      row.email,
      row.dateOfBirth,
      row.allergies,
      row.visitCount,
      birr(row.totalSpent),
      row.lastVisitAt ? localDateOf(row.lastVisitAt, timeZone) : null,
      row.noShowCount,
      row.cancellationCount,
      localDateOf(row.createdAt, timeZone),
    ]),
  );
}

async function bookingsCsv(scope: BusinessScope, timeZone: string) {
  const rows = await scope.select(bookings, inArray(bookings.status, KEPT));
  const [visits, serviceRows, members] = await Promise.all([
    rows.length
      ? scope.select(
          appointments,
          inArray(
            appointments.bookingId,
            rows.map((row) => row.id),
          ),
        )
      : Promise.resolve([]),
    scope.select(services),
    scope.members(),
  ]);
  const visitOf = new Map(visits.map((visit) => [visit.bookingId, visit]));
  const serviceName = new Map(serviceRows.map((row) => [row.id, row.name]));
  // Someone who has left is no longer a member; her name is not kept here.
  const memberName = new Map(members.map((member) => [member.membershipId, member.displayName]));

  const lines = rows
    .flatMap((booking) => {
      const visit = visitOf.get(booking.id);
      return visit ? [{ booking, visit }] : [];
    })
    .sort((a, b) => a.visit.startsAt.getTime() - b.visit.startsAt.getTime());

  return toCsv(
    [
      "Date",
      "Time",
      "Service",
      "Professional",
      "Customer",
      "Customer phone",
      "Status",
      "Cancelled by",
      "Where",
      "Address",
      "Price (ETB)",
      "Paid (ETB)",
      "Payment method",
      "Customer note",
      "Booked on",
    ],
    lines.map(({ booking, visit }) => [
      localDateOf(visit.startsAt, timeZone),
      formatTime(visit.startsAt, timeZone),
      serviceName.get(visit.serviceId) ?? "",
      visit.membershipId ? (memberName.get(visit.membershipId) ?? "") : "",
      booking.customerName,
      booking.customerPhone ? formatPhone(booking.customerPhone) : null,
      STATUSES[booking.status] ?? booking.status,
      booking.cancelledBy,
      booking.atClientPlace ? WHERE.client_place : WHERE.studio,
      booking.clientAddressText,
      birr(booking.totalPrice),
      birr(booking.amountPaid),
      booking.paymentMethod ? (METHODS[booking.paymentMethod] ?? booking.paymentMethod) : null,
      booking.customerNotes,
      localDateOf(booking.createdAt, timeZone),
    ]),
  );
}

async function servicesCsv(scope: BusinessScope) {
  const [rows, links, members] = await Promise.all([
    scope.select(services),
    scope.select(serviceProviders),
    scope.members(),
  ]);
  const memberName = new Map(members.map((member) => [member.membershipId, member.displayName]));
  return toCsv(
    [
      "Service",
      "Description",
      "Minutes",
      "Free time after (minutes)",
      "Where",
      "Price at our place (ETB)",
      "Price at the customer's place (ETB)",
      "Done by",
      "Status",
    ],
    rows
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((row) => [
        row.name,
        row.description,
        row.durationMinutes,
        row.bufferMinutes,
        WHERE[row.locationType],
        birr(row.priceStudio),
        birr(row.priceClientPlace),
        links
          .filter((link) => link.serviceId === row.id)
          .map((link) => memberName.get(link.membershipId))
          .filter(Boolean)
          .join("; "),
        row.status === "active" ? "Active" : "Archived",
      ]),
  );
}

export async function exportData(
  scope: BusinessScope,
  kind: ExportKind,
  now = new Date(),
): Promise<ExportResult> {
  // The owner's to do: the full customer list is the business's most sensitive data.
  if (scope.actor.role !== "owner" || !scope.can("settings.manage")) {
    return { ok: false, error: "forbidden" };
  }
  if (!(await entitlement(scope.businessId, "export")).enabled) return { ok: false, error: "not_on_plan" };

  const business = await scope.business();
  const csv =
    kind === "customers"
      ? await customersCsv(scope, business.timeZone)
      : kind === "bookings"
        ? await bookingsCsv(scope, business.timeZone)
        : await servicesCsv(scope);

  await scope.log({ action: "data.exported", entityType: "business", entityId: scope.businessId, after: { kind } });
  const slug = (business.slug ?? "practice").replace(/[^a-z0-9-]/gi, "");
  return { ok: true, filename: `${slug}-${kind}-${localDateOf(now, business.timeZone)}.csv`, csv };
}
