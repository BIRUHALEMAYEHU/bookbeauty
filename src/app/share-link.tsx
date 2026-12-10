"use client";

import { useState, useSyncExternalStore } from "react";
import { Icon } from "@/app/icons";

/** Whether the browser can share never changes while the page is open. */
const noChanges = () => () => {};

export type ShareLinkText = {
  /** What the link is, read aloud for the text field. */
  title: string;
  /** The message sent with the link. */
  message: string;
  copy: string;
  copied: string;
  share: string;
  telegram: string;
};

/**
 * A link with ways to pass it on: copy it, the phone's share menu, or
 * Telegram where that menu is missing. Text comes from the server (F06).
 */
export function ShareLink({ link, text, id }: { link: string; text: ShareLinkText; id: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = useSyncExternalStore(
    noChanges,
    () => typeof navigator.share === "function",
    () => false,
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Older browsers: select the text so a long press offers Copy.
      (document.getElementById(id) as HTMLInputElement | null)?.select();
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }

  async function share() {
    try {
      await navigator.share({ title: text.title, text: text.message, url: link });
    } catch {
      // She closed the menu without choosing.
    }
  }

  return (
    <div className="space-y-3">
      <label htmlFor={id} className="sr-only">
        {text.title}
      </label>
      <input
        id={id}
        readOnly
        value={link.replace(/^https?:\/\//, "")}
        onFocus={(event) => event.currentTarget.select()}
        className="w-full truncate rounded-[var(--radius-md)] bg-wash px-3.5 py-3 font-semibold text-ink"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className="btn btn-primary btn-small" aria-live="polite">
          <Icon name={copied ? "check" : "copy"} width={18} height={18} />
          {copied ? text.copied : text.copy}
        </button>
        {canShare ? (
          <button type="button" onClick={share} className="btn btn-quiet btn-small">
            <Icon name="share" width={18} height={18} />
            {text.share}
          </button>
        ) : (
          <a
            href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text.message)}`}
            className="btn btn-quiet btn-small"
            target="_blank"
            rel="noreferrer"
          >
            {text.telegram}
          </a>
        )}
      </div>
    </div>
  );
}
