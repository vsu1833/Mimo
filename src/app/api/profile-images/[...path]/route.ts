import { NextResponse, type NextRequest } from "next/server";
import { sniffMime } from "@/features/library/files";
import { PROFILE_IMAGES_BUCKET } from "@/features/profile/types";
import { PUBLIC_PICTURE_CACHE } from "@/lib/serve-cover";
import { createAnonymousClient, createClient } from "@/lib/supabase/server";

const FOLDER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FILE = /^[a-z0-9][a-z0-9._-]{0,120}$/i;
const TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

/**
 * Profile photos and covers. Storage only hands out an image that a visible
 * profile is using, or the caller's own, so a suspended account's pictures
 * can't be opened by their address. Each upload has its own file name; a
 * browser may reuse one for a few minutes before asking again.
 */
export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/profile-images/[...path]">,
) {
  const { path } = await context.params;
  const noStore = { "Cache-Control": "private, no-store" };
  const notFound = () =>
    NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
  const [folder, file] = path;
  if (path.length !== 2 || !FOLDER.test(folder) || !FILE.test(file)) return notFound();
  const name = `${folder}/${file}`;

  // Visible to anyone first, with no session involved; then the owner's own.
  let isPublic = true;
  let { data: blob } = await (
    await createAnonymousClient()
  ).storage
    .from(PROFILE_IMAGES_BUCKET)
    .download(name);
  if (!blob) {
    isPublic = false;
    ({ data: blob } = await (
      await createClient()
    ).storage
      .from(PROFILE_IMAGES_BUCKET)
      .download(name));
  }
  if (!blob) return notFound();

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const type = sniffMime(bytes.subarray(0, 32));
  if (!type || !TYPES.includes(type)) return notFound();

  const etag = `"${file}"`;
  const cache: Record<string, string> = isPublic
    ? { "Cache-Control": PUBLIC_PICTURE_CACHE, ETag: etag }
    : { ...noStore, Vary: "Cookie" };
  if (isPublic && request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: cache });
  }
  return new Response(bytes, {
    headers: {
      ...cache,
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
  });
}
