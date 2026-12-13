import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/app/icons";
import { Monogram } from "@/app/monogram";
import { formatPhone } from "@/lib/phone";
import type { PublicBusinessPage, PublicProfilePage } from "@/modules/public/pages";
import { publicBusinessPage, publicProfilePage } from "./data";
import { ServiceList } from "./service-list";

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
      <main className="mx-auto w-full max-w-xl flex-1 pb-16">
        {result.kind === "profile" ? (
          <ProfileView page={result.page as PublicProfilePage} />
        ) : (
          <BusinessView page={result.page as PublicBusinessPage} />
        )}
      </main>
    </div>
  );
}

/** A dotted blue band, with the initials tile sitting on its lower edge until photos arrive. */
function Hero({ name, subtitle, children }: { name: string; subtitle: string; children?: React.ReactNode }) {
  return (
    <header className="text-center">
      <div className="dots flex h-36 items-end justify-center sm:rounded-b-3xl">
        <Monogram name={name} size="xl" className="-mb-[2.625rem] border-4 border-white" />
      </div>
      <div className="flex flex-col items-center gap-1.5 px-5 pt-14">
        <h1 className="title text-[1.625rem]">{name}</h1>
        <p className="text-sm text-muted">{subtitle}</p>
        {children ? <div className="mt-3 flex flex-wrap justify-center gap-2">{children}</div> : null}
      </div>
    </header>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1 px-5 pt-8">
      <h2 className="heading">{title}</h2>
      {children}
    </section>
  );
}

function CallButton({ phone, label }: { phone: string; label: string }) {
  return (
    <a href={`tel:${phone}`} className="btn btn-quiet btn-small">
      <Icon name="phone" width={18} height={18} />
      {label}
      <span className="sr-only"> {formatPhone(phone)}</span>
    </a>
  );
}

async function BusinessView({ page }: { page: PublicBusinessPage }) {
  const t = await getTranslations("public");
  const tCategory = await getTranslations("onboarding.categories");
  const address = page.locations.find((location) => location.addressText)?.addressText;

  return (
    <>
      <Hero name={page.name} subtitle={address ? `${tCategory(page.category)}, ${address}` : tCategory(page.category)}>
        {page.phone ? <CallButton phone={page.phone} label={t("call")} /> : null}
      </Hero>

      {page.services.length > 0 ? (
        <Section title={t("chooseService")}>
          <ServiceList services={page.services} bookPath={`/${page.slug}/book`} />
        </Section>
      ) : (
        <p className="mx-5 mt-8 rounded-2xl bg-wash px-4 py-6 text-center text-muted">{t("noServices")}</p>
      )}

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

      <Section title={page.locations.length > 1 ? t("locations") : t("location")}>
        <ul className="rows">
          {page.locations.map((location) => (
            <li key={location.name} className="py-3">
              <span>
                <span className="block font-medium">{location.name}</span>
                {location.addressText ? <span className="block text-sm text-muted">{location.addressText}</span> : null}
              </span>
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
  const subtitle = own?.kind === "independent" && own.location?.addressText ? own.location.addressText : `@${page.handle}`;

  return (
    <>
      <Hero name={page.displayName} subtitle={subtitle}>
        {own?.kind === "independent" && own.phone ? <CallButton phone={own.phone} label={t("call")} /> : null}
      </Hero>

      {page.bio ? (
        <p className="whitespace-pre-line px-5 pt-6 text-center leading-relaxed text-ink/85">{page.bio}</p>
      ) : null}

      {own?.kind === "independent" && own.services.length > 0 ? (
        <Section title={t("chooseService")}>
          <ServiceList services={own.services} bookPath={`/@${page.handle}/book`} />
        </Section>
      ) : null}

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
    </>
  );
}
