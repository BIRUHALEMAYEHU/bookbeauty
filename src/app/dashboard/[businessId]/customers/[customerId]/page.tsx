import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatDate, formatDateTime } from "@/lib/time";
import {
  addNoteAction,
  deleteNoteAction,
  splitCustomerAction,
  updateCustomerAction,
} from "@/modules/customers/actions";
import { PAYMENT_METHODS } from "@/modules/booking/manage";
import { getCustomer, type HistoryEntry } from "@/modules/customers/records";
import { Icon } from "@/app/icons";
import { currentScope } from "../../current-scope";

const NOTICES = [
  "saved",
  "split",
  "forbidden",
  "not_found",
  "invalid_input",
  "phone_invalid",
  "nothing_to_split",
] as const;

async function Customer({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; customerId: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  const [{ businessId, customerId }, { notice }] = await Promise.all([params, searchParams]);
  const { scope, user } = await currentScope(businessId);
  const detail = await getCustomer(scope, customerId);
  if (!detail) notFound();

  const [t, tBookings, business] = await Promise.all([
    getTranslations("customers"),
    getTranslations("bookings"),
    scope.business(),
  ]);
  const { record, history, notes, canManage } = detail;
  const { timeZone } = business;
  const money = (amount: number) => formatMoney({ amount, currency: "ETB" });
  const shownNotice = NOTICES.find((value) => value === notice);
  const statusLabel = (entry: HistoryEntry) =>
    entry.status === "cancelled" && entry.cancelledBy === "customer"
      ? t("status.cancelledByCustomer")
      : t(`status.${entry.status as Exclude<HistoryEntry["status"], "held" | "expired" | "awaiting_deposit">}`);
  const methodLabel = (method: string | null) =>
    PAYMENT_METHODS.find((value) => value === method)
      ? tBookings(`methods.${method as (typeof PAYMENT_METHODS)[number]}`)
      : (method ?? "");
  // A booking typed under another name is the usual sign of a shared phone.
  const otherNames = history.some(
    (entry) => entry.bookedAsName && entry.bookedAsName.trim().toLowerCase() !== record.name.trim().toLowerCase(),
  );

  return (
    <div className="max-w-xl space-y-8">
      <header className="space-y-5">
        <Link
          href={`/dashboard/${businessId}/customers`}
          className="inline-flex items-center gap-1 text-sm font-semibold text-primary"
        >
          <Icon name="back" width={18} height={18} />
          {t("title")}
        </Link>
        <div className="flex items-center gap-4">
          <span
            aria-hidden="true"
            className="flex size-14 flex-none items-center justify-center rounded-full bg-primary font-display text-2xl text-white"
          >
            {[...record.name][0]?.toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="title truncate">{record.name}</h1>
            {record.email ? <p className="truncate text-sm text-muted">{record.email}</p> : null}
          </div>
        </div>
        <a href={`tel:${record.phone}`} className="btn btn-primary w-full sm:w-auto">
          <Icon name="phone" width={18} height={18} />
          {t("call", { phone: formatPhone(record.phone) })}
        </a>
        <dl className="panel grid grid-cols-3 divide-x divide-line text-center">
          <div className="px-2 py-3">
            <dt className="text-xs text-muted">{t("statVisits")}</dt>
            <dd className="num title-sm mt-0.5">{record.visitCount}</dd>
          </div>
          <div className="px-2 py-3">
            <dt className="text-xs text-muted">{t("statSpent")}</dt>
            <dd className="num title-sm mt-0.5">{money(record.totalSpent)}</dd>
          </div>
          <div className="px-2 py-3">
            <dt className="text-xs text-muted">{t("statLast")}</dt>
            <dd className="num mt-1 text-sm font-semibold">
              {record.lastVisitAt ? formatDate(record.lastVisitAt, timeZone) : t("statNever")}
            </dd>
          </div>
        </dl>
        {record.noShowCount > 0 || record.cancellationCount > 0 ? (
          <p className="flex flex-wrap gap-1.5">
            {record.noShowCount > 0 ? (
              <span className="badge badge-wait">{t("noShows", { count: record.noShowCount })}</span>
            ) : null}
            {record.cancellationCount > 0 ? (
              <span className="badge badge-off">{t("cancellations", { count: record.cancellationCount })}</span>
            ) : null}
          </p>
        ) : null}
      </header>

      {shownNotice ? (
        <p
          className={`notice ${shownNotice === "saved" || shownNotice === "split" ? "notice-ok" : "notice-wait"}`}
          role="status"
        >
          {t(`notices.${shownNotice}`)}
        </p>
      ) : null}

      <section className="space-y-2">
        <h2 className="heading px-1">{t("allergies")}</h2>
        {record.allergies ? (
          <p className="notice notice-bad whitespace-pre-line font-medium">{record.allergies}</p>
        ) : (
          <p className="panel panel-pad text-sm text-muted">{t("allergiesNone")}</p>
        )}
        <p className="px-1 text-xs text-muted">{t("allergiesHint")}</p>
      </section>

      <section className="space-y-2">
        <div className="px-1">
          <h2 className="heading">{t("notesTitle")}</h2>
          <p className="text-sm text-muted">{t("notesHint")}</p>
        </div>
        <div className="panel rows">
          {notes.map((note) => (
            <div key={note.id} className="space-y-1 px-[1.125rem] py-3">
              <p className="whitespace-pre-line">{note.body}</p>
              {/* A div, not a p: a form inside a paragraph is not valid HTML, and
                  the browser's repair makes React redraw the page, losing typed text. */}
              <div className="flex items-center justify-between gap-3 text-xs text-muted">
                <span>{t("noteBy", { name: note.authorName, date: formatDateTime(note.createdAt, timeZone) })}</span>
                {note.authorUserId === user.id ? (
                  <form action={deleteNoteAction.bind(null, businessId, record.id, note.id)}>
                    <button type="submit" className="font-semibold text-danger">
                      {t("deleteNote")}
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
          ))}
          <form action={addNoteAction.bind(null, businessId, record.id)} className="space-y-2 p-[1.125rem]">
            <textarea
              name="body"
              required
              rows={2}
              maxLength={2000}
              placeholder={notes.length === 0 ? t("notesEmpty") : t("notePlaceholder")}
              aria-label={t("addNote")}
              className="field-input"
            />
            <button type="submit" className="btn btn-quiet btn-small">
              {t("addNote")}
            </button>
          </form>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="heading px-1">{t("historyTitle")}</h2>
        {history.length === 0 ? (
          <p className="panel panel-pad text-sm text-muted">{t("historyEmpty")}</p>
        ) : (
          <ul className="panel rows">
            {history.map((entry) => (
              <li key={entry.bookingId} className="space-y-0.5 px-[1.125rem] py-3">
                <p className="flex items-start justify-between gap-3">
                  <span className="font-semibold">{entry.serviceName}</span>
                  <span
                    className={`badge flex-none ${
                      entry.status === "completed"
                        ? "badge-ok"
                        : entry.status === "no_show"
                          ? "badge-wait"
                          : "badge-off"
                    }`}
                  >
                    {statusLabel(entry)}
                  </span>
                </p>
                <p className="num text-sm text-muted">
                  {formatDateTime(entry.startsAt, timeZone)}
                  {entry.professionalName ? `, ${tBookings("with", { name: entry.professionalName })}` : ""}
                </p>
                {entry.amountPaid !== null ? (
                  <p className="num text-sm">
                    {t("paid", { amount: money(entry.amountPaid), method: methodLabel(entry.paymentMethod) })}
                  </p>
                ) : null}
                {entry.bookedAsName && entry.bookedAsName !== record.name ? (
                  <p className="text-sm text-muted">{t("bookedAs", { name: entry.bookedAsName })}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage ? (
        <section>
          <details className="panel group">
            <summary className="row cursor-pointer list-none font-semibold [&::-webkit-details-marker]:hidden">
              <Icon name="user" className="text-primary" />
              <span className="flex-1">{t("editDetails")}</span>
              <Icon name="chevron" className="text-faint transition-transform group-open:rotate-90" />
            </summary>
            <form
              action={updateCustomerAction.bind(null, businessId, record.id)}
              className="space-y-4 border-t border-line p-[1.125rem]"
            >
              <h2 className="sr-only">{t("contactTitle")}</h2>
              <label className="field">
                <span>{t("name")}</span>
                <input name="name" required minLength={2} maxLength={100} defaultValue={record.name} className="field-input" />
              </label>
              <label className="field">
                <span>{t("phone")}</span>
                <input name="phone" type="tel" required maxLength={40} defaultValue={formatPhone(record.phone)} className="field-input" />
              </label>
              <label className="field">
                <span>{t("email")}</span>
                <input name="email" type="email" maxLength={200} defaultValue={record.email ?? ""} className="field-input" />
              </label>
              <label className="field">
                <span>{t("dateOfBirth")}</span>
                <input name="dateOfBirth" type="date" defaultValue={record.dateOfBirth ?? ""} className="field-input" />
              </label>
              <label className="field">
                <span>{t("allergies")}</span>
                <textarea name="allergies" rows={2} maxLength={500} defaultValue={record.allergies ?? ""} className="field-input" />
                <span className="text-xs text-muted">{t("allergiesHint")}</span>
              </label>
              <button type="submit" className="btn btn-primary">
                {t("saveDetails")}
              </button>
            </form>
          </details>
        </section>
      ) : null}

      {canManage && history.length > 1 ? (
        <section>
          <details className="panel group" open={otherNames}>
            <summary className="row cursor-pointer list-none font-semibold [&::-webkit-details-marker]:hidden">
              <Icon name="switch" className="text-primary" />
              <span className="flex-1">{t("splitTitle")}</span>
              <Icon name="chevron" className="text-faint transition-transform group-open:rotate-90" />
            </summary>
            <form
              action={splitCustomerAction.bind(null, businessId, record.id)}
              className="space-y-3 border-t border-line p-[1.125rem]"
            >
              <p className="text-sm text-muted">{t("splitHint")}</p>
              <ul className="space-y-2">
                {history.map((entry) => (
                  <li key={entry.bookingId}>
                    <label className="flex items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        name="bookingIds"
                        value={entry.bookingId}
                        className="mt-1 h-4 w-4 accent-[var(--color-primary)]"
                      />
                      <span>
                        <span className="block font-semibold">
                          {entry.serviceName}, {formatDate(entry.startsAt, timeZone)}
                        </span>
                        {entry.bookedAsName ? (
                          <span className="block text-muted">{t("bookedAs", { name: entry.bookedAsName })}</span>
                        ) : null}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <label className="field">
                <span>{t("splitName")}</span>
                <input name="name" required minLength={2} maxLength={100} className="field-input" />
              </label>
              <button type="submit" className="btn btn-quiet">
                {t("splitButton")}
              </button>
            </form>
          </details>
        </section>
      ) : null}
    </div>
  );
}

export default function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; customerId: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">…</p>}>
      <Customer params={params} searchParams={searchParams} />
    </Suspense>
  );
}
