import { NextResponse } from "next/server";
import { getSessionUser } from "@/features/profile/data";
import { collectionCoverBucket } from "@/features/library/storage";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

/**
 * Serves the uploaded cover of one of the signed-in user's collections.
 * Covers live in private buckets; this route checks the session and
 * ownership (Row Level Security checks again) before streaming.
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/api/library/collections/[id]/cover">,
) {
  const { id } = await context.params;
  const noStore = { "Cache-Control": "private, no-store" };
  const notFound = () =>
    NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });

  if (!/^[0-9a-f-]{36}$/i.test(id)) return notFound();
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to view this image." },
      { status: 401, headers: noStore },
    );
  }

  const supabase = await createClient();
  const { data: collection } = await supabase
    .from("collections")
    .select("cover_path")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  // Someone else's collection looks exactly like a missing one.
  if (!collection?.cover_path) return notFound();

  const { data: file, error } = await supabase.storage
    .from(collectionCoverBucket(collection.cover_path))
    .download(collection.cover_path);
  if (error || !file) {
    logger.error("Library: cover download failed", { message: error?.message });
    return notFound();
  }
  const ext = collection.cover_path.split(".").pop();
  return new Response(file, {
    headers: {
      "Content-Type": ext === "png" ? "image/png" : ext === "jpg" ? "image/jpeg" : "image/webp",
      // The URL carries a version that changes with the cover, so it can be kept.
      "Cache-Control": "private, max-age=86400, immutable",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
