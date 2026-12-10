import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Icon } from "@/app/icons";
import { adminUrl, appUrl } from "@/env";
import { hasProfessionalProfile } from "@/modules/businesses/join";
import { createCalendarFeedAction, revokeCalendarFeedAction } from "@/modules/calendar/actions";
import { hasCalendarFeed } from "@/modules/calendar/feed";
import { listMembershipsForUser } from "@/modules/businesses/queries";
import { logoutAction, resendVerificationAction } from "@/modules/identity/actions";
import { getSessionUser } from "@/modules/identity/session";
import { isPlatformAdmin } from "@/modules/platform/admins";

export const instant = false;

const NOTICES = [
  "email_verified",
  "verification_sent",
  "verification_rate_limited",
  "link_invalid",
  "password_reset",
] as const;
type Notice = (typeof NOTICES)[number];

function asNotice(value: string | undefined): Notice | null {
  return NOTICES.find((notice) => notice === value) ?? null;
}

async function AccountBody({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; feed?: string }>;
}) {
  const t = await getTranslations("account");
  const tRoles = await getTranslations("roles");
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const memberships = await listMembershipsForUser(user.id);
  const admin = await isPlatformAdmin(user.id);
  const params = await searchParams;
  const notice = asNotice(params.notice);
  // Only someone who serves customers has appointments to put in a calendar.
  const professional = await hasProfessionalProfile(user.id);
  const feedOn = professional && (await hasCalendarFeed(user.id));
  // A new link is shown once, straight after it is made: only its hash is kept.
  const newFeed =
    params.feed && /^[0-9a-f]{64}$/.test(params.feed) ? appUrl(`/api/calendar/${params.feed}.ics`) : null;
  const tCalendar = await getTranslations("calendarFeed");
  const needsVerification = Boolean(user.email && !user.emailVerifiedAt);

  return (
    <div className="space-y-8">
      {notice ? (
        <p
          className={`notice ${notice === "link_invalid" || notice === "verification_rate_limited" ? "notice-bad" : "notice-ok"}`}
          role="status"
        >
          {t(`notices.${notice}`)}
        </p>
      ) : null}

      <header className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="flex size-14 flex-none items-center justify-center rounded-full bg-primary font-display text-2xl text-white ring-2 ring-thread-gold ring-offset-[3px] ring-offset-wash"
        >
          {[...user.displayName][0]?.toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="title truncate">{user.displayName}</h1>
          <p className="truncate text-sm text-muted">{user.email ?? t("noEmail")}</p>
        </div>
      </header>

      {needsVerification ? (
        <section className="notice notice-wait space-y-1.5">
          <h2 className="font-semibold">{t("verifyEmailTitle")}</h2>
          <p>{t("verifyEmailBody", { email: user.email! })}</p>
          <form action={resendVerificationAction}>
            <button type="submit" className="font-semibold underline underline-offset-2">
              {t("verifyEmailResend")}
            </button>
          </form>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="heading px-1">{t("businesses")}</h2>
        {memberships.length === 0 ? (
          <div className="panel panel-pad space-y-3">
            <p className="text-sm text-muted">{t("noBusinesses")}</p>
            <Link href="/onboarding" className="btn btn-primary">
              {t("startOnboarding")}
            </Link>
          </div>
        ) : (
          <ul className="panel rows">
            {memberships.map(({ membership, business }) => (
              <li key={membership.id}>
                <Link href={`/dashboard/${business.id}`} className="row">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{business.name}</span>
                    <span className="block text-sm text-muted">
                      {business.kind === "independent" ? t("kindIndependent") : t("kindSalon")},{" "}
                      {tRoles(membership.role).toLowerCase()}
                    </span>
                  </span>
                  <span className="flex flex-none items-center gap-1 text-sm font-semibold text-primary">
                    {t("openDashboard")}
                    <Icon name="chevron" width={18} height={18} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {professional ? (
        <section className="space-y-2">
          <div className="px-1">
            <h2 className="heading">{tCalendar("title")}</h2>
            <p className="text-sm text-muted">{tCalendar("hint")}</p>
          </div>
          <div className="panel panel-pad space-y-4">
            {newFeed ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold">{tCalendar("newLink")}</p>
                <p className="break-all rounded-[var(--radius-md)] bg-wash px-3 py-2.5 text-sm">{newFeed}</p>
                <p className="text-sm text-muted">{tCalendar("shownOnce")}</p>
                <a href={newFeed.replace(/^https?:/, "webcal:")} className="btn btn-primary btn-small">
                  <Icon name="calendar" width={18} height={18} />
                  {tCalendar("addApple")}
                </a>
                <p className="text-sm text-muted">{tCalendar("google")}</p>
              </div>
            ) : feedOn ? (
              <p className="flex items-center gap-2 text-sm">
                <span className="badge badge-ok">{tCalendar("onBadge")}</span>
                {tCalendar("on")}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <form action={createCalendarFeedAction}>
                <button type="submit" className={feedOn || newFeed ? "btn btn-quiet btn-small" : "btn btn-primary btn-small"}>
                  {feedOn || newFeed ? tCalendar("replace") : tCalendar("create")}
                </button>
              </form>
              {feedOn || newFeed ? (
                <form action={revokeCalendarFeedAction}>
                  <button type="submit" className="btn btn-danger btn-small">
                    {tCalendar("turnOff")}
                  </button>
                </form>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      <div className="panel rows">
        {admin ? (
          <a href={adminUrl("/admin")} className="row font-medium">
            <Icon name="history" className="text-primary" />
            <span className="flex-1">{t("adminLink")}</span>
            <Icon name="chevron" className="text-faint" />
          </a>
        ) : null}
        <form action={logoutAction}>
          <button type="submit" className="row font-medium text-muted">
            <Icon name="logout" />
            <span className="flex-1">{t("logout")}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; feed?: string }>;
}) {
  return (
    <div className="app-bg flex flex-1 flex-col">
      <div className="band" aria-hidden="true" />
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-16 pt-8">
        <Suspense fallback={null}>
          <AccountBody searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
