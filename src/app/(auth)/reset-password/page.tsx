import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { isEmailTokenUsable } from "@/modules/identity/email-tokens";
import { ResetPasswordForm } from "./reset-password-form";

// Reads the token from the address at request time (Cache Components).
export const instant = false;

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const t = await getTranslations("auth");
  const { token = "" } = await searchParams;
  const usable = await isEmailTokenUsable(token, "reset_password");

  return (
    <main className="auth-card">
      <div className="space-y-1">
        <h1 className="title">{t("resetTitle")}</h1>
        {usable ? <p className="text-sm text-muted">{t("resetSubtitle")}</p> : null}
      </div>
      {usable ? (
        <ResetPasswordForm token={token} />
      ) : (
        <div className="space-y-4">
          <p className="notice notice-bad text-sm" role="alert">
            {t("errors.link_invalid")}
          </p>
          <p className="text-center text-sm">
            <Link href="/forgot-password" className="link">
              {t("requestNewLink")}
            </Link>
          </p>
        </div>
      )}
    </main>
  );
}
