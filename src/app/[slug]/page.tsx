import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/app/icons";
import { Monogram } from "@/app/monogram";
import { directionsUrl, socialUrl } from "@/lib/links";
import { formatTimeOfDay, weekdayName } from "@/lib/time";
import type { Week } from "@/modules/public/opening";
import { formatPhone } from "@/lib/phone";
import type { PublicBusinessPage, PublicLocation, PublicPhotos, PublicProfilePage, PublicService, PublicSocial } from "@/modules/public/pages";
import { publicBusinessPage, publicProfilePage } from "./data";
import { NextFreeBar, OpenNow } from "./live";
import { ServiceList } from "./service-list";
import { ShareButton } from "./share-button";

// Render the whole page before sending it: data is cached, and a missing page
// then gets a real 404 and link previews see the finished page.
export const instant = false;

/** "/@hana" is a professional's page (D16); anything else is a business slug. */
function parseAddress(raw: string): { kind: "profile" | "business"; value: string } {
  const decoded = decodeURIComponent(raw);
  return decoded.startsWith("@")
    ? { kind: "profile", value: decoded.slice(1) }
    : { kind: "business", value: decoded };
}

async function load(raw: string) {
  const address = parseAddress(raw);
  return address.kind === "profile"
    ? { kind: "profile" as const, page: await publicProfilePage(address.value) }
    : { kind: "business" as const, page: await publicBusinessPage(address.value) };
}

export async function generateMetadata({ params }: PageProps<"/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const result = await load(slug);
  if (!result.page) return {};
  if (result.kind === "profile") {
    return {
      title: `${result.page.displayName} (@${result.page.handle})`,
      description: result.page.bio ?? undefined,
    };
  }
  return { title: result.page.name, description: result.page.about ?? undefined };
}

export default async function PublicPage({ params }: PageProps<"/[slug]">) {
  const { slug } = await params;
  const result = await load(slug);
  if (!result.page) notFound();

  return (
    <div className="flex flex-1 flex-col bg-white">
      <main className="mx-auto w-full max-w-xl flex-1 pb-28">
        {result.kind === "profile" ? (
          <ProfileView page={result.page as PublicProfilePage} />
        ) : (
          <BusinessView page={result.page as PublicBusinessPage} />
        )}
      </main>
    </div>
  );
}

/** The first photo across the top (or a dotted blue band), with the logo or initials on its lower edge. */
function Hero({
  name,
  subtitle,
  pictures,
  status,
  children,
}: {
  name: string;
  subtitle: string;
  pictures: PublicPhotos;
  status?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const cover = pictures.photos[0];
  return (
    <header className="text-center">
      <div
        className={`relative flex items-end justify-center sm:rounded-b-3xl ${cover ? "h-48 bg-wash" : "dots h-36"}`}
      >
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- files come from our own storage, already sized
          <img src={cover.url} alt="" className="absolute inset-0 size-full object-cover sm:rounded-b-3xl" />
        ) : null}
        {pictures.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- files come from our own storage, already sized
          <img
            src={pictures.logo.url}
            alt=""
            width={84}
            height={84}
            className="relative -mb-[2.625rem] size-[5.25rem] rounded-[28%] border-4 border-white bg-white object-cover"
          />
        ) : (
          <Monogram name={name} size="xl" className="relative -mb-[2.625rem] border-4 border-white" />
        )}
      </div>
      <div className="flex flex-col items-center gap-1.5 px-5 pt-14">
        <h1 className="title text-[1.625rem]">{name}</h1>
        <p className="text-sm text-muted">{subtitle}</p>
        {status}
        {children ? <div className="mt-3 flex flex-wrap justify-center gap-2">{children}</div> : null}
      </div>
    </header>
  );
}

function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 space-y-1 px-5 pt-8">
      <h2 className="heading">{title}</h2>
      {children}
    </section>
  );
}

