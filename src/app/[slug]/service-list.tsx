import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { formatDuration } from "@/lib/duration";
import { formatMoney } from "@/lib/money";
import type { PublicService } from "@/modules/public/pages";

/**
 * What can be booked, with its length and price, before the customer commits
 * to anything (Section 8.2). The whole row is the button: one tap to book.
 */
export async function ServiceList({
  services,
  bookPath,
}: {
  services: PublicService[];
  /** Where booking starts for this place, for example "/beauty-lounge/book". */
  bookPath: string;
}) {
  const t = await getTranslations("public");
  const tCommon = await getTranslations("common");

  return (
    <ul className="rows">
      {services.map((service) => {
        const money = (amount: number) => formatMoney({ amount, currency: service.currency });
        const homeOnly = service.priceStudio === null;
        const price = homeOnly ? service.priceClientPlace : service.priceStudio;
        return (
          <li key={service.id}>
            <Link href={`${bookPath}/${service.id}`} className="group flex items-center gap-3 py-4">
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="block text-[0.9375rem] font-semibold">{service.name}</span>
                <span className="block text-sm text-muted">
                  {formatDuration(service.durationMinutes, tCommon)}
                  {homeOnly
                    ? `, ${t("homeVisitOnly").toLowerCase()}`
                    : service.priceClientPlace !== null
                      ? `, ${t("homeVisitAlso", { price: money(service.priceClientPlace) })}`
                      : ""}
                </span>
                {service.description ? (
                  <span className="block whitespace-pre-line pt-1 text-sm text-muted">{service.description}</span>
                ) : null}
              </span>
              <span className="flex flex-none items-center gap-3">
                {price !== null ? <span className="num text-[0.9375rem] font-semibold">{money(price)}</span> : null}
                <span className="btn btn-primary btn-small group-hover:bg-primary-dark">{t("book")}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
