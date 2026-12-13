"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { forBusiness } from "@/db/scope";
import { cacheTags } from "@/lib/cache-tags";
import { getSessionUser } from "@/modules/identity/session";
import { MAX_UPLOAD_BYTES, removePhoto, uploadPhoto, type PhotoPurpose } from "./photos";

export type PhotoFormState = { error?: string; saved?: boolean };

async function scopeFor(businessId: string) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return forBusiness(businessId, user.id);
}

/** Uploads one photo; `purpose` is bound by the form (logo or a photo of the place). */
export async function uploadPhotoAction(
  businessId: string,
  purpose: PhotoPurpose,
  _prev: PhotoFormState,
  formData: FormData,
): Promise<PhotoFormState> {
  const scope = await scopeFor(businessId);
  if (!scope) return { error: "forbidden" };

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "not_an_image" };
  if (file.size > MAX_UPLOAD_BYTES) return { error: "too_large" };

  const result = await uploadPhoto(scope, purpose, Buffer.from(await file.arrayBuffer()));
  if (!result.ok) return { error: result.error };
  updateTag(cacheTags.business(businessId));
  return { saved: true };
}

export async function removePhotoAction(businessId: string, mediaId: string) {
  const scope = await scopeFor(businessId);
  if (scope && (await removePhoto(scope, mediaId)).ok) updateTag(cacheTags.business(businessId));
  redirect(`/dashboard/${businessId}/page-settings#photos`);
}
