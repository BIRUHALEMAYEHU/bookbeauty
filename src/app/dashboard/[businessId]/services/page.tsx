import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/app/icons";
import { formatDuration } from "@/lib/duration";
import { formatMoney } from "@/lib/money";
import { moveServiceAction, restoreServiceAction } from "@/modules/catalog/actions";
import { listServices, type ServiceWithProviders } from "@/modules/catalog/services";
import { currentScope } from "../current-scope";
import { PageHeader } from "../page-header";

async function Services({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { scope } = await currentScope(businessId);
  const t = await getTranslations("services");
  const tCommon = await getTranslations("common");

  const [all, members, business] = await Promise.all([
    listServices(scope, { includeArchived: true }),
    scope.members(),
    scope.business(),
  ]);
  const active = all.filter((service) => service.status === "active");
  const archived = all.filter((service) => service.status === "archived");
  const canEdit = scope.can("services.edit");
  const solo = business.kind === "independent";
  const names = new Map(members.map((member) => [member.membershipId, member.displayName]));

  const prices = (service: ServiceWithProviders) =>
    [
      service.priceStudio === null
        ? null
        : service.locationType === "both"
          ? t("atStudio", {
              price: formatMoney({ amount: service.priceStudio, currency: service.currency }),
            })
          : formatMoney({ amount: service.priceStudio, currency: service.currency }),
      service.priceClientPlace === null
        ? null
        : t("atClientPlace", {
            price: formatMoney({ amount: service.priceClientPlace, currency: service.currency }),
          }),
    ].filter((line): line is string => line !== null);

  return (
    <div className="space-y-8">
      <PageHeader
        title={t("title")}
        lede={t("subtitle")}
        action={canEdit ? { href: `/dashboard/${businessId}/services/new`, label: t("add") } : undefined}
      />

      {active.length === 0 ? (
        <div className="panel panel-pad text-muted">{t("empty")}</div>
      ) : (
        <ol className="panel rows">
          {active.map((service, index) => {
            const doneBy = service.providerMembershipIds
              .map((id) => names.get(id))
              .filter((name): name is string => Boolean(name));
            const details = (
              <>
                <span className="block font-semibold">{service.name}</span>
                <span className="block text-sm text-muted">
                  {formatDuration(service.durationMinutes, tCommon)}
                  {service.bufferMinutes > 0
                    ? `, ${t("bufferAfter", { duration: formatDuration(service.bufferMinutes, tCommon) })}`
                    : ""}
                </span>
                {prices(service).map((line) => (
                  <span key={line} className="num block text-sm font-semibold">
                    {line}
                  </span>
                ))}
                {solo ? null : doneBy.length > 0 ? (
                  <span className="block text-sm text-muted">{t("performedBy", { names: doneBy.join(", ") })}</span>
                ) : (
                  <span className="badge badge-bad mt-1">{t("noProviders")}</span>
                )}
              </>
            );
            return (
              <li key={service.id} className="flex items-stretch">
                {canEdit ? (
                  <Link
                    href={`/dashboard/${businessId}/services/${service.id}`}
                    className="row min-w-0 flex-1 items-start"
                    aria-label={t("editNamed", { name: service.name })}
                  >
                    <span className="min-w-0 flex-1 space-y-0.5">{details}</span>
                    <Icon name="chevron" className="mt-0.5 flex-none text-faint" />
                  </Link>
                ) : (
                  <div className="row min-w-0 flex-1 items-start">
                    <span className="min-w-0 flex-1 space-y-0.5">{details}</span>
                  </div>
                )}
                {canEdit && active.length > 1 ? (
                  // Moving a service changes its place on the public page.
                  <div className="flex flex-none flex-col justify-center border-l border-line">
                    <form action={moveServiceAction.bind(null, businessId, service.id, "up")} className="flex-1">
                      <button
                        type="submit"
                        disabled={index === 0}
                        aria-label={t("moveUp", { name: service.name })}
                        className="flex h-full w-11 items-center justify-center text-muted hover:text-ink disabled:opacity-25"
                      >
                        <Icon name="chevron" className="-rotate-90" width={18} height={18} />
                      </button>
                    </form>
                    <form action={moveServiceAction.bind(null, businessId, service.id, "down")} className="flex-1">
                      <button
                        type="submit"
                        disabled={index === active.length - 1}
                        aria-label={t("moveDown", { name: service.name })}
                        className="flex h-full w-11 items-center justify-center text-muted hover:text-ink disabled:opacity-25"
                      >
                        <Icon name="chevron" className="rotate-90" width={18} height={18} />
                      </button>
                    </form>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {archived.length > 0 ? (
        <details className="space-y-2">
          <summary className="heading cursor-pointer px-1">{t("archivedTitle", { count: archived.length })}</summary>
          <p className="px-1 text-sm text-muted">{t("archivedHint")}</p>
          <ul className="panel rows">
            {archived.map((service) => (
              <li key={service.id} className="row justify-between">
                <span className="min-w-0 truncate text-muted">{service.name}</span>
                {canEdit ? (
                  <form action={restoreServiceAction.bind(null, businessId, service.id)}>
                    <button type="submit" className="btn btn-quiet btn-small">
                      {t("restore")}
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export default function ServicesPage({ params }: PageProps<"/dashboard/[businessId]/services">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">…</p>}>
      <Services params={params} />
    </Suspense>
  );
}
