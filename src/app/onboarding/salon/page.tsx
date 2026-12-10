import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/modules/identity/session";
import { SalonForm } from "./salon-form";

export const instant = false;

async function SalonBody() {
  const t = await getTranslations("onboarding");
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h1 className="title">{t("salonTitle")}</h1>
        <p className="text-sm text-muted">{t("salonFormSubtitle")}</p>
      </div>
      <SalonForm />
    </div>
  );
}

export default function SalonOnboardingPage() {
  return (
    <main className="auth-card">
      <Suspense fallback={<p className="text-sm text-muted">…</p>}>
        <SalonBody />
      </Suspense>
    </main>
  );
}
