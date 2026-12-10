import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { localDateOf } from "@/lib/time";
import { removeExceptionAction } from "@/modules/availability/actions";
import {
  getWeeklyHours,
  listSchedulableMembers,
  listUpcomingExceptions,
} from "@/modules/availability/hours";
import { Icon } from "@/app/icons";
import { currentScope } from "../../current-scope";
import { PageHeader } from "../../page-header";
import { ExceptionForm, WeeklyHoursForm } from "../hours-forms";
import { describePeriod, weekdayNames } from "../wording";

async function MemberHours({
  params,
}: {
  params: Promise<{ businessId: string; membershipId: string }>;
}) {
  const { businessId, membershipId } = await params;
  const { scope } = await currentScope(businessId);
  if (!scope.can("staff.manage")) notFound();

  const member = (await listSchedulableMembers(scope)).find(
    (candidate) => candidate.membershipId === membershipId,
  );
  if (!member) notFound();

  const t = await getTranslations("hours");
  const [business, shifts, exceptions, dayNames] = await Promise.all([
    scope.business(),
    getWeeklyHours(scope, membershipId),
    listUpcomingExceptions(scope, membershipId),
    weekdayNames(),
  ]);
  const solo = business.kind === "independent";
  const exceptionLines = await Promise.all(
    exceptions.map(async (exception) => ({
      exception,
      when: await describePeriod(exception.startsAt, exception.endsAt, business.timeZone),
    })),
  );

  return (
    <div className="max-w-xl space-y-8">
      <PageHeader
        title={solo ? t("weekTitle") : t("weekTitleFor", { name: member.displayName })}
        back={{ href: `/dashboard/${businessId}/hours`, label: t("title") }}
      />

      <div className="panel panel-pad">
        <WeeklyHoursForm businessId={businessId} membershipId={membershipId} shifts={shifts} dayNames={dayNames} />
      </div>

      <section className="space-y-2">
        <h2 className="heading px-1">{t("exceptionsTitle")}</h2>
        <div className="panel rows">
          {exceptionLines.length === 0 ? (
            <p className="row text-sm text-muted">{t("exceptionsEmpty")}</p>
          ) : (
            exceptionLines.map(({ exception, when }) => (
              <div key={exception.id} className="row justify-between">
                <div className="min-w-0">
                  <span className={`badge ${exception.kind === "time_off" ? "badge-off" : "badge-ok"}`}>
                    {exception.kind === "time_off" ? t("kindTimeOff") : t("kindExtraHours")}
                  </span>
                  <p className="mt-1 font-semibold">{when}</p>
                  {exception.note ? <p className="text-sm text-muted">{exception.note}</p> : null}
                </div>
                <form action={removeExceptionAction.bind(null, businessId, membershipId, exception.id)}>
                  <button type="submit" className="btn btn-quiet btn-small">
                    {t("remove")}
                  </button>
                </form>
              </div>
            ))
          )}
          <details className="group">
            <summary className="row cursor-pointer list-none font-semibold text-primary [&::-webkit-details-marker]:hidden">
              <Icon name="plus" />
              <span className="flex-1">{t("addException")}</span>
              <Icon name="chevron" className="text-faint transition-transform group-open:rotate-90" />
            </summary>
            <div className="px-[1.125rem] pb-5">
              <ExceptionForm
                businessId={businessId}
                membershipId={membershipId}
                today={localDateOf(new Date(), business.timeZone)}
              />
            </div>
          </details>
        </div>
      </section>
    </div>
  );
}

export default function MemberHoursPage({
  params,
}: PageProps<"/dashboard/[businessId]/hours/[membershipId]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">…</p>}>
      <MemberHours params={params} />
    </Suspense>
  );
}
