import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/app/icons";
import { listHats } from "@/modules/businesses/queries";
import { logoutAction } from "@/modules/identity/actions";
import { currentScope } from "../current-scope";
import { navigation } from "../nav";

async function More({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, scope } = await currentScope(businessId);
  const t = await getTranslations("dashboard");
  const tRoles = await getTranslations("roles");
  const tExport = await getTranslations("dataExport");
  const [nav, hats] = await Promise.all([navigation(businessId), listHats(user.id)]);
  const others = hats.filter((hat) => hat.businessId !== businessId);
  const isOwner = scope.actor.role === "owner";

  return (
    <div className="space-y-8">
      <h1 className="title">{t("nav.more")}</h1>

      {nav.moreGroups.map((group, index) => (
        <section key={group.label ?? index} className="space-y-2">
          {group.label ? <h2 className="heading px-1">{group.label}</h2> : null}
          <div className="panel rows">
            {group.items.map((item) => (
              <Link key={item.href} href={item.href} className="row">
                <Icon name={item.icon} className="text-primary" />
                <span className="flex-1 font-medium">{item.label}</span>
                <Icon name="chevron" className="text-faint" />
              </Link>
            ))}
          </div>
        </section>
      ))}

      {isOwner ? (
        <section className="space-y-2">
          <h2 className="heading px-1">{tExport("title")}</h2>
          <div className="panel rows">
            {(["customers", "bookings", "services"] as const).map((kind) => (
              // A plain link: the browser downloads the file.
              <a key={kind} href={`/dashboard/${businessId}/export/${kind}`} className="row" download>
                <Icon name="download" className="text-primary" />
                <span className="flex-1 font-medium">{tExport(`download.${kind}`)}</span>
              </a>
            ))}
          </div>
          <p className="px-1 text-sm text-muted">{tExport("hint")}</p>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="heading px-1">{t("nav.groupYou")}</h2>
        <div className="panel rows">
          <Link href="/account" className="row">
            <Icon name="user" className="text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{t("account")}</span>
              <span className="block truncate text-sm text-muted">{user.displayName}</span>
            </span>
            <Icon name="chevron" className="text-faint" />
          </Link>
          {others.map((hat) => (
            <Link key={hat.businessId} href={`/dashboard/${hat.businessId}`} className="row">
              <Icon name="switch" className="text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{t("switchTo", { name: hat.name })}</span>
                <span className="block text-sm text-muted">{tRoles(hat.role)}</span>
              </span>
              <Icon name="chevron" className="text-faint" />
            </Link>
          ))}
          <Link href="/onboarding" className="row">
            <Icon name="plus" className="text-primary" />
            <span className="flex-1 font-medium">{t("addHat")}</span>
            <Icon name="chevron" className="text-faint" />
          </Link>
          <form action={logoutAction}>
            <button type="submit" className="row text-muted">
              <Icon name="logout" />
              <span className="flex-1 font-medium">{t("logout")}</span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}

export default function MorePage({ params }: PageProps<"/dashboard/[businessId]/more">) {
  return (
    <Suspense fallback={null}>
      <More params={params} />
    </Suspense>
  );
}
