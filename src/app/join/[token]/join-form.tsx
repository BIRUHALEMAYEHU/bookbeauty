"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { acceptInvitationAction, type JoinFormState } from "@/modules/businesses/team-actions";

const initial: JoinFormState = {};

/** Join button, with her professional name and page address first if she has none yet. */
export function JoinForm({ token, needsProfile }: { token: string; needsProfile: boolean }) {
  const t = useTranslations("join");
  const [state, action, pending] = useActionState(acceptInvitationAction.bind(null, token), initial);

  return (
    <form action={action} className="space-y-4">
      {needsProfile ? (
        <div className="space-y-4">
          <div className="space-y-1">
            <h2 className="title-sm">{t("profileTitle")}</h2>
            <p className="text-sm text-muted">{t("profileHint")}</p>
          </div>
          <label className="field">
            <span>{t("displayName")}</span>
            <input name="displayName" required minLength={2} maxLength={80} autoComplete="name" className="field-input" />
          </label>
          <label className="field">
            <span>{t("handle")}</span>
            <input
              name="handle"
              required
              minLength={2}
              maxLength={40}
              autoCapitalize="none"
              autoCorrect="off"
              className="field-input"
            />
            <span className="text-xs text-muted">{t("handleHint")}</span>
          </label>
        </div>
      ) : null}
      {state.error ? (
        <p className="text-sm text-danger" role="alert">
          {t(`errors.${state.error}` as "errors.invalid")}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-primary w-full">
        {pending ? t("joining") : t("accept")}
      </button>
    </form>
  );
}
