"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/app/icons";

/** `exact`: current only on its own address, not on the screens below it (the home screen). */
export type NavItem = { href: string; label: string; icon: IconName; exact?: boolean };
export type NavGroup = { label: string | null; items: NavItem[] };

/** The longest matching address wins, so a section stays current on its own sub-screens. */
function useCurrent(items: NavItem[]) {
  const pathname = usePathname();
  return items
    .filter((item) => pathname === item.href || (!item.exact && pathname.startsWith(`${item.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/**
 * Four tabs along the bottom of a phone, in reach of the thumb. A screen
 * reached from More (services, hours…) keeps More lit, so she knows where she is.
 */
export function TabBar({ items, label }: { items: NavItem[]; label: string }) {
  const current = useCurrent(items) ?? items.at(-1)?.href;
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pt-1 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
        {items.map((item) => {
          const active = item.href === current;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[0.6875rem] ${
                  active ? "font-semibold text-primary" : "font-medium text-muted"
                }`}
              >
                <Icon name={item.icon} width={22} height={22} strokeWidth={active ? 2 : 1.8} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Every section, grouped, down the left side of a computer screen. */
export function SideNav({ groups, label }: { groups: NavGroup[]; label: string }) {
  const current = useCurrent(groups.flatMap((group) => group.items));
  return (
    <nav aria-label={label} className="space-y-6">
      {groups.map((group, index) => (
        <div key={group.label ?? index} className="space-y-1">
          {group.label ? <p className="px-3 pb-1 text-xs font-semibold text-faint">{group.label}</p> : null}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = item.href === current;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[0.9375rem] font-medium ${
                      active ? "bg-primary-tint text-primary-dark" : "text-ink hover:bg-wash"
                    }`}
                  >
                    <Icon name={item.icon} className={active ? "text-primary" : "text-muted"} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
