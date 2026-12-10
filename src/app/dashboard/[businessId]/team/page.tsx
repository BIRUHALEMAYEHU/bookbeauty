import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { appUrl } from "@/env";
import { formatDate } from "@/lib/time";
import { listPendingInvitations, staffSeats } from "@/modules/businesses/invitations";
import { ClientText } from "@/i18n/client-text";
import {
  createInvitationAction,
  revokeInvitationAction,
  sendInvitationEmailAction,
} from "@/modules/businesses/team-actions";
import { Icon } from "@/app/icons";
import { currentScope } from "../current-scope";
import { PageHeader } from "../page-header";
import { InviteLink } from "./invite-link";

const NOTICES = [
  "team_full",
  "forbidden",
  "not_a_salon",
  "not_found",
  "emailed",
  "email_invalid",
  "rate_limited",
] as const;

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
      <PageHeader title={t("title")} lede={t("subtitle")} />

      {shownNotice ? (
        <p className={`notice ${shownNotice === "emailed" ? "notice-ok" : "notice-wait"}`} role="status">
          {t(`notices.${shownNotice}`)}
        </p>
      ) : null}

      {link && invite ? (
        <section className="panel space-y-4 border-primary/40 p-[1.125rem]">
          <div className="space-y-1">
            <h2 className="title-sm">{t("linkTitle")}</h2>
            <p className="text-sm text-muted">{t("linkHint")}</p>
          </div>
          <ClientText sections={["team"]}>
            <InviteLink link={link} businessName={business.name} />
          </ClientText>
          <form
            action={sendInvitationEmailAction.bind(null, businessId, invite)}
            className="space-y-2 border-t border-line pt-4"
          >
            <label className="field">
              <span>{t("emailLabel")}</span>
              <input
                name="email"
                type="email"
                required
                maxLength={200}
                autoComplete="off"
                placeholder={t("emailPlaceholder")}
                className="field-input bg-white"
              />
            </label>
            <button type="submit" className="btn btn-quiet btn-small">
              {t("emailSend")}
            </button>
          </form>
        </section>
      ) : null}

      <section className="space-y-2">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="heading">{t("membersTitle")}</h2>
          {salon && seats.limit !== null ? (
            <span className="text-sm text-muted">{t("seats", { used: seats.used, limit: seats.limit })}</span>
          ) : null}
        </div>
        <ul className="panel rows">
          {members.map((member) => (
            <li key={member.membershipId} className="row">
              <span
                aria-hidden="true"
                className="flex size-9 flex-none items-center justify-center rounded-full bg-primary-tint font-display text-primary-dark"
              >
                {[...member.displayName][0]?.toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{member.displayName}</span>
              <span className="badge badge-off">{tRoles(member.role)}</span>
            </li>
          ))}
        </ul>
      </section>

      {salon ? (
        <section className="space-y-3">
          <form action={createInvitationAction.bind(null, businessId)}>
            <button type="submit" disabled={seats.full} className="btn btn-primary w-full sm:w-auto">
              <Icon name="plus" width={18} height={18} />
              {t("invite")}
            </button>
          </form>
          <p className="px-1 text-sm text-muted">{seats.full ? t("notices.team_full") : t("inviteHint")}</p>

          {pending.length > 0 ? (
            <div className="space-y-2 pt-4">
              <h2 className="heading px-1">{t("pendingTitle")}</h2>
              <ul className="panel rows">
                {pending.map((invitation) => (
                  <li key={invitation.id} className="row justify-between">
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
        <p className="panel panel-pad text-sm text-muted">{t("soloNote")}</p>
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
