/**
 * Turning what an owner pastes (a username, a profile link, a map link) into
 * the small values we store, and stored values back into links.
 */

const USERNAME = /^[a-z0-9._]{1,30}$/;

/**
 * An Instagram or TikTok username from "@hiwot.beauty", "hiwot.beauty" or a
 * profile link such as "https://www.instagram.com/hiwot.beauty/?hl=en".
 * Empty text gives null; anything else that is not a username gives "invalid".
 */
export function parseSocialUsername(text: string, site: "instagram" | "tiktok"): string | null | "invalid" {
  let value = text.trim();
  if (!value) return null;
  const host = site === "instagram" ? "instagram.com" : "tiktok.com";
  const link = new RegExp(`^(?:https?://)?(?:www\\.|m\\.)?${host.replace(".", "\\.")}/@?([^/?#]+)`, "i").exec(value);
  if (link) value = link[1]!;
  value = value.replace(/^@/, "").toLowerCase();
  return USERNAME.test(value) && !value.startsWith(".") ? value : "invalid";
}

export function socialUrl(site: "instagram" | "tiktok", username: string) {
  return site === "instagram" ? `https://www.instagram.com/${username}/` : `https://www.tiktok.com/@${username}`;
}

export type Pin = { latitude: number; longitude: number };

function pinFrom(lat: string, lng: string): Pin | null {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  // Six decimals is about 10 cm: plenty, and keeps stored values tidy.
  return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) };
}

const NUMBER = String.raw`-?\d{1,3}(?:\.\d+)?`;

/**
 * A map pin from "9.0105, 38.7613" or a Google Maps link that carries the
 * numbers (".../@9.0105,38.7613,17z", "?q=9.0105,38.7613", "?ll=…").
 * Empty text gives null. Short links ("maps.app.goo.gl/…") hide the numbers,
 * so they give "short_link"; anything else unreadable gives "invalid".
 */
export function parsePin(text: string): Pin | null | "short_link" | "invalid" {
  const value = text.trim();
  if (!value) return null;
  if (/goo\.gl\/|maps\.app\./i.test(value)) return "short_link";
  const patterns = [
    new RegExp(`^(${NUMBER})\\s*,\\s*(${NUMBER})$`),
    new RegExp(`@(${NUMBER}),(${NUMBER})`),
    new RegExp(`[?&](?:q|query|ll|destination)=(${NUMBER})(?:,|%2C)\\s*(${NUMBER})`, "i"),
    new RegExp(`!3d(${NUMBER})!4d(${NUMBER})`),
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(value);
    if (match) return pinFrom(match[1]!, match[2]!) ?? "invalid";
  }
  return "invalid";
}

/** Directions in the customer's own maps app: to the pin if there is one, otherwise to the written address. */
export function directionsUrl(place: { latitude: number | null; longitude: number | null; addressText: string | null }) {
  if (place.latitude !== null && place.longitude !== null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;
  }
  if (place.addressText) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.addressText)}`;
  }
  return null;
}
