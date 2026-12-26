import "server-only";
import { randomUUID } from "node:crypto";
import { imageSize } from "@/features/enrichment/image-info";
import { safeFetch } from "@/features/enrichment/net/safe-fetch";
import { sniffMime } from "@/features/library/files";
import { ITEM_ASSETS_BUCKET } from "@/features/library/storage";
import { thumbnailCredit, type LibraryItem } from "@/features/library/types";
import type { createClient } from "@/lib/supabase/server";
import { PUBLICATION_MEDIA_BUCKET } from "./storage";

/** Pictures of posts: approved copies in their own bucket, apart from the private originals. */

export type Db = Awaited<ReturnType<typeof createClient>>;

export const MEDIA_MAX_BYTES = 8 * 1024 * 1024;
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type MediaMime = (typeof MEDIA_TYPES)[number];
const EXTENSIONS: Record<MediaMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function mediaPath(userId: string, publicationId: string, mime: MediaMime) {
  return `${userId}/${publicationId}/${randomUUID()}.${EXTENSIONS[mime]}`;
}

/** The saved item's cover bytes: its stored preview, else its preview link. */
async function readItemCover(db: Db, userId: string, item: LibraryItem) {
  const thumb = item.files.find((file) => file.kind === "thumbnail");
  if (thumb) {
    const { data: asset } = await db
      .from("item_assets")
      .select("storage_path")
      .eq("id", thumb.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!asset) return null;
    const { data, error } = await db.storage.from(ITEM_ASSETS_BUCKET).download(asset.storage_path);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  }
  if (item.thumbnailUrl) {
    const response = await safeFetch(item.thumbnailUrl, {
      maxBytes: MEDIA_MAX_BYTES,
      timeoutMs: 8000,
      accept: "image/webp,image/jpeg,image/png,image/gif;q=0.8",
    }).catch(() => null);
    return response ? new Uint8Array(response.body) : null;
  }
  return null;
}

/** Records a picture that's in the bucket already; takes it out again when that fails. */
export async function insertMedia(
  db: Db,
  publicationId: string,
  path: string,
  bytes: Uint8Array,
  mime: MediaMime,
  size: { width: number; height: number } | null,
  /** Whose picture it is; none for one the author uploaded for this. */
  credit: { text: string; url: string | null } | null = null,
) {
  const valid = (value: number | undefined) =>
    value && Number.isInteger(value) && value > 0 && value <= 20000 ? value : null;
  const { data, error } = await db
    .from("publication_media")
    .insert({
      publication_id: publicationId,
      storage_path: path,
      mime_type: mime,
      byte_size: bytes.length,
      width: valid(size?.width),
      height: valid(size?.height),
      credit: credit?.text.slice(0, 300) ?? null,
      credit_url: credit?.url ?? null,
    })
    .select("id")
    .single();
  if (error) {
    await db.storage.from(PUBLICATION_MEDIA_BUCKET).remove([path]);
    throw error;
  }
  return data.id;
}

/**
 * Copies the saved item's cover into the post's own public folder, with whose
 * picture it is. The private original stays where it is; its path is never
 * exposed.
 */
export async function copyItemCover(
  db: Db,
  userId: string,
  publicationId: string,
  item: LibraryItem,
) {
  const bytes = await readItemCover(db, userId, item);
  const mime = bytes ? sniffMime(bytes.subarray(0, 32)) : null;
  if (
    !bytes ||
    bytes.length > MEDIA_MAX_BYTES ||
    !mime ||
    !MEDIA_TYPES.includes(mime as MediaMime)
  ) {
    return null;
  }
  const path = mediaPath(userId, publicationId, mime as MediaMime);
  const { error } = await db.storage
    .from(PUBLICATION_MEDIA_BUCKET)
    .upload(path, bytes, { contentType: mime, upsert: false });
  if (error) throw error;
  return insertMedia(
    db,
    publicationId,
    path,
    bytes,
    mime as MediaMime,
    imageSize(bytes),
    thumbnailCredit(item),
  );
}

/**
 * Removes a post's pictures, except `keepId`. Throws when it can't: the
 * picture would still be public, which its owner has to know.
 */
export async function removeMedia(db: Db, userId: string, publicationId: string, keepId?: string) {
  const { data, error } = await db
    .from("publication_media")
    .select("id, storage_path")
    .eq("publication_id", publicationId)
    .eq("user_id", userId);
  if (error) throw error;
  const stale = data.filter((media) => media.id !== keepId);
  if (!stale.length) return;
  const { error: deleteError } = await db
    .from("publication_media")
    .delete()
    .in(
      "id",
      stale.map((media) => media.id),
    )
    .eq("user_id", userId);
  if (deleteError) throw deleteError;
  await db.storage.from(PUBLICATION_MEDIA_BUCKET).remove(stale.map((media) => media.storage_path));
}
