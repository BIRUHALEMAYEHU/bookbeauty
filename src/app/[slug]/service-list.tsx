import { getTranslations } from "next-intl/server";
import { formatDuration } from "@/lib/duration";
import { formatMoney } from "@/lib/money";
import type { PublicService } from "@/modules/public/pages";
import { ServiceFilter, type ServiceRow } from "./service-filter";

/**
 * What can be booked, with its length and price, before the customer commits
 * to anything (Section 8.2). The whole row is the button: one tap to book.
 * When services are sorted into two or more groups, pills above filter them.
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

  const rows: ServiceRow[] = services.map((service) => {
    const money = (amount: number) => formatMoney({ amount, currency: service.currency });
    const homeOnly = service.priceStudio === null;
    const price = homeOnly ? service.priceClientPlace : service.priceStudio;
    return {
      id: service.id,
      href: `${bookPath}/${service.id}`,
      name: service.name,
      group: service.groupName,
      meta:
        formatDuration(service.durationMinutes, tCommon) +
        (homeOnly
          ? `, ${t("homeVisitOnly").toLowerCase()}`
          : service.priceClientPlace !== null
            ? `, ${t("homeVisitAlso", { price: money(service.priceClientPlace) })}`
            : ""),
      description: service.description,
      price: price !== null ? money(price) : null,
    };
  });
  const groups = [...new Set(rows.map((row) => row.group).filter((group): group is string => !!group))];

  return (
    <ServiceFilter
      rows={rows}
      groups={groups.length > 1 ? groups : []}
      allLabel={t("allServices")}
      bookLabel={t("book")}
    />
  );
}
