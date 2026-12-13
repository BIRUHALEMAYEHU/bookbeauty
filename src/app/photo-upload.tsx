"use client";

import { startTransition, useActionState, useRef } from "react";
import { Icon } from "@/app/icons";
import type { PhotoFormState } from "@/modules/media/actions";

/** Longest side sent to the server. It makes the final, smaller copy itself. */
const SEND_EDGE = 2000;

/**
 * Shrinks a phone photo before upload, so it goes quickly on a weak
 * connection and fits the server's size limit. The browser turns the picture
 * the right way up while drawing it. If anything fails, the original is sent.
 */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, SEND_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export type PhotoUploadText = {
  choose: string;
  uploading: string;
  /** One message per error code from the server. */
  errors: Record<string, string>;
};

/** A button that picks a photo and uploads it straight away. Text comes from the server (F06). */
export function PhotoUpload({
  action,
  text,
  className = "btn btn-quiet",
}: {
  action: (state: PhotoFormState, formData: FormData) => Promise<PhotoFormState>;
  text: PhotoUploadText;
  className?: string;
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  const input = useRef<HTMLInputElement>(null);

  async function chosen(file: File | undefined) {
    if (!file) return;
    const body = new FormData();
    body.set("photo", await shrink(file), "photo.jpg");
    startTransition(() => dispatch(body));
    if (input.current) input.current.value = "";
  }

  return (
    <div className="space-y-2">
      <label className={`${className} ${pending ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
        <Icon name="photo" width={18} height={18} />
        {pending ? text.uploading : text.choose}
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={pending}
          onChange={(event) => chosen(event.target.files?.[0])}
        />
      </label>
      {state.error && !pending ? (
        <p className="text-sm text-danger" role="alert">
          {text.errors[state.error] ?? text.errors.not_an_image}
        </p>
      ) : null}
    </div>
  );
}
