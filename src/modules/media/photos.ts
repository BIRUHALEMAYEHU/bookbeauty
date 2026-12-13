import "server-only";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { z } from "zod";
import { media, type Media } from "@/db/schema";
import type { BusinessScope } from "@/db/scope";
import { deleteFile, fileUrl, putFile } from "@/integrations/storage";
import { entitlement } from "@/modules/entitlements/resolve";

/**
 * A business's own photos on its public page (playbook 7.2: "photos"): a
 * logo, and a few pictures of the place and its work. Every upload is turned
 * into a WebP of sensible size, which also drops the phone's hidden details
 * (such as where the photo was taken). Storage is capped by plan (Chapter 20).
 */

/**
 * The browser shrinks photos before sending them, so real uploads are well
 * under this; the server action limit in next.config.ts is just above it.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024 - 64 * 1024;
/** Enough to show the place and its work; more is a portfolio (a later layer). */
export const MAX_BUSINESS_PHOTOS = 12;

const LONG_EDGE = { business_photo: 1600, logo: 512 } as const;

export type PhotoPurpose = keyof typeof LONG_EDGE;

export type PhotoError =
  | "forbidden"
  | "not_an_image"
  | "too_large"
  | "too_many"
  | "storage_full"
  | "storage_unavailable"
  | "not_found";

export type Photo = { id: string; url: string; width: number; height: number };

function toPhoto(row: Media): Photo {
  return { id: row.id, url: fileUrl(row.storageKey), width: row.width, height: row.height };
}

/** The resized WebP and its size; null when the bytes are not an image we can read. */
export async function preparePhoto(input: Buffer, purpose: PhotoPurpose) {
  try {
    const edge = LONG_EDGE[purpose];
    const pipeline = sharp(input, { limitInputPixels: 80_000_000 })
      // Turn the picture the way the phone held it, then forget the phone's notes.
      .rotate();
    const resized =
      purpose === "logo"
        ? pipeline.resize(edge, edge, { fit: "cover" })
        : pipeline.resize(edge, edge, { fit: "inside", withoutEnlargement: true });
    const { data, info } = await resized.webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    return null;
  }
}

/** Bytes used and allowed, from the plan's photo_storage_mb. */
export async function photoStorage(scope: BusinessScope) {
  const [rows, allowance] = await Promise.all([scope.select(media), entitlement(scope.businessId, "photo_storage_mb")]);
  const used = rows.reduce((sum, row) => sum + row.bytes, 0);
  const limit = allowance.enabled ? (allowance.limit ?? null) : 0;
  return { used, limit: limit === null ? null : limit * 1024 * 1024 };
}

/** The logo (or null) and the photos, oldest first. */
/** Where the business's logo loads from, or null when it has none. */
export async function businessLogoUrl(scope: BusinessScope): Promise<string | null> {
  const business = await scope.business();
  if (!business.logoMediaId) return null;
  const [logo] = await scope.select(media, and(eq(media.id, business.logoMediaId), eq(media.purpose, "logo")));
  return logo ? fileUrl(logo.storageKey) : null;
}

export async function listBusinessPhotos(scope: BusinessScope) {
  const [business, rows] = await Promise.all([
    scope.business(),
    scope.select(media, eq(media.purpose, "business_photo")),
  ]);
  rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const [logo] = business.logoMediaId
    ? await scope.select(media, and(eq(media.id, business.logoMediaId), eq(media.purpose, "logo")))
    : [];
  return { logo: logo ? toPhoto(logo) : null, photos: rows.map(toPhoto) };
}

/**
 * Saves an uploaded photo. A new logo replaces the old one. Checks run
 * before anything is stored, so a refused upload leaves nothing behind.
 */
export async function uploadPhoto(
  scope: BusinessScope,
  purpose: PhotoPurpose,
  input: Buffer,
): Promise<{ ok: true; photo: Photo } | { ok: false; error: PhotoError }> {
  if (!scope.can("settings.manage")) return { ok: false, error: "forbidden" };
  if (input.byteLength === 0) return { ok: false, error: "not_an_image" };
  if (input.byteLength > MAX_UPLOAD_BYTES) return { ok: false, error: "too_large" };

  if (purpose === "business_photo") {
    const existing = await scope.select(media, eq(media.purpose, "business_photo"));
    if (existing.length >= MAX_BUSINESS_PHOTOS) return { ok: false, error: "too_many" };
  }

  const prepared = await preparePhoto(input, purpose);
  if (!prepared) return { ok: false, error: "not_an_image" };

  const storage = await photoStorage(scope);
  if (storage.limit !== null && storage.used + prepared.data.byteLength > storage.limit) {
    return { ok: false, error: "storage_full" };
  }

  const key = `b/${scope.businessId}/${crypto.randomUUID()}.webp`;
  try {
    await putFile(key, prepared.data, "image/webp");
  } catch {
    return { ok: false, error: "storage_unavailable" };
  }

  const business = await scope.business();
  const oldLogoId = purpose === "logo" ? business.logoMediaId : null;
  const row = await scope.transaction(async (scoped) => {
    const [saved] = await scoped.insert(media, {
      uploadedByUserId: scope.actor.userId,
      purpose,
      storageKey: key,
      bytes: prepared.data.byteLength,
      width: prepared.width,
      height: prepared.height,
    });
    if (!saved) throw new Error("Photo was not saved");
    if (purpose === "logo") await scoped.updateBusiness({ logoMediaId: saved.id, updatedAt: new Date() });
    await scoped.log({ action: "media.added", entityType: "media", entityId: saved.id, after: { purpose } });
    return saved;
  });

  if (oldLogoId) await removePhoto(scope, oldLogoId, { quiet: true });
  return { ok: true, photo: toPhoto(row) };
}

/** Removes a photo and its file. */
export async function removePhoto(
  scope: BusinessScope,
  mediaId: string,
  options: { quiet?: boolean } = {},
): Promise<{ ok: true } | { ok: false; error: PhotoError }> {
  if (!scope.can("settings.manage")) return { ok: false, error: "forbidden" };
  if (!z.uuid().safeParse(mediaId).success) return { ok: false, error: "not_found" };
  const [row] = await scope.select(media, eq(media.id, mediaId));
  if (!row || (row.purpose !== "business_photo" && row.purpose !== "logo")) return { ok: false, error: "not_found" };

  await scope.transaction(async (scoped) => {
    const business = await scoped.business();
    if (business.logoMediaId === row.id) await scoped.updateBusiness({ logoMediaId: null, updatedAt: new Date() });
    await scoped.delete(media, eq(media.id, row.id));
    if (!options.quiet) {
      await scoped.log({ action: "media.removed", entityType: "media", entityId: row.id, before: { purpose: row.purpose } });
    }
  });
  // The row is gone, so the page no longer shows it; a file left behind by a failed delete only costs storage.
  await deleteFile(row.storageKey).catch(() => {});
  return { ok: true };
}
