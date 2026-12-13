import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { formatMoney } from "@/lib/money";
import { formatDateTime, formatMonth, localDateOf } from "@/lib/time";
import { PAYMENT_METHODS } from "@/modules/booking/manage";
import { getIncome, isMonth, monthOf, shiftMonth, type IncomeLine } from "@/modules/income/income";
import { Icon } from "@/app/icons";
import { currentScope } from "../current-scope";
import { PageHeader } from "../page-header";

/** One way of splitting the month, each line with a bar for its share of the total. */
async function Breakdown({
  title,
  lines,
  label,
  currency,
  total,
}: {
  title: string;
  lines: IncomeLine[];
  label: (line: IncomeLine) => string;
  currency: string;
  total: number;
}) {
  const t = await getTranslations("income");
  if (lines.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="heading px-1">{title}</h2>
      <ul className="panel rows">
        {lines.map((line) => (
          <li key={line.key} className="space-y-2 px-[1.125rem] py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="font-semibold">{label(line)}</span>
                <span className="text-sm text-muted">{` ${t("visitCount", { count: line.visits })}`}</span>
              </span>
              <span className="num flex-none font-semibold">{formatMoney({ amount: line.amount, currency })}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-wash" aria-hidden="true">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${total > 0 ? Math.max(2, Math.round((line.amount / total) * 100)) : 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Income({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const [{ businessId }, { month: asked }] = await Promise.all([params, searchParams]);
  const { scope } = await currentScope(businessId);
  const business = await scope.business();
  const thisMonth = monthOf(localDateOf(new Date(), business.timeZone));
  const month = asked && isMonth(asked) && asked <= thisMonth ? asked : thisMonth;

  const report = await getIncome(scope, month);
  if (!report) notFound();

  const [t, tBookings] = await Promise.all([getTranslations("income"), getTranslations("bookings")]);
  const money = (amount: number) => formatMoney({ amount, currency: report.currency });
  const methodLabel = (key: string) =>
    PAYMENT_METHODS.find((value) => value === key)
      ? tBookings(`methods.${key as (typeof PAYMENT_METHODS)[number]}`)
      : key;
  const monthHref = (value: string) => `/dashboard/${businessId}/income?month=${value}`;
  return (
    <div className="space-y-8">
      <PageHeader title={t("title")} lede={report.ownOnly ? t("subtitleOwn") : t("subtitle")} />

      <section className="panel">
        <nav className="flex items-center justify-between gap-3 border-b border-line px-2 py-2" aria-label={t("title")}>
          <Link
            href={monthHref(shiftMonth(month, -1))}
            className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-wash hover:text-ink"
            aria-label={t("previous")}
          >
            <Icon name="back" />
          </Link>
          <h2 className="font-semibold">{formatMonth(month)}</h2>
          {month < thisMonth ? (
            <Link
              href={monthHref(shiftMonth(month, 1))}
              className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-wash hover:text-ink"
              aria-label={t("next")}
            >
              <Icon name="chevron" />
            </Link>
          ) : (
            <span className="size-10" />
          )}
        </nav>
        <div className="space-y-4 px-[1.125rem] py-5">
          <div>
            <p className="text-sm text-muted">{t("total")}</p>
            <p className="num text-4xl font-bold leading-tight tracking-tight">{money(report.total)}</p>
          </div>
          <dl className="flex gap-8 text-sm">
            <div>
              <dt className="text-muted">{t("visits")}</dt>
              <dd className="num text-lg font-semibold">{report.visits}</dd>
            </div>
            <div>
              <dt className="text-muted">{t("average")}</dt>
              <dd className="num text-lg font-semibold">{report.visits ? money(report.average) : "–"}</dd>
            </div>
          </dl>
        </div>
      </section>

      {report.visits === 0 ? (
        <p className="panel panel-pad text-muted">{t("empty", { month: formatMonth(month) })}</p>
      ) : (
        <>
          <Breakdown
            title={t("byMethod")}
            lines={report.byMethod}
            label={(line) => methodLabel(line.key)}
            currency={report.currency}
            total={report.total}
          />
          <Breakdown
            title={t("byService")}
            lines={report.byService}
            label={(line) => line.label}
            currency={report.currency}
            total={report.total}
          />
          {report.byProfessional.length > 1 ? (
            <Breakdown
              title={t("byProfessional")}
              lines={report.byProfessional}
              label={(line) => line.label || t("unassigned")}
              currency={report.currency}
              total={report.total}
            />
          ) : null}

          <section className="space-y-2">
            <h2 className="heading px-1">{t("visitsTitle")}</h2>
            <ul className="panel rows">
              {report.entries.map((entry) => (
                <li key={entry.bookingId} className="flex items-start justify-between gap-3 px-[1.125rem] py-3">
                  <span className="min-w-0 space-y-0.5">
                    <span className="block font-semibold">{entry.serviceName}</span>
                    <span className="block text-sm text-muted">
                      {formatDateTime(entry.startsAt, business.timeZone)}
                      {entry.professionalName && !report.ownOnly ? `, ${entry.professionalName}` : ""}
                    </span>
                    {entry.customerName ? <span className="block text-sm">{entry.customerName}</span> : null}
                  </span>
                  <span className="flex-none text-right">
                    <span className="block font-semibold tabular-nums">{money(entry.amountPaid)}</span>
                    <span className="block text-sm text-muted">{methodLabel(entry.paymentMethod)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

export default function IncomePage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">…</p>}>
      <Income params={params} searchParams={searchParams} />
    </Suspense>
  );
}
