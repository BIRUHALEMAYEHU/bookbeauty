import "server-only";
import { z } from "zod";
import { readHostConfig } from "@/lib/hosts";
import { cleanTelegramUsername } from "@/modules/identity/telegram";

/** A blank setting ("SITE_URL=") means "not set". */
const optionalUrl = z.preprocess((value) => (value === "" ? undefined : value), z.string().url().optional());

const schema = z.object({
  DATABASE_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32),
  APP_URL: z.string().url().default("http://localhost:3000"),
  /** Main domain for public pages; defaults to APP_URL (D108). */
  SITE_URL: optionalUrl,
  /** Address of the admin area; defaults to APP_URL (D109). */
  ADMIN_URL: optionalUrl,
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_BOT_USERNAME: z.string().optional().transform(cleanTelegramUsername),
  /**
   * Proves an update really comes from Telegram. Any random text of 16 or more
   * characters: Render generates it as base64 (with + / =), which Telegram
   * does not accept as is, so what Telegram is given is derived from it
   * (telegramSecretToken in src/integrations/telegram).
   */
  TELEGRAM_WEBHOOK_SECRET: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(16).optional(),
  ),
  /** Comma-separated emails that are platform administrators once verified. */
  PLATFORM_ADMIN_EMAILS: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  /**
   * Photo storage: any S3-compatible bucket (Cloudflare R2 proposed, technical
   * plan Section 2). STORAGE_PUBLIC_URL is where the bucket's files are served
   * from, for example an R2 public bucket address or a custom domain.
   */
  STORAGE_ENDPOINT: optionalUrl,
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  STORAGE_PUBLIC_URL: optionalUrl,
  STORAGE_REGION: z.string().default("auto"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export const env = schema.parse(process.env);

/** The three addresses, without trailing slashes. See src/lib/hosts.ts. */
export const hosts = readHostConfig(env);

/** Full link to a public page, for example siteUrl("/@hana"). */
export const siteUrl = (path = "") => `${hosts.site}${path}`;
export const appUrl = (path = "") => `${hosts.app}${path}`;
export const adminUrl = (path = "") => `${hosts.admin}${path}`;

export function googleEnabled() {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function telegramEnabled() {
  return Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_BOT_USERNAME);
}

/** Customers can link Telegram only when the bot can also receive their "Start". */
export function telegramMessagesEnabled() {
  return telegramEnabled() && Boolean(env.TELEGRAM_WEBHOOK_SECRET);
}

/** Photos can be uploaded: a bucket is set up, or this is a developer's machine or a test. */
export function photosEnabled() {
  return remoteStorageConfigured() || localStorageAllowed();
}

/**
 * Without a bucket, files may go to a folder on this computer only in
 * development, tests, or a production build served from localhost. A real
 * server's disk is wiped on every deploy, so it never gets the folder.
 */
export function localStorageAllowed() {
  if (env.NODE_ENV !== "production") return true;
  const host = new URL(hosts.app).hostname;
  return host === "localhost" || host === "127.0.0.1";
}

export function remoteStorageConfigured() {
  return Boolean(
    env.STORAGE_ENDPOINT &&
      env.STORAGE_BUCKET &&
      env.STORAGE_ACCESS_KEY_ID &&
      env.STORAGE_SECRET_ACCESS_KEY &&
      env.STORAGE_PUBLIC_URL,
  );
}
