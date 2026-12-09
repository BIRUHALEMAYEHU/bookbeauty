import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { formatDateTime } from "@/lib/time";
import { retryMessageAction } from "@/modules/platform/admin-actions";
import {
  FAILED_LIST_LIMIT,
  getMessageHealth,
  listFailedMessages,
} from "@/modules/platform/message-health";
import { requireAdmin } from "../require-admin";

/** Failed and stuck messages across the platform (playbook Appendix D). */
export default async function AdminMessagesPage({ searchParams }: PageProps<"/admin/messages">) {
  await requireAdmin();
  const t = await getTranslations("admin");
  const [health, failed] = await Promise.all([getMessageHealth(), listFailedMessages()]);
  const notice = (await searchParams).notice;
  const noticeKey = typeof notice === "string" && t.has(`notices.${notice}`) ? notice : null;

  const figures = [
    { label: t("messages.sent"), value: health.sent, bad: false },
    { label: t("messages.failed"), value: health.failed, bad: health.failed > 0 },
    { label: t("messages.retrying"), value: health.retrying, bad: false },
    { label: t("messages.overdue"), value: health.overdue, bad: health.overdue > 0 },
  ];

  return (
    <div className="space-y-6">
      <h1 className="title">{t("messages.title")}</h1>
      {noticeKey ? (
        <p
          className={`rounded-md px-3 py-2 text-sm ${noticeKey === "message_retried" ? "bg-primary-tint text-primary-dark" : "bg-danger-tint text-danger"}`}
          role="status"
        >
          {t(`notices.${noticeKey}`)}
        </p>
      ) : null}

      <section className="space-y-2">
        <dl className="grid gap-4 grid-cols-2 sm:grid-cols-4">
          {figures.map((figure) => (
            <div key={figure.label} className="rounded-md border border-line p-4">
              <dt className="text-sm text-muted">{figure.label}</dt>
              <dd className={`title-lg mt-1 tabular-nums ${figure.bad ? "text-danger" : ""}`}>
                {figure.value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted">{t("messages.figuresHint")}</p>
        {health.overdue > 0 ? (
          <p className="rounded-md bg-danger-tint px-3 py-2 text-sm text-danger" role="alert">
            {t("messages.overdueWarning")}
          </p>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="title-sm">{t("messages.failedTitle")}</h2>
        <p className="text-sm text-muted">{t("messages.failedHint")}</p>
        {failed.length === 0 ? (
          <p className="text-sm text-muted">{t("messages.empty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("messages.when")}</th>
                  <th className="px-3 py-2 font-medium">{t("messages.business")}</th>
                  <th className="px-3 py-2 font-medium">{t("messages.what")}</th>
                  <th className="px-3 py-2 font-medium">{t("messages.reason")}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {failed.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(row.failedAt)}</td>
                    <td className="px-3 py-2">
                      <Link href={`/admin/businesses/${row.businessId}`} className="link">
                        {row.businessName}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      {t.has(`messages.kinds.${row.kind}`) ? t(`messages.kinds.${row.kind}`) : row.kind}
                      <span className="block text-muted">
                        {t(`messages.channels.${row.channel}`)} · {row.recipient} ·{" "}
                        {t("messages.attempts", { count: row.attempts })}
                      </span>
                    </td>
                    <td className="px-3 py-2 break-words text-muted">{row.error ?? t("messages.noReason")}</td>
                    <td className="px-3 py-2 text-right">
                      <form action={retryMessageAction.bind(null, row.id)}>
                        <button type="submit" className="link">
                          {t("messages.retry")}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {failed.length >= FAILED_LIST_LIMIT ? (
          <p className="text-sm text-muted">{t("limitNote", { count: failed.length })}</p>
        ) : null}
      </section>
    </div>
  );
}
