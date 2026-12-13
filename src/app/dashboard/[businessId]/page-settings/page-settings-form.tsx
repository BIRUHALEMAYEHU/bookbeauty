"use client";

import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  updateBusinessPageAction,
  type PageSettingsState,
} from "@/modules/businesses/page-actions";

type Values = {
  kind: "independent" | "salon";
  name: string;
  about: string;
  phone: string;
  locationName: string;
  addressText: string;
  addressPublic: boolean;
  pin: string;
  instagram: string;
  tiktok: string;
};

const initial: PageSettingsState = {};
const input = "field-input";

export function PageSettingsForm({ businessId, values }: { businessId: string; values: Values }) {
  const t = useTranslations("pageSettings");
  const [state, action, pending] = useActionState(
    updateBusinessPageAction.bind(null, businessId),
    initial,
  );
  const salon = values.kind === "salon";
  const pinInput = useRef<HTMLInputElement>(null);
  const [locating, setLocating] = useState<"idle" | "busy" | "failed">("idle");

  // Fills the pin box with where the phone is now: easiest when she is at the place.
  function fillFromHere() {
    if (!navigator.geolocation) {
      setLocating("failed");
      return;
    }
    setLocating("busy");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (pinInput.current) {
          pinInput.current.value = `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`;
        }
        setLocating("idle");
      },
      () => setLocating("failed"),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  return (
    <form action={action} className="space-y-4">
      <label className="field">
        <span>{salon ? t("salonName") : t("displayName")}</span>
        <input name="name" required minLength={2} maxLength={120} defaultValue={values.name} className={input} />
      </label>

      <label className="field">
        <span>{salon ? t("about") : t("bio")}</span>
        <textarea name="about" rows={4} maxLength={salon ? 4000 : 2000} defaultValue={values.about} className={input} />
      </label>

      <label className="field">
        <span>{t("phone")}</span>
        <input name="phone" type="tel" autoComplete="tel" defaultValue={values.phone} className={input} />
        <span className="text-xs text-muted">{t("phoneHint")}</span>
      </label>

      {salon ? (
        <label className="field">
          <span>{t("locationName")}</span>
          <input name="locationName" maxLength={80} defaultValue={values.locationName} className={input} />
        </label>
      ) : null}

      <label className="field">
        <span>{t("address")}</span>
        <input name="addressText" maxLength={500} defaultValue={values.addressText} className={input} />
      </label>

      <label className="flex items-start gap-2 text-sm">
        <input name="addressPublic" type="checkbox" defaultChecked={values.addressPublic} className="mt-1" />
        <span>
          <span className="block">{t("addressPublic")}</span>
          {salon ? null : <span className="block text-xs text-muted">{t("addressPublicHint")}</span>}
        </span>
      </label>

      <div className="field">
        <label htmlFor="pin">{t("pin")}</label>
        <div className="flex gap-2">
          <input
            ref={pinInput}
            id="pin"
            name="pin"
            inputMode="text"
            placeholder={t("pinPlaceholder")}
            defaultValue={values.pin}
            className={`${input} min-w-0 flex-1`}
          />
          <button type="button" onClick={fillFromHere} disabled={locating === "busy"} className="btn btn-quiet flex-none">
            {locating === "busy" ? t("pinLocating") : t("pinHere")}
          </button>
        </div>
        <span className="text-xs text-muted">{locating === "failed" ? t("pinHereFailed") : t("pinHint")}</span>
      </div>

      <div role="group" aria-labelledby="social-title" className="space-y-4 border-t border-line-soft pt-5">
        <h2 id="social-title" className="heading">
          {t("socialTitle")}
        </h2>
        <label className="field">
          <span>{t("instagram")}</span>
          <input name="instagram" autoCapitalize="none" placeholder={t("usernamePlaceholder")} defaultValue={values.instagram} className={input} />
        </label>
        <label className="field">
          <span>{t("tiktok")}</span>
          <input name="tiktok" autoCapitalize="none" placeholder={t("usernamePlaceholder")} defaultValue={values.tiktok} className={input} />
        </label>
      </div>

      {state.error ? (
        <p className="text-sm text-danger" role="alert">
          {t(`errors.${state.error}` as "errors.invalid_input")}
        </p>
      ) : null}
      {state.saved && !pending ? (
        <p className="text-sm text-success-ink" role="status">
          {t("saved")}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary"
      >
        {pending ? t("saving") : t("save")}
      </button>
    </form>
  );
}
