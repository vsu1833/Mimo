import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { logger } from "@/lib/logger";
import { createAnonymousClient, createClient } from "@/lib/supabase/server";

/**
 * How a public picture is kept: the browser that loaded it may show it again
 * for a few minutes without asking, so moving between pages doesn't fetch the
 * same pictures over and over. Caches shared by several people check back
 * every time, so one that isn't public any more is never handed to anyone new.
 */
export const PUBLIC_PICTURE_CACHE = "public, max-age=300, s-maxage=0, must-revalidate";

type Db = Awaited<ReturnType<typeof createClient>>;
interface CoverFile {
  storage_path: string;
  mime_type: string;
  is_public: boolean;
}

/**
 * Serves an uploaded cover (of a collection or a map) by the id of what it's
 * of; storage paths are never exposed. `find` asks the database, which only
 * answers for published ones or the caller's own. Checked on every request.
 */
export async function serveCover(
  request: NextRequest,
  /** Where such covers are kept, which can depend on the path. */
  where: string | ((path: string) => string),
  id: string | null,
  find: (db: Db, id: string) => PromiseLike<{ data: CoverFile[] | null }>,
) {
  const noStore = { "Cache-Control": "private, no-store" };
  const notFound = () =>
    NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
  if (!id) return notFound();

  // Public covers first, with no session involved; then the owner's own.
  let supabase = await createAnonymousClient();
  let { data } = await find(supabase, id);
  if (!data?.length) {
    supabase = await createClient();
    ({ data } = await find(supabase, id));
  }
  const file = data?.[0];
  if (!file) return notFound();

  // Each upload gets its own random file name, so the name identifies the bytes.
  const name = file.storage_path.split("/").pop()?.split(".")[0] ?? id;
  const etag = `"${name}"`;
  const cache: Record<string, string> = file.is_public
    ? { "Cache-Control": PUBLIC_PICTURE_CACHE, ETag: etag }
    : { ...noStore, Vary: "Cookie" };
  if (file.is_public && request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: cache });
  }

  const bucket = typeof where === "string" ? where : where(file.storage_path);
  const { data: blob, error } = await supabase.storage.from(bucket).download(file.storage_path);
  if (error || !blob) {
    logger.error("Cover download failed", { bucket, message: error?.message });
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
