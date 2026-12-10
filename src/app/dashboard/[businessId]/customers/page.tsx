import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatDate } from "@/lib/time";
import { listCustomers } from "@/modules/customers/records";
import { grantFor } from "@/modules/identity/permissions";
import { Icon } from "@/app/icons";
import { currentScope } from "../current-scope";
import { PageHeader } from "../page-header";

/** Enough to scroll on a phone; searching finds the rest. */
const SHOWN = 100;

async function Customers({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const [{ businessId }, { q = "" }] = await Promise.all([params, searchParams]);
  const { scope } = await currentScope(businessId);
  const t = await getTranslations("customers");
  const query = q.slice(0, 100);
  const [business, all] = await Promise.all([scope.business(), listCustomers(scope, query)]);
  const ownOnly = grantFor(scope.actor.role, "customers.view") === "own";
  const shown = all.slice(0, SHOWN);

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} lede={ownOnly ? t("subtitleOwn") : t("subtitle")} />

      <form className="flex gap-2" role="search">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t("search")}</span>
          <input
            name="q"
            type="search"
            defaultValue={query}
            placeholder={t("search")}
            maxLength={100}
            className="field-input border-line"
          />
        </label>
        <button type="submit" className="btn btn-quiet flex-none">
          {t("searchButton")}
        </button>
      </form>

      {all.length === 0 ? (
        <div className="panel panel-pad text-muted">
          {query ? t("noMatch", { query }) : ownOnly ? t("emptyOwn") : t("empty")}
        </div>
      ) : (
        <section className="space-y-2">
          <p className="flex justify-between px-1 text-sm text-muted">
            <span>{t("count", { count: all.length })}</span>
            {query ? (
              <Link href={`/dashboard/${businessId}/customers`} className="font-semibold text-primary">
                {t("clear")}
              </Link>
            ) : null}
          </p>
          <ul className="panel rows">
            {shown.map((customer) => (
              <li key={customer.id}>
                <Link href={`/dashboard/${businessId}/customers/${customer.id}`} className="row items-start">
                  <span
                    aria-hidden="true"
                    className="flex size-10 flex-none items-center justify-center rounded-full bg-primary-tint font-display text-lg text-primary-dark"
                  >
                    {[...customer.name][0]?.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="block truncate font-semibold">{customer.name}</span>
                    <span className="num block text-sm text-muted">{formatPhone(customer.phone)}</span>
                    <span className="block text-sm text-muted">
                      {t("visits", { count: customer.visitCount })}
                      {customer.lastVisitAt
                        ? `, ${t("lastVisit", { date: formatDate(customer.lastVisitAt, business.timeZone) })}`
                        : ""}
                    </span>
                    {customer.allergies || customer.noShowCount > 0 ? (
                      <span className="flex flex-wrap gap-1.5 pt-1">
                        {customer.allergies ? <span className="badge badge-bad">{t("allergyFlag")}</span> : null}
                        {customer.noShowCount > 0 ? (
                          <span className="badge badge-wait">{t("noShows", { count: customer.noShowCount })}</span>
                        ) : null}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex flex-none items-center gap-2">
                    {customer.totalSpent > 0 ? (
                      <span className="num text-sm font-semibold">
                        {formatMoney({ amount: customer.totalSpent, currency: "ETB" })}
                      </span>
                    ) : null}
                    <Icon name="chevron" className="text-faint" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function CustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">…</p>}>
      <Customers params={params} searchParams={searchParams} />
    </Suspense>
  );
}
