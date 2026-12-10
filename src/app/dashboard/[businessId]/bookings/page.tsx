import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/app/icons";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { addDays, formatDate, formatDayHeading, formatTime, localDateOf, zonedTimeToUtc } from "@/lib/time";
import { listUpcomingBookings, PAYMENT_METHODS, type StaffBooking } from "@/modules/booking/manage";
import {
  approveBookingAction,
  cancelBookingByBusinessAction,
  completeBookingAction,
  markArrivedAction,
  markNoShowAction,
  setApprovalModeAction,
} from "@/modules/booking/manage-actions";
import { grantFor } from "@/modules/identity/permissions";
import { currentScope } from "../current-scope";

const NOTICES = ["forbidden", "not_found", "wrong_status", "not_started", "amount_invalid", "method_invalid"] as const;

/** How far back unfinished visits are listed. Older ones are left as they are. */
const UNFINISHED_DAYS = 30;
/** "Arrived" shows from this long before the start. */
const ARRIVED_FROM_MS = 12 * 60 * 60_000;

/** Santim as she would type it: "350" or "1250.50". */
function birr(amount: number) {
  return amount % 100 === 0 ? String(amount / 100) : (amount / 100).toFixed(2);
}

/**
 * One booking as a short row; tapping it opens the details and what can be
 * done with it. Requests waiting for an answer start open.
 */
