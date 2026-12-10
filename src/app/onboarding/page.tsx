import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Icon } from "@/app/icons";
import { getIndependentPractice, listHats } from "@/modules/businesses/queries";
import { getSessionUser } from "@/modules/identity/session";

export const instant = false;

async function OnboardingBody() {
  const t = await getTranslations("onboarding");
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [hats, practice] = await Promise.all([
    listHats(user.id),
    getIndependentPractice(user.id),
  ]);
  const adding = hats.length > 0;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="title">
          {adding ? t("addAnotherTitle") : t("title")}
        </h1>
        <p className="text-sm text-muted">
          {adding ? t("addAnotherSubtitle") : t("subtitle")}
        </p>
      </div>

      <ul className="panel rows">
        <li>
          {practice ? (
            <div className="row items-start text-muted">
              <Icon name="user" className="mt-0.5 flex-none" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t("independentTitle")}</span>
                <span className="mt-0.5 block text-sm">
                  {t("independentExists")}{" "}
                  <Link href={`/dashboard/${practice.id}`} className="link">
                    {t("independentOpen")}
                  </Link>
                </span>
              </span>
            </div>
          ) : (
            <Link href="/onboarding/independent" className="row items-start">
              <Icon name="user" className="mt-0.5 flex-none text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t("independentTitle")}</span>
                <span className="mt-0.5 block text-sm text-muted">{t("independentBody")}</span>
              </span>
              <Icon name="chevron" className="mt-0.5 flex-none text-faint" />
            </Link>
          )}
        </li>
        <li>
          <Link href="/onboarding/salon" className="row items-start">
            <Icon name="scissors" className="mt-0.5 flex-none text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t("salonTitle")}</span>
              <span className="mt-0.5 block text-sm text-muted">{t("salonBody")}</span>
            </span>
            <Icon name="chevron" className="mt-0.5 flex-none text-faint" />
          </Link>
        </li>
        <li>
          <Link href="/onboarding/employee" className="row items-start">
            <Icon name="team" className="mt-0.5 flex-none text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t("employeeTitle")}</span>
              <span className="mt-0.5 block text-sm text-muted">{t("employeeBody")}</span>
            </span>
            <Icon name="chevron" className="mt-0.5 flex-none text-faint" />
          </Link>
        </li>
      </ul>

      {adding ? (
        <p className="text-center text-sm">
          <Link href="/dashboard" className="link">
            {t("backToDashboard")}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <main className="auth-card">
      <Suspense fallback={<p className="text-sm text-muted">…</p>}>
        <OnboardingBody />
      </Suspense>
    </main>
  );
}
