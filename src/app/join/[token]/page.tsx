import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ClientText } from "@/i18n/client-text";
import {
  existingMembership,
  hasProfessionalProfile,
  viewInvitation,
} from "@/modules/businesses/join";
import { rememberInvitationAction } from "@/modules/businesses/team-actions";
import { getSessionUser } from "@/modules/identity/session";
import { JoinForm } from "./join-form";

// Who is looking, and whether the link still works, change on every visit.
export const instant = false;

// The link is the key to the invitation: keep it out of search results and other sites' logs.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getTranslations("join");
  const invitation = await viewInvitation(token);
  const user = await getSessionUser();

  let body: React.ReactNode;
  if (!invitation) {
    body = (
      <>
        <h1 className="title">{t("invalidTitle")}</h1>
        <p className="text-muted">{t("invalidBody")}</p>
      </>
    );
  } else {
    const business = invitation.businessName;
    const intro = (
      <>
        <h1 className="title">{t("title", { business })}</h1>
        <p className="text-muted">{t("body", { business })}</p>
      </>
    );
    if (!user) {
      body = (
        <>
          {intro}
          <p className="text-sm">{t("loggedOut")}</p>
          <form action={rememberInvitationAction.bind(null, token)} className="flex flex-col gap-3">
            <button type="submit" name="to" value="signup" className="btn btn-primary">
              {t("signup")}
            </button>
            <button type="submit" name="to" value="login" className="btn btn-quiet">
              {t("login")}
            </button>
          </form>
        </>
      );
    } else if (await existingMembership(invitation.businessId, user.id)) {
      body = (
        <>
          {intro}
          <Link href={`/dashboard/${invitation.businessId}`} className="btn btn-primary">
            {t("openDashboard")}
          </Link>
        </>
      );
    } else {
      body = (
        <>
          {intro}
          <ClientText sections={["join"]}>
            <JoinForm token={token} needsProfile={!(await hasProfessionalProfile(user.id))} />
          </ClientText>
        </>
      );
    }
  }

  return (
    <>
      <div className="band" aria-hidden="true" />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6">{body}</main>
    </>
  );
}
