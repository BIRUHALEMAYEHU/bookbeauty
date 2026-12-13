import { readLocalFile } from "@/integrations/storage";

/**
 * Serves photos saved on a developer's machine. With a bucket configured
 * (always, in production) photos load from the bucket and this finds nothing.
 */
export async function GET(_request: Request, { params }: RouteContext<"/media/[...key]">) {
  const { key } = await params;
  const file = await readLocalFile(key.join("/"));
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file), {
    headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" },
  });
}
