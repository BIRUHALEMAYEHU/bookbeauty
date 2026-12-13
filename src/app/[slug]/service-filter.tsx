"use client";

import Link from "next/link";
import { useState } from "react";

export type ServiceRow = {
  id: string;
  href: string;
  name: string;
  group: string | null;
  meta: string;
  description: string | null;
  price: string | null;
};

/** The service rows, with a row of pills to show one group at a time. */
export function ServiceFilter({
  rows,
  groups,
  allLabel,
  bookLabel,
}: {
  rows: ServiceRow[];
  /** Empty when there is nothing to filter by. */
  groups: string[];
  allLabel: string;
  bookLabel: string;
}) {
  const [group, setGroup] = useState<string | null>(null);
  const shown = group ? rows.filter((row) => row.group === group) : rows;

  return (
    <div>
      {groups.length > 0 ? (
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-2 pt-1">
          {[null, ...groups].map((value) => (
            <button
              key={value ?? ""}
              type="button"
              onClick={() => setGroup(value)}
              aria-pressed={group === value}
              aria-current={group === value ? "true" : undefined}
              className="pill"
            >
              {value ?? allLabel}
            </button>
          ))}
        </div>
      ) : null}
      <ul className="rows">
        {shown.map((row) => (
          <li key={row.id}>
            <Link href={row.href} className="group flex items-center gap-3 py-4">
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="block text-[0.9375rem] font-semibold">{row.name}</span>
                <span className="block text-sm text-muted">{row.meta}</span>
                {row.description ? (
                  <span className="block whitespace-pre-line pt-1 text-sm text-muted">{row.description}</span>
                ) : null}
              </span>
              <span className="flex flex-none items-center gap-3">
                {row.price ? <span className="num text-[0.9375rem] font-semibold">{row.price}</span> : null}
                <span className="btn btn-primary btn-small group-hover:bg-primary-dark">{bookLabel}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
