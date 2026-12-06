import { z } from "zod";
import { forBusiness } from "@/db/scope";
import { EXPORT_KINDS, exportData } from "@/modules/export/export";
import { getSessionUser } from "@/modules/identity/session";

/** Downloads one CSV file of the business's data (F28). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ businessId: string; kind: string }> },
) {
  const { businessId, kind } = await params;
  const user = await getSessionUser();
  if (!user) return new Response("Log in first", { status: 401 });

  const exportKind = EXPORT_KINDS.find((value) => value === kind);
  if (!exportKind || !z.uuid().safeParse(businessId).success) return new Response("Not found", { status: 404 });
  const scope = await forBusiness(businessId, user.id);
  if (!scope) return new Response("Not found", { status: 404 });

  const result = await exportData(scope, exportKind);
  if (!result.ok) return new Response("Not allowed", { status: 403 });

  return new Response(result.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
