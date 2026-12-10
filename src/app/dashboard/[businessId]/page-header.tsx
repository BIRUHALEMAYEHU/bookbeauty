import Link from "next/link";
import { Icon, type IconName } from "@/app/icons";

/**
 * How every working screen opens: what it is, one line on what it is for,
 * and at most one main action. A back link when the screen is a step down.
 */
export function PageHeader({
  title,
  lede,
  back,
  action,
}: {
  title: string;
  lede?: string;
  back?: { href: string; label: string };
  action?: { href: string; label: string; icon?: IconName };
}) {
  return (
    <header className="space-y-3">
      {back ? (
        <Link href={back.href} className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
          <Icon name="back" width={18} height={18} />
          {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="title">{title}</h1>
          {lede ? <p className="lede">{lede}</p> : null}
        </div>
        {action ? (
          <Link href={action.href} className="btn btn-primary">
            <Icon name={action.icon ?? "plus"} width={18} height={18} />
            {action.label}
          </Link>
        ) : null}
      </div>
    </header>
  );
}
