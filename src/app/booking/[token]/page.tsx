import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ClientText } from "@/i18n/client-text";
import { formatDuration } from "@/lib/duration";
import { formatMoney } from "@/lib/money";
import { Icon } from "@/app/icons";
import { formatDayHeading, formatTime } from "@/lib/time";
import { StepLine } from "../step-line";
import { turnstileSiteKey } from "@/modules/abuse/turnstile";
import { getGuestBooking, type GuestBooking } from "@/modules/booking/engine";
import { telegramMessagesEnabled } from "@/env";
import { cancelBookingAction, linkTelegramAction } from "@/modules/booking/guest-actions";
import { telegramLinkedForBooking } from "@/modules/messaging/telegram";
import { DetailsForm } from "./details-form";

// A private page that changes as the booking does.
export const instant = false;

// The link is the key to the booking, so it must not end up in search results.
// and must not be passed on to other sites in a "came from" header.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function Summary({ booking }: { booking: GuestBooking }) {
  const t = await getTranslations("booking");
  const tCommon = await getTranslations("common");
  const minutes = Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000);

  return (
    <div className="panel">
      <div className="flex items-start justify-between gap-4 border-b border-line px-[1.125rem] py-4">
        <div className="min-w-0">
          <p className="title-sm">{booking.serviceName}</p>
          <p className="text-sm text-muted">{booking.businessName}</p>
        </div>
        <p className="num flex-none font-semibold">
          {formatMoney({ amount: booking.totalPrice, currency: booking.currency })}
        </p>
      </div>
      <dl className="space-y-2.5 px-[1.125rem] py-4 text-[0.9375rem]">
        <div className="flex items-center gap-3">
          <dt>
            <Icon name="calendar" className="text-primary" />
            <span className="sr-only">{t("summaryWhen")}</span>
          </dt>
          <dd className="font-semibold">
            {formatDayHeading(booking.startsAt, booking.timeZone)}, {formatTime(booking.startsAt, booking.timeZone)}
          </dd>
        </div>
        <div className="flex items-center gap-3">
          <dt>
            <Icon name="clock" className="text-primary" />
            <span className="sr-only">{t("summaryLength")}</span>
          </dt>
          <dd>{formatDuration(minutes, tCommon)}</dd>
        </div>
        {/* "Any available" says nothing at a one-person practice, so only a chosen name is shown. */}
        {booking.professionalName ? (
          <div className="flex items-center gap-3">
            <dt>
              <Icon name="user" className="text-primary" />
              <span className="sr-only">{t("summaryWho")}</span>
            </dt>
            <dd>{t("summaryWith", { name: booking.professionalName })}</dd>
          </div>
        ) : null}
        {booking.atClientPlace ? (
          <div className="flex items-center gap-3">
            <dt>
              <Icon name="page" className="text-primary" />
              <span className="sr-only">{t("summaryWhere")}</span>
            </dt>
            <dd>{t("summaryAtClientPlace")}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  const [{ token }, { notice }] = await Promise.all([params, searchParams]);
  const booking = await getGuestBooking(token);
  if (!booking) notFound();

  const t = await getTranslations("booking");
  const { status } = booking;
  const bookAgain = booking.publicPath ? (
    <Link href={booking.publicPath} className="btn btn-primary">
      {t("bookAgain")}
    </Link>
  ) : null;

  return (
    <div className="app-bg flex flex-1 flex-col">
      <div className="band" aria-hidden="true" />
      <main className="mx-auto w-full max-w-xl flex-1 space-y-6 px-4 pb-16 pt-5">
        {notice === "too_late" ? (
          <p className="notice notice-wait" role="status">
            {t("notices.too_late")}
          </p>
        ) : null}

        {status === "held" ? (
          <>
            <StepLine step={2} label={t("stepDetails")} of={t("stepOf", { step: 2, total: 2 })} />
            <h1 className="title">{t("detailsTitle")}</h1>
            <Summary booking={booking} />
            {booking.holdExpiresAt ? (
              <p className="notice notice-ok flex items-center gap-2 text-sm" role="status">
                <Icon name="clock" width={18} height={18} />
                {t("heldUntil", { time: formatTime(booking.holdExpiresAt, booking.timeZone) })}
              </p>
            ) : null}
            <div className="panel panel-pad">
              <ClientText sections={["booking"]}>
                <DetailsForm
                  token={token}
                  atClientPlace={booking.atClientPlace}
                  businessName={booking.businessName}
                  botCheckSiteKey={turnstileSiteKey()}
                />
              </ClientText>
            </div>
            {booking.publicPath ? (
              <form action={cancelBookingAction.bind(null, token)} className="text-center">
                <input type="hidden" name="next" value={booking.publicPath} />
                <button type="submit" className="link text-sm">
                  {t("chooseAnother")}
                </button>
              </form>
            ) : null}
          </>
        ) : status === "confirmed" || status === "pending_approval" || status === "arrived" ? (
          <>
            <div className="flex flex-col items-center gap-4 pt-6 text-center">
              <span
                className={`flex size-16 items-center justify-center rounded-full text-white ring-2 ring-offset-[3px] ring-offset-wash ${
                  status === "pending_approval" ? "bg-thread-gold ring-thread-gold" : "bg-primary ring-thread-gold"
                }`}
                aria-hidden="true"
              >
                <Icon name={status === "pending_approval" ? "clock" : "check"} width={30} height={30} strokeWidth={2.25} />
              </span>
              <div className="space-y-1.5">
                <h1 className="title-lg">{status === "pending_approval" ? t("pendingTitle") : t("confirmedTitle")}</h1>
                <p className="lede mx-auto">
                  {status === "pending_approval"
                    ? t("pendingBody", { business: booking.businessName })
                    : t("confirmedBody", { business: booking.businessName })}
                </p>
              </div>
            </div>
            <Summary booking={booking} />
            {telegramMessagesEnabled() ? (
              (await telegramLinkedForBooking(booking.id)) ? (
                <p className="notice notice-ok text-sm" role="status">
                  {t("telegramLinked")}
                </p>
              ) : (
                <form action={linkTelegramAction.bind(null, token)} className="panel panel-pad space-y-3">
                  <p className="text-[0.9375rem]">{t("telegramHint")}</p>
                  <button type="submit" className="btn btn-primary w-full">
                    {t("telegramButton")}
                  </button>
                </form>
              )
            ) : null}
            <p className="px-1 text-sm text-muted">{t("keepLink")}</p>
            {booking.canCancel ? (
              <details className="px-1">
                <summary className="cursor-pointer list-none text-sm font-semibold text-danger">{t("cancel")}</summary>
                <form action={cancelBookingAction.bind(null, token)} className="mt-3 space-y-3">
                  <p className="text-sm text-muted">{t("cancelHint")}</p>
                  <button type="submit" className="btn btn-danger btn-small">
                    {t("cancelConfirm")}
                  </button>
                </form>
              </details>
            ) : status === "arrived" ? null : (
              <p className="px-1 text-sm text-muted">{t("cancelClosed")}</p>
            )}
          </>
        ) : (
          <>
            <div className="space-y-1">
              <h1 className="title">
                {status === "cancelled"
                  ? t("cancelledTitle")
                  : status === "completed"
                    ? t("completedTitle")
                    : status === "no_show"
                      ? t("noShowTitle")
                      : t("expiredTitle")}
              </h1>
              {status === "cancelled" ? (
                <p className="text-muted">
                  {booking.cancelledBy === "customer" ? t("cancelledByYou") : t("cancelledByBusiness")}
                </p>
              ) : status === "expired" ? (
                <p className="text-muted">{t("expiredBody")}</p>
              ) : null}
            </div>
            {status === "expired" ? null : <Summary booking={booking} />}
            {bookAgain}
          </>
        )}
      </main>
    </div>
  );
}
