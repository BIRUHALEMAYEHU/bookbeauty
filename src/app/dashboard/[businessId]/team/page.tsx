import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { appUrl } from "@/env";
import { formatDate } from "@/lib/time";
import { listPendingInvitations, staffSeats } from "@/modules/businesses/invitations";
import { createInvitationAction, revokeInvitationAction } from "@/modules/businesses/team-actions";
import { currentScope } from "../current-scope";

const NOTICES = ["team_full", "forbidden", "not_a_salon", "not_found"] as const;

async function Team({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ invite?: string; notice?: string }>;
}) {
  const [{ businessId }, { invite, notice }] = await Promise.all([params, searchParams]);
  const { scope } = await currentScope(businessId);
  if (!scope.can("staff.manage")) notFound();

  const [t, tRoles, business, members] = await Promise.all([
    getTranslations("team"),
    getTranslations("roles"),
    scope.business(),
    scope.members(),
  ]);
  const salon = business.kind === "salon";
  const [pending, seats] = await Promise.all([
    listPendingInvitations(scope),
    staffSeats(scope, members),
  ]);
  const link = invite && /^[0-9a-f]{64}$/.test(invite) ? appUrl(`/join/${invite}`) : null;
  const shownNotice = NOTICES.find((value) => value === notice);

  return (
    <div className="max-w-xl space-y-8">
      <div className="space-y-1">
        <h1 className="title">{t("title")}</h1>
        <p className="text-sm text-muted">{t("subtitle")}</p>
      </div>

      {shownNotice ? (
        <p className="rounded-md bg-warning-tint px-3 py-2 text-sm" role="status">
          {t(`notices.${shownNotice}`)}
        </p>
      ) : null}

      {link ? (
        <section className="space-y-3 rounded-md bg-primary-tint p-4">
          <h2 className="title-sm">{t("linkTitle")}</h2>
          <p className="break-all rounded-md bg-white px-3 py-2.5 font-semibold">{link}</p>
          <p className="text-sm">{t("linkHint")}</p>
          <a
            href={`https://t.me/share/url?url=${encodeURIComponent(link)}`}
            className="btn btn-primary btn-small"
            target="_blank"
            rel="noreferrer"
          >
            {t("shareTelegram")}
          </a>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="title-sm">{t("membersTitle")}</h2>
        <ul className="divide-y divide-line border-y border-line">
          {members.map((member) => (
            <li key={member.membershipId} className="flex items-baseline justify-between gap-3 py-3">
              <span className="font-semibold">{member.displayName}</span>
              <span className="text-sm text-muted">{tRoles(member.role)}</span>
            </li>
          ))}
        </ul>
        {salon && seats.limit !== null ? (
          <p className="text-sm text-muted">{t("seats", { used: seats.used, limit: seats.limit })}</p>
        ) : null}
      </section>

      {salon ? (
        <section className="space-y-3">
          <form action={createInvitationAction.bind(null, businessId)}>
            <button type="submit" disabled={seats.full} className="btn btn-primary">
              {t("invite")}
            </button>
          </form>
          <p className="text-sm text-muted">{seats.full ? t("notices.team_full") : t("inviteHint")}</p>

          {pending.length > 0 ? (
            <div className="space-y-2 pt-2">
              <h2 className="title-sm">{t("pendingTitle")}</h2>
              <ul className="divide-y divide-line border-y border-line">
                {pending.map((invitation) => (
                  <li key={invitation.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="text-sm text-muted">
                      {t("pendingItem", {
                        created: formatDate(invitation.createdAt, business.timeZone),
                        expires: formatDate(invitation.expiresAt, business.timeZone),
                      })}
                    </span>
                    <form action={revokeInvitationAction.bind(null, businessId, invitation.id)}>
                      <button type="submit" className="btn btn-quiet btn-small">
                        {t("revoke")}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : (
        <p className="text-sm text-muted">{t("soloNote")}</p>
      )}
    </div>
  );
}

export default function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ invite?: string; notice?: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">…</p>}>
      <Team params={params} searchParams={searchParams} />
    </Suspense>
  );
}
