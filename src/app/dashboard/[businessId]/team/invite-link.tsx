"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

/** Whether the browser can share never changes while the page is open. */
const noChanges = () => () => {};

/**
 * The new invitation link, with ways to pass it on: copy it, hand it to the
 * phone's share menu (where she picks the person in Telegram, SMS or any
 * chat), or open Telegram or SMS directly where that menu is missing.
 */
export function InviteLink({ link, businessName }: { link: string; businessName: string }) {
  const t = useTranslations("team");
  const [copied, setCopied] = useState(false);
  // Only known in the browser; the server, and the first render, say no.
  const canShare = useSyncExternalStore(
    noChanges,
    () => typeof navigator.share === "function",
    () => false,
  );
  const message = t("shareText", { business: businessName });

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Older browsers: select the text so a long press offers Copy.
      const input = document.getElementById("invite-link") as HTMLInputElement | null;
      input?.select();
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }

  async function share() {
    try {
      await navigator.share({ title: t("linkTitle"), text: message, url: link });
    } catch {
      // She closed the menu without choosing; nothing to do.
    }
  }

  return (
    <div className="space-y-3">
      <label htmlFor="invite-link" className="sr-only">
        {t("linkTitle")}
      </label>
      <input
        id="invite-link"
        readOnly
        value={link}
        onFocus={(event) => event.currentTarget.select()}
        className="field-input bg-white text-sm"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className="btn btn-primary btn-small" aria-live="polite">
          {copied ? t("copied") : t("copy")}
        </button>
        {canShare ? (
          <button type="button" onClick={share} className="btn btn-quiet btn-small">
            {t("share")}
          </button>
        ) : null}
        <a
          href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(message)}`}
          className="btn btn-quiet btn-small"
          target="_blank"
          rel="noreferrer"
        >
          {t("shareTelegram")}
        </a>
        <a href={`sms:?&body=${encodeURIComponent(`${message} ${link}`)}`} className="btn btn-quiet btn-small">
          {t("shareSms")}
        </a>
      </div>
    </div>
  );
}
