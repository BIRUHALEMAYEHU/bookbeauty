import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { localDateOf } from "@/lib/time";
import { removeClosureAction } from "@/modules/availability/actions";
import {
  getAllWeeklyHours,
  getBookingRules,
  getTravelBuffer,
  listSchedulableMembers,
  listUpcomingClosures,
} from "@/modules/availability/hours";
import { Icon } from "@/app/icons";
import { currentScope } from "../current-scope";
import { PageHeader } from "../page-header";
import { BookingRulesForm, ClosureForm } from "./hours-forms";
import { describePeriod, ruleChoices, weekSummary } from "./wording";

async function Hours({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { scope } = await currentScope(businessId);
  const t = await getTranslations("hours");

  const [business, members, hours, closures, rules] = await Promise.all([
    scope.business(),
    listSchedulableMembers(scope),
    getAllWeeklyHours(scope),
    listUpcomingClosures(scope),
    getBookingRules(scope),
  ]);
  const canManage = scope.can("staff.manage");
  const solo = business.kind === "independent";
  const today = localDateOf(new Date(), business.timeZone);

  const weeks = await Promise.all(
    members.map(async (member) => ({
      member,
      lines: await weekSummary(hours.get(member.membershipId) ?? []),
    })),
  );
  const closureLines = await Promise.all(
    closures.map(async (closure) => ({
      closure,
      when: await describePeriod(closure.startsAt, closure.endsAt, business.timeZone),
    })),
  );

  // In a solo practice her travel time sits with the rules; there is nobody else to set it for.
  const soloMember = solo ? members[0] : undefined;
  const travelMinutes = soloMember ? await getTravelBuffer(scope, soloMember.membershipId) : 0;
  const choices = await ruleChoices({ ...rules, travelBufferMinutes: travelMinutes });

  return (
    <div className="space-y-8">
      <PageHeader title={t("title")} lede={t("subtitle")} />

      <section className="space-y-2">
        {solo ? <h2 className="heading px-1">{t("weekTitle")}</h2> : null}
        {weeks.length === 0 ? (
          <div className="panel panel-pad text-muted">{t("noMembers")}</div>
        ) : (
          <div className="space-y-4">
            {weeks.map(({ member, lines }) => (
              <div key={member.membershipId} className="panel">
                {solo ? null : (
                  <p className="border-b border-line px-[1.125rem] py-3 font-semibold">{member.displayName}</p>
                )}
                {lines.length === 0 ? (
                  <p className="px-[1.125rem] py-4">
                    <span className="badge badge-bad">{t("noHours")}</span>
                  </p>
                ) : (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 px-[1.125rem] py-4 text-[0.9375rem]">
                    {lines.map((line) => (
                      <div key={line.day} className="contents">
                        <dt className="text-muted">{line.day}</dt>
                        <dd className="num">
                          {line.times.map((time) => (
                            <span key={time} className="block">
                              {time}
                            </span>
                          ))}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {canManage ? (
                  <Link
                    href={`/dashboard/${businessId}/hours/${member.membershipId}`}
                    className="row border-t border-line font-semibold text-primary"
                  >
                    <Icon name="clock" />
                    <span className="flex-1">{t("editHours")}</span>
                    <Icon name="chevron" className="text-faint" />
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <div className="px-1">
          <h2 className="heading">{t("closuresTitle")}</h2>
          <p className="text-sm text-muted">{t("closuresHint")}</p>
        </div>
        <div className="panel rows">
          {closureLines.length === 0 ? (
            <p className="row text-sm text-muted">{t("closuresEmpty")}</p>
          ) : (
            closureLines.map(({ closure, when }) => (
              <div key={closure.id} className="row justify-between">
                <div className="min-w-0">
                  <p className="font-semibold">{when}</p>
                  {closure.reason ? <p className="text-sm text-muted">{closure.reason}</p> : null}
                </div>
                {canManage ? (
                  <form action={removeClosureAction.bind(null, businessId, closure.id)}>
                    <button type="submit" className="btn btn-quiet btn-small">
                      {t("remove")}
                    </button>
                  </form>
                ) : null}
              </div>
            ))
          )}
          {canManage ? (
            <details className="group">
              <summary className="row cursor-pointer list-none font-semibold text-primary [&::-webkit-details-marker]:hidden">
                <Icon name="plus" />
                <span className="flex-1">{t("addClosure")}</span>
                <Icon name="chevron" className="text-faint transition-transform group-open:rotate-90" />
              </summary>
              <div className="px-[1.125rem] pb-5">
                <ClosureForm businessId={businessId} today={today} />
              </div>
            </details>
          ) : null}
        </div>
      </section>

      {scope.can("settings.manage") ? (
        <section className="space-y-2">
          <h2 className="heading px-1">{t("rulesTitle")}</h2>
          <div className="panel panel-pad">
          <BookingRulesForm
            businessId={businessId}
            values={rules}
            noticeChoices={choices.notice}
            advanceChoices={choices.advance}
            travel={
              soloMember
                ? {
                    membershipId: soloMember.membershipId,
                    minutes: travelMinutes,
                    choices: choices.travel,
                  }
                : null
            }
          />
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default function HoursPage({ params }: PageProps<"/dashboard/[businessId]/hours">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">…</p>}>
      <Hours params={params} />
    </Suspense>
  );
}