/** Call, Directions, Share and the place's social pages: the ways to reach it besides booking. */
async function Actions({
  name,
  phone,
  location,
  social,
}: {
  name: string;
  phone: string | null;
  location: PublicLocation | null;
  social: PublicSocial;
}) {
  const t = await getTranslations("public");
  const directions = location ? directionsUrl(location) : null;
  return (
    <>
      {phone ? (
        <a href={`tel:${phone}`} className="btn btn-quiet btn-small">
          <Icon name="phone" width={18} height={18} />
          {t("call")}
          <span className="sr-only"> {formatPhone(phone)}</span>
        </a>
      ) : null}
      {directions ? (
        <a href={directions} target="_blank" rel="noopener noreferrer" className="btn btn-quiet btn-small">
          <Icon name="directions" width={18} height={18} />
          {t("directions")}
        </a>
      ) : null}
      <ShareButton title={name} label={t("share")} copied={t("linkCopied")} />
      {social.instagram ? (
        <a
          href={socialUrl("instagram", social.instagram)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-quiet btn-small px-2.5"
          aria-label={t("instagram")}
        >
          <Icon name="instagram" width={18} height={18} />
        </a>
      ) : null}
      {social.tiktok ? (
        <a
          href={socialUrl("tiktok", social.tiktok)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-quiet btn-small px-2.5"
          aria-label={t("tiktok")}
        >
          <Icon name="tiktok" width={18} height={18} />
        </a>
      ) : null}
    </>
  );
}

/** The week from Monday, each day with its hours or "Closed". Nothing when no hours are set. */
async function Hours({ week }: { week: Week }) {
  if (week.every((day) => day.length === 0)) return null;
  const t = await getTranslations("public");
  return (
    <Section title={t("hoursTitle")}>
      <dl className="rows">
        {[1, 2, 3, 4, 5, 6, 0].map((weekday) => (
          <div key={weekday} className="flex justify-between gap-4 py-2.5 text-[0.9375rem]">
            <dt>{weekdayName(weekday)}</dt>
            <dd className={`num text-right ${week[weekday]!.length === 0 ? "text-muted" : ""}`}>
              {week[weekday]!.length === 0
                ? t("closedDay")
                : week[weekday]!.map((interval) => (
                    <span key={interval.start} className="block">
                      {t("hoursRange", { start: formatTimeOfDay(interval.start), end: formatTimeOfDay(interval.end) })}
                    </span>
                  ))}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

/** The place's photos in a row that scrolls sideways. */
async function Gallery({ name, pictures }: { name: string; pictures: PublicPhotos }) {
  if (pictures.photos.length < 2) return null;
  const t = await getTranslations("public");
  return (
    <Section title={t("photosTitle")}>
      <ul className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pb-1 pt-2">
        {pictures.photos.map((photo, index) => (
          <li key={photo.url} className="flex-none snap-start">
            {/* eslint-disable-next-line @next/next/no-img-element -- files come from our own storage, already sized */}
            <img
              src={photo.url}
              alt={t("photoOf", { name, number: index + 1 })}
              width={photo.width}
              height={photo.height}
              loading="lazy"
              className="h-44 w-auto max-w-[80vw] rounded-2xl object-cover"
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The services, plus the bar with the next free time. */
async function Booking({
  businessId,
  services,
  bookPath,
  timeZone,
}: {
  businessId: string;
  services: PublicService[];
  bookPath: string;
  timeZone: string;
}) {
  const t = await getTranslations("public");
  if (services.length === 0) {
    return <p className="mx-5 mt-8 rounded-2xl bg-wash px-4 py-6 text-center text-muted">{t("noServices")}</p>;
  }
  return (
    <>
      <Section title={t("chooseService")} id="services">
        <ServiceList services={services} bookPath={bookPath} />
      </Section>
      <Suspense fallback={null}>
        <NextFreeBar businessId={businessId} services={services} timeZone={timeZone} />
      </Suspense>
    </>
  );
}

async function BusinessView({ page }: { page: PublicBusinessPage }) {
  const t = await getTranslations("public");
  const tCategory = await getTranslations("onboarding.categories");
  const location = page.locations[0] ?? null;
  const address = page.locations.find((place) => place.addressText)?.addressText;

  return (
    <>
      <Hero
        name={page.name}
        subtitle={address ? `${tCategory(page.category)}, ${address}` : tCategory(page.category)}
        pictures={page.pictures}
        status={
          <Suspense fallback={null}>
            <OpenNow businessId={page.id} week={page.week} timeZone={page.timeZone} />
          </Suspense>
        }
      >
        <Actions name={page.name} phone={page.phone} location={location} social={page.social} />
      </Hero>

      <Booking businessId={page.id} services={page.services} bookPath={`/${page.slug}/book`} timeZone={page.timeZone} />

      <Gallery name={page.name} pictures={page.pictures} />

      {page.about ? (
        <Section title={t("about")}>
          <p className="whitespace-pre-line pt-1 leading-relaxed text-ink/85">{page.about}</p>
        </Section>
      ) : null}

      {page.team.length > 0 ? (
        <Section title={t("team")}>
          <ul className="rows">
            {page.team.map((member) => (
              <li key={member.handle}>
                <Link href={`/@${member.handle}`} className="flex items-center gap-3 py-3">
                  <Monogram name={member.displayName} size="sm" soft />
                  <span className="flex-1 font-medium">{member.displayName}</span>
                  <Icon name="chevron" className="text-faint" />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Hours week={page.week} />

      <Section title={page.locations.length > 1 ? t("locations") : t("location")}>
        <ul className="rows">
          {page.locations.map((place) => (
            <li key={place.name} className="py-3">
              <span className="block font-medium">{place.name}</span>
              {place.addressText ? <span className="block text-sm text-muted">{place.addressText}</span> : null}
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

async function ProfileView({ page }: { page: PublicProfilePage }) {
  const t = await getTranslations("public");
  const own = page.places.find((place) => place.kind === "independent");
  const salons = page.places.filter((place) => place.kind === "salon");
  const practice = own?.kind === "independent" ? own : null;
  const subtitle = practice?.location?.addressText ? practice.location.addressText : `@${page.handle}`;

  return (
    <>
      <Hero
        name={page.displayName}
        subtitle={subtitle}
        pictures={practice?.pictures ?? { logo: null, photos: [] }}
        status={
          practice ? (
            <Suspense fallback={null}>
              <OpenNow businessId={practice.businessId} week={practice.week} timeZone={practice.timeZone} />
            </Suspense>
          ) : null
        }
      >
        <Actions
          name={page.displayName}
          phone={practice?.phone ?? null}
          location={practice?.location ?? null}
          social={practice?.social ?? { instagram: null, tiktok: null }}
        />
      </Hero>

      {page.bio ? (
        <p className="whitespace-pre-line px-5 pt-6 text-center leading-relaxed text-ink/85">{page.bio}</p>
      ) : null}

      {practice && practice.services.length > 0 ? (
        <Booking
          businessId={practice.businessId}
          services={practice.services}
          bookPath={`/@${page.handle}/book`}
          timeZone={practice.timeZone}
        />
      ) : null}

      {practice ? <Gallery name={page.displayName} pictures={practice.pictures} /> : null}

      {salons.length > 0 ? (
        <Section title={own ? t("alsoAt", { name: page.displayName }) : t("whereToBook", { name: page.displayName })}>
          <ul className="rows">
            {salons.map((place) =>
              place.kind === "salon" ? (
                <li key={place.businessId}>
                  <Link href={`/${place.slug}`} className="flex items-center gap-3 py-3">
                    <Monogram name={place.name} size="sm" soft />
                    <span className="flex-1 font-medium">{place.name}</span>
                    <Icon name="chevron" className="text-faint" />
                  </Link>
                </li>
              ) : null,
            )}
          </ul>
        </Section>
      ) : null}

      {practice ? <Hours week={practice.week} /> : null}
    </>
  );
}
