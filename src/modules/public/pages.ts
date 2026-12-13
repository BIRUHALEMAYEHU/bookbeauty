import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import {
  businesses,
  locations,
  media,
  memberships,
  professionalProfiles,
  services,
  workingHours,
} from "@/db/schema";
import { fileUrl } from "@/integrations/storage";
import { normaliseSlug } from "@/lib/slug";
import { mergeWeek, type Week } from "./opening";

/**
 * What guests see on public pages (F11, F12). Every query names the columns it
 * returns, so nothing private (owner ids, settings, emails) can reach a page
 * by accident. Callers cache these; see src/app/[slug]/data.ts.
 */

const ACTING = ["active", "notice"] as const;

export type PublicLocation = {
  name: string;
  /** Null when the business chose not to show its address (D56). */
  addressText: string | null;
  /** The map pin, shown only with a public address. */
  latitude: number | null;
  longitude: number | null;
};

/** A photo as guests see it. */
export type PublicPhoto = { url: string; width: number; height: number };

/** The business's logo (null shows initials) and its photos, oldest first. */
export type PublicPhotos = { logo: PublicPhoto | null; photos: PublicPhoto[] };

/** Instagram and TikTok usernames, without the @. */
export type PublicSocial = { instagram: string | null; tiktok: string | null };

/** A service as guests see it (F13). Prices are santim. */
export type PublicService = {
  id: string;
  name: string;
  description: string | null;
  groupName: string | null;
  durationMinutes: number;
  locationType: (typeof services.locationType.enumValues)[number];
  priceStudio: number | null;
  priceClientPlace: number | null;
  currency: string;
};

export type PublicTeamMember = { displayName: string; handle: string };

export type PublicBusinessPage = {
  id: string;
  name: string;
  slug: string;
  category: (typeof businesses.category.enumValues)[number];
  about: string | null;
  phone: string | null;
  timeZone: string;
  social: PublicSocial;
  /** Opening hours: when anyone who works there is working. */
  week: Week;
  pictures: PublicPhotos;
  locations: PublicLocation[];
  services: PublicService[];
  team: PublicTeamMember[];
};

export type PublicPlace =
  | { kind: "salon"; businessId: string; name: string; slug: string }
  | {
      kind: "independent";
      businessId: string;
      location: PublicLocation | null;
      phone: string | null;
      timeZone: string;
      social: PublicSocial;
      week: Week;
      pictures: PublicPhotos;
      services: PublicService[];
    };

export type PublicProfilePage = {
  userId: string;
  handle: string;
  displayName: string;
  bio: string | null;
  places: PublicPlace[];
};

async function publicLocations(businessId: string): Promise<PublicLocation[]> {
  const rows = await db
    .select({
      name: locations.name,
      addressText: locations.addressText,
      addressPublic: locations.addressPublic,
      latitude: locations.latitude,
      longitude: locations.longitude,
    })
    .from(locations)
    .where(and(eq(locations.businessId, businessId), eq(locations.status, "active")))
    .orderBy(asc(locations.createdAt));
  return rows.map((row) => ({
    name: row.name,
    addressText: row.addressPublic ? row.addressText : null,
    latitude: row.addressPublic ? row.latitude : null,
    longitude: row.addressPublic ? row.longitude : null,
  }));
}

async function publicPhotos(businessId: string, logoMediaId: string | null): Promise<PublicPhotos> {
  const rows = await db
    .select({
      id: media.id,
      purpose: media.purpose,
      storageKey: media.storageKey,
      width: media.width,
      height: media.height,
    })
    .from(media)
    .where(and(eq(media.businessId, businessId), inArray(media.purpose, ["logo", "business_photo"])))
    .orderBy(asc(media.createdAt));
  const photo = (row: (typeof rows)[number]): PublicPhoto => ({
    url: fileUrl(row.storageKey),
    width: row.width,
    height: row.height,
  });
  const logo = rows.find((row) => row.purpose === "logo" && row.id === logoMediaId);
  return {
    logo: logo ? photo(logo) : null,
    photos: rows.filter((row) => row.purpose === "business_photo").map(photo),
  };
}

/** The union of the weekly shifts of everyone still working there. */
async function publicWeek(businessId: string): Promise<Week> {
  const shifts = await db
    .select({
      weekday: workingHours.weekday,
      startMinute: workingHours.startMinute,
      endMinute: workingHours.endMinute,
    })
    .from(workingHours)
    .innerJoin(memberships, eq(memberships.id, workingHours.membershipId))
    .where(and(eq(workingHours.businessId, businessId), inArray(memberships.status, ACTING)));
  return mergeWeek(shifts);
}

