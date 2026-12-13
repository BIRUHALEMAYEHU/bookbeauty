import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { listServiceGroups, listServiceProviderChoices } from "@/modules/catalog/services";
import { currentScope } from "../../current-scope";
import { PageHeader } from "../../page-header";
import { serviceFormChoices } from "../form-choices";
import { ServiceForm } from "../service-form";

async function NewService({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { scope } = await currentScope(businessId);
  if (!scope.can("services.edit")) notFound();

  const t = await getTranslations("services");
  const [business, providers, choices, groups] = await Promise.all([
    scope.business(),
    listServiceProviderChoices(scope),
    serviceFormChoices(),
    listServiceGroups(scope),
  ]);

  return (
    <div className="max-w-xl space-y-6">
      <PageHeader title={t("newTitle")} back={{ href: `/dashboard/${businessId}/services`, label: t("title") }} />
      <div className="panel panel-pad">
      <ServiceForm
        businessId={businessId}
        serviceId={null}
        solo={business.kind === "independent"}
        values={{
          name: "",
          description: "",
          groupName: "",
          durationMinutes: 60,
          bufferMinutes: 0,
          locationType: "studio",
          priceStudio: "",
          priceClientPlace: "",
          // With one person to choose from, she is almost always the answer.
          providerMembershipIds: providers.length === 1 ? [providers[0]!.membershipId] : [],
        }}
        durations={choices.durations}
        buffers={choices.buffers}
        providers={providers.map(({ membershipId, displayName }) => ({ membershipId, displayName }))}
        groups={groups}
      />
      </div>
    </div>
  );
}

export default function NewServicePage({
  params,
}: PageProps<"/dashboard/[businessId]/services/new">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">…</p>}>
      <NewService params={params} />
    </Suspense>
  );
}
