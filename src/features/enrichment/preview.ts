import "server-only";
import { randomUUID } from "node:crypto";
import { extensionFor, sniffMime } from "@/features/library/files";
import { ITEM_ASSETS_BUCKET } from "@/features/library/storage";
import type { createClient } from "@/lib/supabase/server";
import { imageSize } from "./image-info";
import { safeFetch } from "./net/safe-fetch";

/** Covers of saved things: each item gets its own copy, in its owner's private folder. */

type Db = Awaited<ReturnType<typeof createClient>>;

const MAX_PREVIEW_BYTES = 4 * 1024 * 1024;
/** Covers can be large and their hosts slow; nobody is waiting for the copy. */
const FOUND_TIMEOUT_MS = 30_000;

/** Copies a picture from the web to be an item's cover. Throws when it can't be reached. */
export async function storePreviewImage(
  db: Db,
  userId: string,
  itemId: string,
  imageUrl: string,
  timeoutMs = 8000,
) {
  const response = await safeFetch(imageUrl, {
    maxBytes: MAX_PREVIEW_BYTES,
    timeoutMs,
    accept: "image/webp,image/jpeg,image/png,image/gif;q=0.8",
  });
  return storePreviewBytes(db, userId, itemId, new Uint8Array(response.body));
}

/** Makes a picture an item's cover, in its owner's private folder. Null if it can't be one. */
export async function storePreviewBytes(db: Db, userId: string, itemId: string, bytes: Uint8Array) {
  const mime = sniffMime(bytes.subarray(0, 32));
  if (!mime || mime === "application/pdf" || mime === "image/avif") return null;
  const size = imageSize(bytes);
  if (!size || size.width < 32 || size.height < 32) return null;

  // The person may have chosen their own photo while this one was loading.
  const { data: chosen } = await db
    .from("item_assets")
    .select("id")
    .eq("item_id", itemId)
    .eq("kind", "thumbnail")
    .limit(1);
  if (chosen?.length) return null;

  const path = `${userId}/${itemId}/preview-${randomUUID().slice(0, 8)}.${extensionFor(mime)}`;
  const { error: uploadError } = await db.storage
    .from(ITEM_ASSETS_BUCKET)
    .upload(path, bytes, { contentType: mime, upsert: false });
  if (uploadError) throw new Error(`Preview upload failed: ${uploadError.message}`);
  const { error } = await db.from("item_assets").insert({
    item_id: itemId,
    kind: "thumbnail",
    storage_path: path,
    mime_type: mime,
    byte_size: bytes.length,
    width: size.width,
    height: size.height,
  });
  if (error) {
    await db.storage.from(ITEM_ASSETS_BUCKET).remove([path]);
    throw new Error(`Preview record failed: ${error.message}`);
  }
  return size;
}

/** The same picture, small enough to get here when the large one doesn't. */
const smaller = (url: string) =>
  url
    .replace(/^(https:\/\/static\.tvmaze\.com\/.*)\/original_untouched\//, "$1/medium_portrait/")
    .replace(/^(https:\/\/covers\.openlibrary\.org\/.*)-L\.jpg$/, "$1-M.jpg");

/** The poster or cover a search source has for something; a smaller one if need be. */
export function storeFoundPicture(db: Db, userId: string, itemId: string, imageUrl: string) {
  return storePreviewImage(db, userId, itemId, imageUrl, FOUND_TIMEOUT_MS).catch(
    (error: unknown) => {
      const other = smaller(imageUrl);
      if (other === imageUrl) throw error;
      return storePreviewImage(db, userId, itemId, other);
    },
  );
}
