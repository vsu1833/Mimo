import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/features/profile/data";
import { ITEM_ASSETS_BUCKET } from "@/features/library/storage";
import { safeFileName } from "@/features/library/files";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

/**
 * Serves one of the signed-in user's own files. Nothing in the item-assets
 * bucket is public: this route checks the session and ownership (and Row
 * Level Security checks again), then
 * - streams small card thumbnails, cached privately by the browser, or
 * - redirects to a storage link that expires after 60 seconds, for opening
 *   or downloading the original.
 */
export async function GET(request: NextRequest, context: RouteContext<"/api/library/assets/[id]">) {
  const { id } = await context.params;
  const noStore = { "Cache-Control": "private, no-store" };

  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
  }
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to view this file." },
      { status: 401, headers: noStore },
    );
  }

  const supabase = await createClient();
  const { data: asset } = await supabase
    .from("item_assets")
    .select("storage_path, kind, mime_type, file_name")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  // Someone else's file looks exactly like a missing one.
  if (!asset) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });

  const download = request.nextUrl.searchParams.get("download") === "1";
  const bucket = supabase.storage.from(ITEM_ASSETS_BUCKET);

  if (asset.kind === "thumbnail" && !download) {
    const { data: file, error } = await bucket.download(asset.storage_path);
    if (error || !file) {
      logger.error("Library: thumbnail download failed", { message: error?.message });
      return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
    }
    return new Response(file, {
      headers: {
        "Content-Type": asset.mime_type,
        // Files never change at a given path, so the browser can keep it.
        "Cache-Control": "private, max-age=86400, immutable",
        Vary: "Cookie",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  }

  const { data, error } = await bucket.createSignedUrl(
    asset.storage_path,
    60,
    download ? { download: safeFileName(asset.file_name ?? "file") } : undefined,
  );
  if (error || !data) {
    logger.error("Library: signing a file link failed", { message: error?.message });
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
  }
  return NextResponse.redirect(data.signedUrl, { status: 303, headers: noStore });
}
