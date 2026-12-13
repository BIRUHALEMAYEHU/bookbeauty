import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { photosEnabled, siteUrl } from "@/env";
import { Monogram } from "@/app/monogram";
import { PhotoUpload, type PhotoUploadText } from "@/app/photo-upload";
import { removePhotoAction, uploadPhotoAction } from "@/modules/media/actions";
import { listBusinessPhotos, MAX_BUSINESS_PHOTOS, photoStorage } from "@/modules/media/photos";
import type { BusinessScope } from "@/db/scope";
import { getBusinessPageSettings } from "@/modules/businesses/page-settings";
import { listHats } from "@/modules/businesses/queries";
import { Icon } from "@/app/icons";
import { currentScope } from "../current-scope";
import { PageHeader } from "../page-header";
import { PageSettingsForm } from "./page-settings-form";

async function Settings({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, scope } = await currentScope(businessId);
  if (!scope.can("settings.manage")) notFound();

  const t = await getTranslations("pageSettings");
  const [values, hats] = await Promise.all([getBusinessPageSettings(scope), listHats(user.id)]);
  const publicPath = hats.find((hat) => hat.businessId === businessId)?.publicPath ?? null;

  return (
    <div className="max-w-xl space-y-6">
      <PageHeader title={t("title")} lede={t("subtitle")} />
      {publicPath ? (
        <a href={siteUrl(publicPath)} className="panel row font-semibold text-primary">
          <Icon name="external" />
          <span className="flex-1">{t("view")}</span>
          <Icon name="chevron" className="text-faint" />
        </a>
      ) : null}
      {photosEnabled() ? <Photos businessId={businessId} scope={scope} name={values.name} /> : null}
      <div className="panel panel-pad">
        <PageSettingsForm businessId={businessId} values={values} />
      </div>
    </div>
  );
}

/** The logo and the photos of the place, each removable, with the plan's storage. */
async function Photos({ businessId, scope, name }: { businessId: string; scope: BusinessScope; name: string }) {
  const t = await getTranslations("photos");
  const [{ logo, photos }, storage] = await Promise.all([listBusinessPhotos(scope), photoStorage(scope)]);
  const errors = Object.fromEntries(
    ["forbidden", "not_an_image", "too_large", "too_many", "storage_full", "storage_unavailable"].map((code) => [
      code,
      t(`errors.${code}`, { max: MAX_BUSINESS_PHOTOS }),
    ]),
  );
  const text = (choose: string): PhotoUploadText => ({ choose, uploading: t("uploading"), errors });
  const megabytes = (bytes: number) => Math.max(0.1, Math.round((bytes / 1024 / 1024) * 10) / 10);

  return (
    <section id="photos" className="panel panel-pad scroll-mt-6 space-y-5">
      <div className="space-y-1">
        <h2 className="heading">{t("title")}</h2>
        <p className="text-sm text-muted">{t("hint")}</p>
      </div>

      <div className="flex items-center gap-4">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- files come from our own storage, already sized
          <img src={logo.url} alt="" width={56} height={56} className="size-14 flex-none rounded-2xl object-cover" />
        ) : (
          <Monogram name={name} size="lg" />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold">{t("logo")}</p>
          <p className="text-xs text-muted">{t("logoHint")}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <PhotoUpload
          action={uploadPhotoAction.bind(null, businessId, "logo")}
          text={text(logo ? t("changeLogo") : t("addLogo"))}
          className="btn btn-quiet btn-small"
        />
        {logo ? (
          <form action={removePhotoAction.bind(null, businessId, logo.id)}>
            <button type="submit" className="btn btn-danger btn-small">
              {t("removeLogo")}
            </button>
          </form>
        ) : null}
      </div>

      <div className="space-y-3 border-t border-line-soft pt-5">
        <p className="font-semibold">{t("photos", { count: photos.length, max: MAX_BUSINESS_PHOTOS })}</p>
        {photos.length > 0 ? (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((photo) => (
              <li key={photo.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- files come from our own storage, already sized */}
                <img src={photo.url} alt="" className="aspect-square w-full rounded-xl object-cover" />
                <form action={removePhotoAction.bind(null, businessId, photo.id)} className="absolute right-1.5 top-1.5">
                  <button
                    type="submit"
                    className="flex size-8 items-center justify-center rounded-full bg-white/95 text-danger shadow-sm"
                    aria-label={t("removePhoto")}
                  >
                    <Icon name="trash" width={16} height={16} />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        {photos.length < MAX_BUSINESS_PHOTOS ? (
          <PhotoUpload action={uploadPhotoAction.bind(null, businessId, "business_photo")} text={text(t("addPhoto"))} />
        ) : (
          <p className="text-sm text-muted">{t("full", { max: MAX_BUSINESS_PHOTOS })}</p>
        )}
        {storage.limit !== null ? (
          <p className="text-xs text-muted">
            {t("storage", { used: megabytes(storage.used), limit: Math.round(storage.limit / 1024 / 1024) })}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export default function PageSettingsPage({
  params,
}: PageProps<"/dashboard/[businessId]/page-settings">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">…</p>}>
      <Settings params={params} />
    </Suspense>
  );
}
