import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import { appUrl, env, localStorageAllowed, remoteStorageConfigured } from "@/env";

/**
 * The only way the platform stores files (technical plan Section 2): any
 * S3-compatible bucket, Cloudflare R2 proposed. Without a bucket, files go to
 * `.data/uploads` on a developer's machine and stay in memory in tests.
 * Keys are made by us (never from a file name a user chose).
 */

const memory = new Map<string, Buffer>();
const LOCAL_ROOT = path.join(process.cwd(), ".data", "uploads");
const SAFE_KEY = /^[a-z0-9][a-z0-9/_-]*\.[a-z0-9]+$/;

function checkKey(key: string) {
  if (!SAFE_KEY.test(key) || key.includes("..") || key.includes("//")) throw new Error(`Unsafe storage key: ${key}`);
}

let client: AwsClient | null = null;
function bucket() {
  client ??= new AwsClient({
    accessKeyId: env.STORAGE_ACCESS_KEY_ID!,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY!,
    service: "s3",
    region: env.STORAGE_REGION,
  });
  return client;
}

function objectUrl(key: string) {
  return `${env.STORAGE_ENDPOINT!.replace(/\/$/, "")}/${env.STORAGE_BUCKET}/${key}`;
}

export async function putFile(key: string, body: Buffer, contentType: string): Promise<void> {
  checkKey(key);
  if (remoteStorageConfigured()) {
    const response = await bucket().fetch(objectUrl(key), {
      method: "PUT",
      body: new Uint8Array(body),
      headers: {
        "content-type": contentType,
        // Keys never change content, so browsers and Cloudflare may keep them for a year.
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
    if (!response.ok) throw new Error(`Storage refused the file (${response.status})`);
    return;
  }
  if (!localStorageAllowed()) throw new Error("Photo storage is not configured");
  if (env.NODE_ENV === "test") {
    memory.set(key, body);
    return;
  }
  const file = path.join(LOCAL_ROOT, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

export async function deleteFile(key: string): Promise<void> {
  checkKey(key);
  if (remoteStorageConfigured()) {
    const response = await bucket().fetch(objectUrl(key), { method: "DELETE" });
    // A file already gone is what we wanted.
    if (!response.ok && response.status !== 404) throw new Error(`Storage refused to delete (${response.status})`);
    return;
  }
  if (env.NODE_ENV === "test") {
    memory.delete(key);
    return;
  }
  if (!localStorageAllowed()) return;
  await rm(path.join(LOCAL_ROOT, key), { force: true });
}

/** Where a browser loads the file from. */
export function fileUrl(key: string): string {
  if (remoteStorageConfigured()) return `${env.STORAGE_PUBLIC_URL!.replace(/\/$/, "")}/${key}`;
  return appUrl(`/media/${key}`);
}

/** A locally stored file, for the route that serves them on this computer. Null when missing or unsafe. */
export async function readLocalFile(key: string): Promise<Buffer | null> {
  if (remoteStorageConfigured() || !localStorageAllowed()) return null;
  try {
    checkKey(key);
  } catch {
    return null;
  }
  if (env.NODE_ENV === "test") return memory.get(key) ?? null;
  try {
    return await readFile(path.join(LOCAL_ROOT, key));
  } catch {
    return null;
  }
}

/** Files kept in memory during tests. */
export function storedKeys(): string[] {
  return [...memory.keys()];
}