/** Active services in the order the business arranged them. */
async function publicServices(businessId: string): Promise<PublicService[]> {
  return db
    .select({
      id: services.id,
      name: services.name,
      description: services.description,
      groupName: services.groupName,
      durationMinutes: services.durationMinutes,
      locationType: services.locationType,
      priceStudio: services.priceStudio,
      priceClientPlace: services.priceClientPlace,
      currency: services.currency,
    })
    .from(services)
    .where(and(eq(services.businessId, businessId), eq(services.status, "active")))
    .orderBy(asc(services.sortOrder), asc(services.createdAt));
}

/** A salon's page at /slug. Null when there is no such active salon. */
export async function loadPublicBusinessPage(rawSlug: string): Promise<PublicBusinessPage | null> {
  const slug = normaliseSlug(rawSlug);
  if (!slug) return null;

  const [business] = await db
    .select({
      id: businesses.id,
      name: businesses.name,
      slug: businesses.slug,
      category: businesses.category,
      about: businesses.about,
      phone: businesses.phone,
      timeZone: businesses.timeZone,
      instagram: businesses.instagram,
      tiktok: businesses.tiktok,
      logoMediaId: businesses.logoMediaId,
    })
    .from(businesses)
    .where(
      and(eq(businesses.slug, slug), eq(businesses.kind, "salon"), eq(businesses.status, "active")),
    )
    .limit(1);
  if (!business?.slug) return null;

  // Team: members who have a professional profile, in the order they joined.
  const team = await db
    .select({ displayName: professionalProfiles.displayName, handle: professionalProfiles.handle })
    .from(memberships)
    .innerJoin(professionalProfiles, eq(professionalProfiles.userId, memberships.userId))
    .where(and(eq(memberships.businessId, business.id), inArray(memberships.status, ACTING)))
    .orderBy(asc(memberships.startedAt));

  const { instagram, tiktok, logoMediaId, ...rest } = business;
  return {
    ...rest,
    slug: business.slug,
    social: { instagram, tiktok },
    week: await publicWeek(business.id),
    pictures: await publicPhotos(business.id, logoMediaId),
    locations: await publicLocations(business.id),
    services: await publicServices(business.id),
    team,
  };
}

/**
 * A professional's own page at /@handle (D16): permanent, whichever salon she
 * works at. Lists every place she can be booked.
 */
export async function loadPublicProfilePage(rawHandle: string): Promise<PublicProfilePage | null> {
  const handle = normaliseSlug(rawHandle);
  if (!handle) return null;

  const [profile] = await db
    .select({
      userId: professionalProfiles.userId,
      handle: professionalProfiles.handle,
      displayName: professionalProfiles.displayName,
      bio: professionalProfiles.bio,
    })
    .from(professionalProfiles)
    .where(eq(professionalProfiles.handle, handle))
    .limit(1);
  if (!profile) return null;

  const rows = await db
    .select({
      businessId: businesses.id,
      kind: businesses.kind,
      name: businesses.name,
      slug: businesses.slug,
      phone: businesses.phone,
      timeZone: businesses.timeZone,
      instagram: businesses.instagram,
      tiktok: businesses.tiktok,
      logoMediaId: businesses.logoMediaId,
    })
    .from(memberships)
    .innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(
      and(
        eq(memberships.userId, profile.userId),
        inArray(memberships.status, ACTING),
        eq(businesses.status, "active"),
      ),
    )
    .orderBy(asc(memberships.startedAt));

  const places: PublicPlace[] = [];
  for (const row of rows) {
    if (row.kind === "salon") {
      if (row.slug) places.push({ kind: "salon", businessId: row.businessId, name: row.name, slug: row.slug });
    } else {
      const [location] = await publicLocations(row.businessId);
      places.push({
        kind: "independent",
        businessId: row.businessId,
        location: location ?? null,
        phone: row.phone,
        timeZone: row.timeZone,
        social: { instagram: row.instagram, tiktok: row.tiktok },
        week: await publicWeek(row.businessId),
        pictures: await publicPhotos(row.businessId, row.logoMediaId),
        services: await publicServices(row.businessId),
      });
    }
  }

  // Her own practice first: on her own page it is the main way to book her.
  places.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "independent" ? -1 : 1));

  return { ...profile, places };
}
