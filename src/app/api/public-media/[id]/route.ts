import { NextResponse, type NextRequest } from "next/server";
import { PUBLICATION_MEDIA_BUCKET } from "@/features/publishing/storage";
import { logger } from "@/lib/logger";
import { PUBLIC_PICTURE_CACHE } from "@/lib/serve-cover";
import { createAnonymousClient, createClient } from "@/lib/supabase/server";

/**
 * Serves an approved recommendation image by its id (storage paths are never
 * exposed). Anyone may load an image of a published recommendation; owners
 * may also load images of their unpublished ones. Visibility is checked on
 * every request, so one that was unpublished or deleted isn't handed out again.
 */
export async function GET(request: NextRequest, context: RouteContext<"/api/public-media/[id]">) {
  const { id } = await context.params;
  const noStore = { "Cache-Control": "private, no-store" };
  const notFound = () =>
    NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return notFound();
  }

  // Public images first, with no session involved; then the owner's own.
  let supabase = await createAnonymousClient();
  let { data } = await supabase.rpc("publication_media_file", { p_media_id: id });
  if (!data?.length) {
    supabase = await createClient();
    ({ data } = await supabase.rpc("publication_media_file", { p_media_id: id }));
  }
  const file = data?.[0];
  if (!file) return notFound();

  const etag = `"${id}"`;
  const cache: Record<string, string> = file.is_public
    ? { "Cache-Control": PUBLIC_PICTURE_CACHE, ETag: etag }
    : { ...noStore, Vary: "Cookie" };

  if (file.is_public && request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: cache });
  }

  const { data: blob, error: downloadError } = await supabase.storage
    .from(PUBLICATION_MEDIA_BUCKET)
    .download(file.storage_path);
  if (downloadError || !blob) {
    logger.error("Publishing: image download failed", { message: downloadError?.message });
    return notFound();
  }
  return new Response(blob, {
    headers: {
      ...cache,
      "Content-Type": file.mime_type,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
  });
}
