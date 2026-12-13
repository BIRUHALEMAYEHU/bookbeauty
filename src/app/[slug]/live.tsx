import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { addDays, formatDate, formatTime, formatTimeOfDay, localDateOf, weekdayName } from "@/lib/time";
import { closedDays, nextFreeTime } from "@/modules/public/live";
import { openState, type Week } from "@/modules/public/opening";
import type { PublicService } from "@/modules/public/pages";

/**
 * The parts of a public page that depend on the clock. The rest of the page
 * is cached; these are worked out on each visit, inside Suspense.
 */

/** "Open today until 7:00 PM", or when it opens next. Nothing when no hours are set. */
export async function OpenNow({ businessId, week, timeZone }: { businessId: string; week: Week; timeZone: string }) {
  await connection();
  const t = await getTranslations("public");
  const now = new Date();
  const state = openState(week, now, timeZone, await closedDays(businessId, timeZone, now));
  if (state.state === "unknown") return null;

  if (state.state === "open") {
    return (
      <p className="flex items-center gap-1.5 text-sm">
        <span className="dot text-success" />
        <span className="font-semibold text-success-ink">{t("openNow")}</span>
        <span className="text-muted">{t("openUntil", { time: formatTimeOfDay(state.until) })}</span>
      </p>
    );
  }
  const time = formatTimeOfDay(state.at);
  const when =
    state.inDays === 0
      ? t("opensToday", { time })
      : state.inDays === 1
        ? t("opensTomorrow", { time })
        : t("opensOn", { day: weekdayName(state.weekday), time });
  return (
    <p className="flex items-center gap-1.5 text-sm">
      <span className="dot text-faint" />
      <span className="font-semibold">{t("closedNow")}</span>
      <span className="text-muted">{when}</span>
    </p>
  );
}

/**
 * A bar along the bottom with the soonest time anyone can come in and a
 * button down to the services. Nothing when there is no free time soon.
 */
export async function NextFreeBar({
  businessId,
  services,
  timeZone,
}: {
  businessId: string;
  services: PublicService[];
  timeZone: string;
}) {
  await connection();
  const now = new Date();
  const next = await nextFreeTime(businessId, services, now);
  if (!next) return null;

  const t = await getTranslations("public");
  const today = localDateOf(now, timeZone);
  const day = localDateOf(next, timeZone);
  const time = formatTime(next, timeZone);
  const when =
    day === today
      ? t("todayAt", { time })
      : day === addDays(today, 1)
        ? t("tomorrowAt", { time })
        : `${formatDate(next, timeZone).replace(/ \d{4}$/, "")}, ${time}`;

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex max-w-xl items-center gap-3 px-5 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">{t("nextFree")}</p>
          <p className="num truncate text-[0.9375rem] font-semibold">{when}</p>
        </div>
        <a href="#services" className="btn btn-primary">
          {t("bookNow")}
        </a>
      </div>
    </div>
  );
}
