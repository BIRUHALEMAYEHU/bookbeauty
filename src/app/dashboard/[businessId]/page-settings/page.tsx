import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { siteUrl } from "@/env";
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
      <div className="panel panel-pad">
        <PageSettingsForm businessId={businessId} values={values} />
      </div>
    </div>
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
