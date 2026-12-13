import { eq } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { businesses, entitlementOverrides, media, memberships, users } from "@/db/schema";
import { forBusiness } from "@/db/scope";
import { readLocalFile, storedKeys } from "@/integrations/storage";
import { createSalon } from "@/modules/businesses/create";
import { loadPublicBusinessPage } from "@/modules/public/pages";
import { businessLogoUrl, listBusinessPhotos, MAX_BUSINESS_PHOTOS, removePhoto, uploadPhoto } from "./photos";

function stamp() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function seedUser(label: string) {
  const [user] = await db
    .insert(users)
    .values({ displayName: label, email: `photos-${stamp()}@example.com` })
    .returning();
  return user!;
}

async function seed() {
  const owner = await seedUser("Photo Owner");
  const slug = `photos-${stamp()}`;
  const salon = await createSalon(owner.id, { name: "Photo Salon", slug, category: "hair" });
  if (!salon.ok) throw new Error(salon.error);
  return { owner, slug, businessId: salon.business.id, scope: (await forBusiness(salon.business.id, owner.id))! };
}

/** A phone-sized JPEG, held sideways with an orientation note, like a real phone photo. */
function phonePhoto(width = 3000, height = 2000) {
  return sharp({ create: { width, height, channels: 3, background: { r: 200, g: 120, b: 150 } } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

describe("business photos", () => {
  it("stores a smaller WebP, upright, and shows it on the public page", async () => {
    const { scope, slug } = await seed();
    const result = await uploadPhoto(scope, "business_photo", await phonePhoto());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Orientation 6 means the phone was turned: the stored picture is portrait, at most 1600 on its long side.
    expect(result.photo).toMatchObject({ width: 1067, height: 1600 });
    const [row] = await scope.select(media);
    expect(row!.storageKey).toMatch(new RegExp(`^b/${scope.businessId}/[0-9a-f-]+\\.webp$`));
    const stored = await readLocalFile(row!.storageKey);
    const meta = await sharp(stored!).metadata();
    expect(meta.format).toBe("webp");
    // Nothing from the phone (such as where it was) is kept.
    expect(meta.exif).toBeUndefined();

    const page = await loadPublicBusinessPage(slug);
    expect(page?.pictures.photos).toEqual([{ url: result.photo.url, width: 1067, height: 1600 }]);
  });

  it("replaces the logo and deletes the old file", async () => {
    const { scope, slug } = await seed();
    const first = await uploadPhoto(scope, "logo", await phonePhoto(800, 800));
    const second = await uploadPhoto(scope, "logo", await phonePhoto(900, 600));
    if (!first.ok || !second.ok) throw new Error("upload failed");

    expect(second.photo).toMatchObject({ width: 512, height: 512 });
    const rows = await scope.select(media);
    expect(rows.map((row) => row.id)).toEqual([second.photo.id]);
    expect(storedKeys().some((key) => first.photo.url.endsWith(key))).toBe(false);
    expect((await loadPublicBusinessPage(slug))?.pictures.logo?.url).toBe(second.photo.url);
    expect(await businessLogoUrl(scope)).toBe(second.photo.url);

    expect(await removePhoto(scope, second.photo.id)).toEqual({ ok: true });
    const [business] = await db.select().from(businesses).where(eq(businesses.id, scope.businessId));
    expect(business!.logoMediaId).toBeNull();
    expect((await listBusinessPhotos(scope)).logo).toBeNull();
    expect(await businessLogoUrl(scope)).toBeNull();
  });

  it("refuses files that are not photos, and more than a page shows", async () => {
    const { scope } = await seed();
    expect(await uploadPhoto(scope, "business_photo", Buffer.from("not a picture"))).toEqual({
      ok: false,
      error: "not_an_image",
    });
    const small = await phonePhoto(40, 30);
    for (let index = 0; index < MAX_BUSINESS_PHOTOS; index++) {
      expect((await uploadPhoto(scope, "business_photo", small)).ok).toBe(true);
    }
    expect(await uploadPhoto(scope, "business_photo", small)).toEqual({ ok: false, error: "too_many" });
  });

  it("stops at the plan's storage allowance", async () => {
    const { scope } = await seed();
    await db.insert(entitlementOverrides).values({
      businessId: scope.businessId,
      featureKey: "photo_storage_mb",
      enabled: true,
      limitValue: 0,
      reason: "test",
    });
    expect(await uploadPhoto(scope, "business_photo", await phonePhoto(40, 30))).toEqual({
      ok: false,
      error: "storage_full",
    });
  });

  it("lets only those who manage the page change photos", async () => {
    const { scope } = await seed();
    const added = await uploadPhoto(scope, "business_photo", await phonePhoto(40, 30));
    if (!added.ok) throw new Error(added.error);

    const stylist = await seedUser("Photo Stylist");
    await db.insert(memberships).values({ businessId: scope.businessId, userId: stylist.id, role: "stylist" });
    const stylistScope = (await forBusiness(scope.businessId, stylist.id))!;
    expect(await uploadPhoto(stylistScope, "business_photo", await phonePhoto(40, 30))).toEqual({
      ok: false,
      error: "forbidden",
    });
    expect(await removePhoto(stylistScope, added.photo.id)).toEqual({ ok: false, error: "forbidden" });

    // Another business cannot remove it either: the scope does not see it.
    const other = await seed();
    expect(await removePhoto(other.scope, added.photo.id)).toEqual({ ok: false, error: "not_found" });
  });
});
