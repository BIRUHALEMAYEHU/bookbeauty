"use client";

import { useState } from "react";
import { Icon } from "@/app/icons";

/**
 * Shares this page through the phone's share menu, or copies its address
 * where there is no menu (most computers). Text comes from the server (F06).
 */
export function ShareButton({ title, label, copied }: { title: string; label: string; copied: string }) {
  const [done, setDone] = useState(false);

  async function share() {
    const url = window.location.href.split("#")[0]!;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
      } catch {
        // Closed without choosing.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setDone(true);
      window.setTimeout(() => setDone(false), 2500);
    } catch {
      // No clipboard either: nothing more we can do quietly.
    }
  }

  return (
    <button type="button" onClick={share} className="btn btn-quiet btn-small" aria-live="polite">
      <Icon name={done ? "check" : "share"} width={18} height={18} />
      {done ? copied : label}
    </button>
  );
}
