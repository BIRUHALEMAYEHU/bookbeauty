import Link from "next/link";
import { Fragment, Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/app/icons";
import { ShareLink } from "@/app/share-link";
import { siteUrl } from "@/env";
import { formatMoney } from "@/lib/money";
import { addDays, formatDate, formatDayHeading, formatTime, localDateOf, zonedTimeToUtc } from "@/lib/time";
import { getAllWeeklyHours } from "@/modules/availability/hours";
import { listUpcomingBookings, type StaffBooking } from "@/modules/booking/manage";
import { listHats } from "@/modules/businesses/queries";
import { listServices } from "@/modules/catalog/services";
import { getIncome, monthOf } from "@/modules/income/income";
import { currentScope } from "./current-scope";

/** How far back unclosed visits are counted, as on the bookings screen. */
const UNFINISHED_DAYS = 30;

/**
 * The owner's first screen: what happens today, what needs her, and, until
 * the business is ready, the three steps to the first booking.
 */
async function Today({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, scope } = await currentScope(businessId);
  const t = await getTranslations("today");
  const tBookings = await getTranslations("bookings");
  const base = `/dashboard/${businessId}`;

  const { timeZone, name: businessName } = await scope.business();
  const now = new Date();
  const today = localDateOf(now, timeZone);
  const startOfToday = zonedTimeToUtc(today, 0, timeZone);
  const startOfTomorrow = zonedTimeToUtc(addDays(today, 1), 0, timeZone);

  const canSetUp = scope.can("settings.manage");
  const [all, income, hats, services, hours] = await Promise.all([
    listUpcomingBookings(scope, zonedTimeToUtc(addDays(today, -UNFINISHED_DAYS), 0, timeZone), now),
    // Null for those who may not see income (front desk).
    getIncome(scope, monthOf(today)),
    listHats(user.id),
    canSetUp ? listServices(scope) : Promise.resolve(null),
    canSetUp ? getAllWeeklyHours(scope) : Promise.resolve(null),
  ]);

  const waiting = all.filter((booking) => booking.status === "pending_approval");
  const unfinished = all.filter((booking) => booking.status !== "pending_approval" && booking.startsAt < startOfToday);
  const todays = all.filter((booking) => booking.startsAt >= startOfToday && booking.startsAt < startOfTomorrow);
  const coming = all
    .filter((booking) => booking.startsAt >= startOfTomorrow && booking.status !== "pending_approval")
    .slice(0, 3);
  const expected = todays
    .filter((booking) => booking.status !== "pending_approval")
    .reduce((sum, booking) => sum + booking.totalPrice, 0);
  const currency = todays[0]?.currency ?? income?.currency ?? "ETB";

  const hat = hats.find((h) => h.businessId === businessId);
  const bookingLink = hat?.publicPath ? siteUrl(hat.publicPath) : null;

  // Until all three are done, the steps to a first booking lead the screen.
  const steps = canSetUp
    ? [
        { key: "services", done: (services?.length ?? 0) > 0, href: `${base}/services/new` },
        { key: "hours", done: [...(hours?.values() ?? [])].some((shifts) => shifts.length > 0), href: `${base}/hours` },
        { key: "share", done: all.length > 0, href: bookingLink ?? `${base}/page-settings` },
      ]
    : [];
  const ready = steps.every((step) => step.done);
  // The first visit that has not started yet: the "now" thread goes just before it.
  const nextIndex = todays.findIndex((booking) => booking.startsAt > now);

  const visitRow = (booking: StaffBooking) => (
    <Link href={`${base}/bookings#b-${booking.id}`} className="row items-start">
      <span className="num w-[4.75rem] flex-none pt-px">
        <span className="block font-semibold">{formatTime(booking.startsAt, timeZone)}</span>
        <span className="block text-xs text-muted">{formatTime(booking.endsAt, timeZone)}</span>
      </span>
      <span
        className={`min-w-0 flex-1 border-l-2 pl-3.5 ${
          booking.status === "pending_approval"
            ? "border-thread-gold"
            : booking.status === "arrived"
              ? "border-primary"
              : "border-line-strong"
        }`}
      >
        <span className="block font-semibold">{booking.serviceName}</span>
        <span className="block truncate text-sm text-muted">
          {booking.customerName}
          {booking.professionalName && hat?.kind === "salon" && scope.actor.role !== "stylist"
            ? ` ${t("with", { name: booking.professionalName })}`
            : ""}
        </span>
        {booking.status === "pending_approval" ? (
          <span className="badge badge-wait mt-1.5">{t("statusWaiting")}</span>
        ) : booking.status === "arrived" ? (
          <span className="badge badge-ok mt-1.5">{tBookings("arrived")}</span>
        ) : booking.allergies ? (
          <span className="badge badge-bad mt-1.5">{t("hasAllergies")}</span>
        ) : null}
      </span>
      <span className="num flex-none pt-px text-sm font-semibold">
        {formatMoney({ amount: booking.totalPrice, currency: booking.currency })}
      </span>
    </Link>
  );

  return (
    <div className="space-y-8">
      <header className="space-y-1.5">
        <h1 className="title">{formatDayHeading(now, timeZone)}</h1>
        <p className="lede">
          {todays.length === 0
            ? t("summaryNone")
            : t("summary", { count: todays.length, amount: formatMoney({ amount: expected, currency }) })}
        </p>
      </header>

      {waiting.length > 0 || unfinished.length > 0 ? (
        <div className="space-y-2">
          {waiting.length > 0 ? (
            <Link href={`${base}/bookings`} className="notice notice-wait flex items-center gap-3 font-medium">
              <span className="flex-1">{t("waiting", { count: waiting.length })}</span>
              <span className="flex flex-none items-center gap-1 font-semibold">
                {t("review")}
                <Icon name="chevron" width={18} height={18} />
              </span>
            </Link>
          ) : null}
          {unfinished.length > 0 ? (
            <Link href={`${base}/bookings`} className="notice notice-wait flex items-center gap-3 font-medium">
              <span className="flex-1">{t("unfinished", { count: unfinished.length })}</span>
              <span className="flex flex-none items-center gap-1 font-semibold">
                {t("closeThem")}
                <Icon name="chevron" width={18} height={18} />
              </span>
            </Link>
          ) : null}
        </div>
      ) : null}

      {!ready ? (
        <section className="space-y-2">
          <h2 className="heading px-1">{t("setupTitle")}</h2>
          <ol className="panel rows">
            {steps.map((step, index) => (
              <li key={step.key}>
                <Link href={step.href} className="row items-start">
                  <span
                    className={`num flex size-7 flex-none items-center justify-center rounded-full text-sm font-semibold ${
                      step.done ? "bg-primary text-white" : "border border-line-strong text-muted"
                    }`}
                  >
                    {step.done ? <Icon name="check" width={16} height={16} strokeWidth={2.25} /> : index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block font-semibold ${step.done ? "text-muted line-through" : ""}`}>
                      {t(`setup.${step.key}`)}
                    </span>
                    {step.done ? null : (
                      <span className="block text-sm text-muted">{t(`setup.${step.key}Hint`)}</span>
                    )}
                  </span>
                  {step.done ? null : <Icon name="chevron" className="mt-0.5 text-faint" />}
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="space-y-2">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="heading">{t("visitsTitle")}</h2>
          <Link href={`${base}/bookings`} className="text-sm font-semibold text-primary">
            {t("seeAll")}
          </Link>
        </div>
        {todays.length === 0 ? (
          <div className="panel panel-pad text-muted">{t("empty")}</div>
        ) : (
          <ul className="panel rows">
            {todays.map((booking, index) => (
              <Fragment key={booking.id}>
                {index === nextIndex && index > 0 ? (
                  <li aria-hidden className="flex items-center gap-3 px-[1.125rem] py-1.5">
                    <span className="num w-[4.75rem] flex-none text-xs font-semibold text-thread-red">
                      {formatTime(now, timeZone)}
                    </span>
                    <span className="band-thin flex-1" />
                  </li>
                ) : null}
                <li>{visitRow(booking)}</li>
              </Fragment>
            ))}
          </ul>
        )}
      </section>

      {coming.length > 0 ? (
        <section className="space-y-2">
          <h2 className="heading px-1">{t("comingTitle")}</h2>
          <ul className="panel rows">
            {coming.map((booking) => (
              <li key={booking.id}>
                <Link href={`${base}/bookings#b-${booking.id}`} className="row">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{booking.serviceName}</span>
                    <span className="block truncate text-sm text-muted">{booking.customerName}</span>
                  </span>
                  <span className="num flex-none text-right text-sm">
                    <span className="block font-semibold">{formatTime(booking.startsAt, timeZone)}</span>
                    <span className="block text-muted">{formatDate(booking.startsAt, timeZone)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-6 sm:grid-cols-2">
        {income ? (
          <section className="space-y-2">
            <h2 className="heading px-1">{t("monthTitle")}</h2>
            <Link href={`${base}/income`} className="panel panel-pad block hover:border-line-strong">
              <span className="num block font-display text-3xl">
                {formatMoney({ amount: income.total, currency: income.currency })}
              </span>
              <span className="mt-1 flex items-center justify-between text-sm text-muted">
                {t("monthVisits", { count: income.visits })}
                <Icon name="chevron" width={18} height={18} className="text-faint" />
              </span>
            </Link>
          </section>
        ) : null}

        {bookingLink ? (
          <section className="space-y-2">
            <h2 className="heading px-1">{t("linkTitle")}</h2>
            <div className="panel panel-pad space-y-3">
              <ShareLink
                id="booking-link"
                link={bookingLink}
                text={{
                  title: t("linkTitle"),
                  message: t("linkMessage", { business: businessName }),
                  copy: t("copy"),
                  copied: t("copied"),
                  share: t("share"),
                  telegram: t("telegram"),
                }}
              />
              <p className="text-sm text-muted">{t("linkHint")}</p>
              <a href={bookingLink} className="link inline-flex items-center gap-1 text-sm">
                {t("viewPage")}
                <Icon name="external" width={16} height={16} />
              </a>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

export default function TodayPage({ params }: PageProps<"/dashboard/[businessId]">) {
  return (
    <Suspense fallback={null}>
      <Today params={params} />
    </Suspense>
  );
}
