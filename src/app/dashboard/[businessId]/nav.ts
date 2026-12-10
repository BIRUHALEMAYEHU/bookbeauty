import "server-only";
import { getTranslations } from "next-intl/server";
import type { NavGroup, NavItem } from "./app-nav";
import { currentScope } from "./current-scope";

/**
 * What this person may open in this business, in the order an owner reaches
 * for it. Screens they may not use are left out, not shown greyed.
 */
export async function navigation(businessId: string) {
  const { scope } = await currentScope(businessId);
  const t = await getTranslations("dashboard.nav");
  // A solo practice has no team to manage; the screen would only say so.
  const salon = (await scope.business()).kind === "salon";
  const base = `/dashboard/${businessId}`;

  const today: NavItem = { href: base, label: t("today"), icon: "today", exact: true };
  const bookings: NavItem = { href: `${base}/bookings`, label: t("bookings"), icon: "calendar" };
  const customers: NavItem | null = scope.can("customers.view")
    ? { href: `${base}/customers`, label: t("customers"), icon: "people" }
    : null;
  const income: NavItem | null = scope.can("revenue.view")
    ? { href: `${base}/income`, label: t("income"), icon: "income" }
    : null;
  const business: NavItem[] = [
    { href: `${base}/services`, label: t("services"), icon: "scissors" },
    { href: `${base}/hours`, label: t("hours"), icon: "clock" },
    ...(salon && scope.can("staff.manage")
      ? [{ href: `${base}/team`, label: t("team"), icon: "team" as const }]
      : []),
    ...(scope.can("settings.manage")
      ? [{ href: `${base}/page-settings`, label: t("page"), icon: "page" as const }]
      : []),
  ];
  const records: NavItem[] = [
    ...(income ? [income] : []),
    ...(scope.can("activity_log.view")
      ? [{ href: `${base}/activity`, label: t("activity"), icon: "history" as const }]
      : []),
  ];

  /** The computer's sidebar: everything. */
  const groups: NavGroup[] = [
    { label: null, items: [today, bookings, ...(customers ? [customers] : [])] },
    { label: t("groupBusiness"), items: business },
    ...(records.length ? [{ label: t("groupRecords"), items: records }] : []),
  ];
  /** The phone's four tabs; the rest is under More. */
  const tabs: NavItem[] = [
    today,
    bookings,
    customers ?? business[0]!,
    { href: `${base}/more`, label: t("more"), icon: "more" },
  ];
  /** What the More screen lists: everything not already a tab. */
  const tabHrefs = new Set(tabs.map((tab) => tab.href));
  const moreGroups = groups
    .map((group) => ({ ...group, items: group.items.filter((item) => !tabHrefs.has(item.href)) }))
    .filter((group) => group.items.length > 0);

  return { groups, tabs, moreGroups, label: t("label") };
}
