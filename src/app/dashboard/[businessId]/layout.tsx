import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/app/icons";
import { Monogram } from "@/app/monogram";
import { listHats } from "@/modules/businesses/queries";
import { businessLogoUrl } from "@/modules/media/photos";
import { logoutAction } from "@/modules/identity/actions";
import { SideNav, TabBar } from "./app-nav";
import { currentScope } from "./current-scope";
import { navigation } from "./nav";

async function Sidebar({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, scope } = await currentScope(businessId);
  const t = await getTranslations("dashboard");
  const tRoles = await getTranslations("roles");
  const [business, hats, nav, logo] = await Promise.all([
    scope.business(),
    listHats(user.id),
    navigation(businessId),
    businessLogoUrl(scope),
  ]);
  const others = hats.filter((hat) => hat.businessId !== businessId);

  return (
    <aside className="sticky top-0 hidden h-dvh w-72 flex-none border-r border-line bg-white lg:flex">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto px-4 py-6">
        <details className="group relative mb-8">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-2 py-2 hover:bg-wash">
            <Monogram name={business.name} src={logo} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.9375rem] font-semibold">{business.name}</span>
              <span className="block text-xs text-muted">{tRoles(scope.actor.role)}</span>
            </span>
            <Icon name="switch" className="text-muted" />
          </summary>
          <div className="panel rows absolute inset-x-0 z-10 mt-2 overflow-hidden shadow-lg">
            {others.map((hat) => (
              <Link key={hat.businessId} href={`/dashboard/${hat.businessId}`} className="row">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{hat.name}</span>
                  <span className="block text-xs text-muted">{tRoles(hat.role)}</span>
                </span>
              </Link>
            ))}
            <Link href="/onboarding" className="row text-sm text-muted">
              <Icon name="plus" />
              {t("addHat")}
            </Link>
          </div>
        </details>

        <SideNav groups={nav.groups} label={nav.label} />

        <div className="mt-auto space-y-0.5 border-t border-line pt-4">
          <Link href="/account" className="flex items-center gap-3 rounded-lg px-3 py-2 text-[0.9375rem] hover:bg-wash">
            <Icon name="user" className="text-muted" />
            <span className="min-w-0 truncate">{user.displayName}</span>
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[0.9375rem] text-muted hover:bg-wash"
            >
              <Icon name="logout" />
              {t("logout")}
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}

async function PhoneHeader({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { scope } = await currentScope(businessId);
  const tRoles = await getTranslations("roles");
  const [business, logo] = await Promise.all([scope.business(), businessLogoUrl(scope)]);
  return (
    <header className="lg:hidden">
      <div className="mx-auto flex max-w-3xl items-center gap-2.5 px-5 pb-1 pt-5">
        <Monogram name={business.name} size="sm" src={logo} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] font-semibold leading-tight">{business.name}</p>
          <p className="text-xs text-muted">{tRoles(scope.actor.role)}</p>
        </div>
      </div>
    </header>
  );
}

async function PhoneTabs({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const nav = await navigation(businessId);
  return <TabBar items={nav.tabs} label={nav.label} />;
}

export default function BusinessDashboardLayout({ children, params }: LayoutProps<"/dashboard/[businessId]">) {
  return (
    <div className="app-bg flex flex-1">
      <Suspense fallback={<div className="hidden w-72 border-r border-line bg-white lg:block" />}>
        <Sidebar params={params} />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<div className="h-[4.25rem] lg:hidden" />}>
          <PhoneHeader params={params} />
        </Suspense>
        <main className="pb-tabbar mx-auto w-full max-w-3xl flex-1 px-5 pt-4 lg:px-8 lg:pt-10">{children}</main>
      </div>
      <Suspense fallback={null}>
        <PhoneTabs params={params} />
      </Suspense>
    </div>
  );
}