async function BookingRow({
  booking,
  businessId,
  timeZone,
  now,
  showDate,
  canAnswer,
  canClose,
  canOpenRecord,
}: {
  booking: StaffBooking;
  businessId: string;
  timeZone: string;
  now: Date;
  /** Under a day heading the date is already said. */
  showDate: boolean;
  /** May approve, decline or cancel it. */
  canAnswer: boolean;
  /** May mark it arrived, completed or missed. */
  canClose: boolean;
  /** May open the customer's record (not a stylist before she has served her). */
  canOpenRecord: boolean;
}) {
  const t = await getTranslations("bookings");
  const pending = booking.status === "pending_approval";
  const started = booking.startsAt <= now;
  const showArrived =
    canClose &&
    booking.status === "confirmed" &&
    booking.startsAt.getTime() - now.getTime() <= ARRIVED_FROM_MS &&
    // Once the visit is over, "arrived" no longer helps; complete it instead.
    booking.endsAt > now;
  const showClose = canClose && started && !pending;
  const showCancel = canAnswer && (pending || (booking.status === "confirmed" && !started));

  return (
    <li id={`b-${booking.id}`} className="scroll-mt-6">
      <details className="group" open={pending}>
        <summary className="row cursor-pointer list-none items-start hover:bg-[#fafbfa] [&::-webkit-details-marker]:hidden">
          <span className="num w-[4.75rem] flex-none pt-px">
            <span className="block font-semibold">{formatTime(booking.startsAt, timeZone)}</span>
            <span className="block text-xs text-muted">
              {showDate ? formatDate(booking.startsAt, timeZone) : formatTime(booking.endsAt, timeZone)}
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{booking.serviceName}</span>
            <span className="block truncate text-sm text-muted">{booking.customerName}</span>
            {pending || booking.status === "arrived" || booking.allergies || booking.atClientPlace ? (
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                {pending ? <span className="badge badge-wait">{t("waiting")}</span> : null}
                {booking.status === "arrived" ? <span className="badge badge-ok">{t("arrived")}</span> : null}
                {booking.allergies ? <span className="badge badge-bad">{t("hasAllergies")}</span> : null}
                {booking.atClientPlace ? <span className="badge badge-off">{t("homeVisit")}</span> : null}
              </span>
            ) : null}
          </span>
          <span className="flex flex-none items-center gap-2 pt-px">
            <span className="num text-sm font-semibold">
              {formatMoney({ amount: booking.totalPrice, currency: booking.currency })}
            </span>
            <Icon name="chevron" width={18} height={18} className="text-faint transition-transform group-open:rotate-90" />
          </span>
        </summary>

        <div className="space-y-3 pb-4 pl-[calc(1.125rem+4.75rem+0.875rem)] pr-[1.125rem] text-sm">
          <div className="space-y-1.5">
            {booking.customerPhone ? (
              <a href={`tel:${booking.customerPhone}`} className="link inline-flex items-center gap-1.5">
                <Icon name="phone" width={16} height={16} />
                {formatPhone(booking.customerPhone)}
              </a>
            ) : null}
            {canOpenRecord && booking.customerRecordId ? (
              <p>
                <Link href={`/dashboard/${businessId}/customers/${booking.customerRecordId}`} className="link">
                  {t("openRecord")}
                </Link>
              </p>
            ) : null}
            {booking.professionalName ? (
              <p className="text-muted">
                {booking.assignment === "auto"
                  ? t("withPicked", { name: booking.professionalName })
                  : t("with", { name: booking.professionalName })}
              </p>
            ) : null}
            {booking.atClientPlace ? (
              <p className="text-muted">{t("atClientPlace", { address: booking.clientAddressText ?? "" })}</p>
            ) : null}
          </div>
          {booking.allergies ? (
            <p className="notice notice-bad whitespace-pre-line text-sm">{t("allergies", { text: booking.allergies })}</p>
          ) : null}
          {booking.customerNotes ? (
            <p className="whitespace-pre-line text-muted">{t("notes", { text: booking.customerNotes })}</p>
          ) : null}

          <div className="flex flex-wrap items-start gap-2 pt-1">
            {canAnswer && pending ? (
              <form action={approveBookingAction.bind(null, businessId, booking.id)}>
                <button type="submit" className="btn btn-primary btn-small">
                  {t("approve")}
                </button>
              </form>
            ) : null}

            {showArrived ? (
              <form action={markArrivedAction.bind(null, businessId, booking.id)}>
                <button type="submit" className="btn btn-quiet btn-small">
                  {t("markArrived")}
                </button>
              </form>
            ) : null}

            {showClose ? (
              <details className="w-full sm:w-auto">
                <summary className="btn btn-primary btn-small list-none">{t("complete")}</summary>
                <form
                  action={completeBookingAction.bind(null, businessId, booking.id)}
                  className="mt-3 max-w-sm space-y-3"
                >
                  <p className="font-semibold">{t("completeTitle")}</p>
                  <label className="field">
                    <span>{t("amountPaid")}</span>
                    <input
                      name="amountPaid"
                      required
                      inputMode="decimal"
                      maxLength={12}
                      defaultValue={birr(booking.totalPrice)}
                      className="field-input"
                    />
                  </label>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-semibold">{t("paymentMethod")}</legend>
                    <div className="flex flex-wrap gap-2">
                      {PAYMENT_METHODS.map((method) => (
                        <label key={method} className="choice">
                          <input type="radio" name="paymentMethod" value={method} required />
                          <span>{t(`methods.${method}`)}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <button type="submit" className="btn btn-primary">
                    {t("completeSave")}
                  </button>
                </form>
              </details>
            ) : null}

            {showClose && booking.status === "confirmed" ? (
              <details>
                <summary className="btn btn-quiet btn-small list-none">{t("noShow")}</summary>
                <div className="mt-2 max-w-sm space-y-2">
                  <p className="text-muted">{t("noShowWarning")}</p>
                  <form action={markNoShowAction.bind(null, businessId, booking.id)}>
                    <button type="submit" className="btn btn-danger btn-small">
                      {t("noShowConfirm")}
                    </button>
                  </form>
                </div>
              </details>
            ) : null}

            {showCancel ? (
              // Two taps to cancel: opening this, then confirming.
              <details>
                <summary className="btn btn-quiet btn-small list-none">{pending ? t("decline") : t("cancel")}</summary>
                <div className="mt-2 max-w-sm space-y-2">
                  <p className="text-muted">{t("cancelWarning")}</p>
                  <form action={cancelBookingByBusinessAction.bind(null, businessId, booking.id)}>
                    <button type="submit" className="btn btn-danger btn-small">
                      {pending ? t("declineConfirm") : t("cancelConfirm")}
                    </button>
                  </form>
                </div>
              </details>
            ) : null}
          </div>
        </div>
      </details>
    </li>
  );
}

async function Bookings({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  const [{ businessId }, { notice }] = await Promise.all([params, searchParams]);
  const { scope } = await currentScope(businessId);
  const t = await getTranslations("bookings");
  const business = await scope.business();
  const { timeZone } = business;
  const now = new Date();
  const today = localDateOf(now, timeZone);
  const tomorrow = addDays(today, 1);
  const startOfToday = zonedTimeToUtc(today, 0, timeZone);

  const all = await listUpcomingBookings(scope, zonedTimeToUtc(addDays(today, -UNFINISHED_DAYS), 0, timeZone), now);
  const pending = all.filter((booking) => booking.status === "pending_approval");
  const visits = all.filter((booking) => booking.status !== "pending_approval");
  const unfinished = visits.filter((booking) => booking.startsAt < startOfToday);

  // Today always shows, even when empty; later days only when booked.
  const days = new Map<string, StaffBooking[]>([[today, []]]);
  for (const booking of visits.filter((visit) => visit.startsAt >= startOfToday)) {
    const day = localDateOf(booking.startsAt, timeZone);
    days.set(day, [...(days.get(day) ?? []), booking]);
  }
  const dayTitle = (day: string, first: StaffBooking | undefined) =>
    day === today
      ? t("todayTitle")
      : day === tomorrow
        ? t("tomorrow")
        : formatDayHeading(first?.startsAt ?? zonedTimeToUtc(day, 720, timeZone), timeZone);

  const ownOnly = grantFor(scope.actor.role, "bookings.view") === "own";
  const shownNotice = NOTICES.find((value) => value === notice);
  const row = (booking: StaffBooking, showDate = false) => (
    <BookingRow
      key={booking.id}
      booking={booking}
      businessId={businessId}
      timeZone={timeZone}
      now={now}
      showDate={showDate}
      canAnswer={scope.can("bookings.create", { professionalUserId: booking.professionalUserId })}
      canClose={scope.can("bookings.complete", { professionalUserId: booking.professionalUserId })}
      canOpenRecord={!ownOnly && scope.can("customers.view")}
    />
  );

  return (
    <div className="space-y-8">
      <header className="space-y-1.5">
        <h1 className="title">{t("title")}</h1>
        <p className="lede">{ownOnly ? t("subtitleOwn") : t("subtitle")}</p>
      </header>

      {shownNotice ? (
        <p className="notice notice-wait" role="status">
          {t(`notices.${shownNotice}`)}
        </p>
      ) : null}

      {all.length === 0 ? (
        <div className="panel panel-pad text-muted">{t("empty")}</div>
      ) : null}

      {pending.length > 0 ? (
        <section className="space-y-2">
          <div className="px-1">
            <h2 className="heading">{t("pendingTitle", { count: pending.length })}</h2>
            <p className="text-sm text-muted">{t("pendingHint")}</p>
          </div>
          <ul className="panel rows border-thread-gold/50">{pending.map((booking) => row(booking, true))}</ul>
        </section>
      ) : null}

      {unfinished.length > 0 ? (
        <section className="space-y-2">
          <div className="px-1">
            <h2 className="heading">{t("unfinishedTitle", { count: unfinished.length })}</h2>
            <p className="text-sm text-muted">{t("unfinishedHint")}</p>
          </div>
          <ul className="panel rows">{unfinished.map((booking) => row(booking, true))}</ul>
        </section>
      ) : null}

      {all.length > 0
        ? [...days.entries()].map(([day, list]) => (
            <section key={day} className="space-y-2">
              <div className="flex items-baseline justify-between px-1">
                <h2 className="heading">{dayTitle(day, list[0])}</h2>
                <span className="text-sm text-muted">{t("dayCount", { count: list.length })}</span>
              </div>
              {list.length === 0 ? (
                <div className="panel panel-pad text-sm text-muted">{t("todayEmpty")}</div>
              ) : (
                <ul className="panel rows">{list.map((booking) => row(booking))}</ul>
              )}
            </section>
          ))
        : null}

      {scope.can("settings.manage") ? (
        <section className="space-y-2">
          <h2 className="heading px-1">{t("modeTitle")}</h2>
          <form action={setApprovalModeAction.bind(null, businessId)} className="panel panel-pad space-y-3">
            <div className="flex flex-wrap gap-2">
              <label className="choice">
                <input type="radio" name="mode" value="auto" defaultChecked={business.approvalMode === "auto"} />
                <span>{t("modeAuto")}</span>
              </label>
              <label className="choice">
                <input type="radio" name="mode" value="manual" defaultChecked={business.approvalMode === "manual"} />
                <span>{t("modeManual")}</span>
              </label>
            </div>
            <p className="text-sm text-muted">{t("modeHint")}</p>
            <button type="submit" className="btn btn-quiet btn-small">
              {t("modeSave")}
            </button>
          </form>
        </section>
      ) : null}
    </div>
  );
}

export default function BookingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Bookings params={params} searchParams={searchParams} />
    </Suspense>
  );
}
