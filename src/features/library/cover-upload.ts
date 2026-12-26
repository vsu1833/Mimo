import "server-only";
import { imageSize } from "@/features/enrichment/image-info";
import { sniffMime } from "@/features/library/files";
import { logger } from "@/lib/logger";
import type { createClient } from "@/lib/supabase/server";

/**
 * Uploaded covers of collections and maps. The browser uploads to a path the
 * server chose; others only ever see a file that was checked here.
 */

type Db = Awaited<ReturnType<typeof createClient>>;

const COVER_MAX_BYTES = 8 * 1024 * 1024;
const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];
const uploadName = /^(cover-)?[a-z0-9-]{8,40}\.(webp|jpg|png)$/;

export const COVER_EXTENSIONS = ["webp", "jpg", "png"] as const;
export type CoverExtension = (typeof COVER_EXTENSIONS)[number];

export interface UploadedCover {
  cover_path: string;
  cover_mime: string;
  cover_width: number | null;
  cover_height: number | null;
}

/** What a stored cover really is, or null if others shouldn't be shown it. */
export async function readCover(
  db: Db,
  bucketName: string,
  path: string,
): Promise<UploadedCover | null> {
  const { data: file } = await db.storage.from(bucketName).download(path);
  const bytes = file ? new Uint8Array(await file.arrayBuffer()) : null;
  const mime = bytes ? sniffMime(bytes.subarray(0, 32)) : null;
  if (!bytes || bytes.length > COVER_MAX_BYTES || !mime || !COVER_TYPES.includes(mime)) return null;
  const size = imageSize(bytes);
  const valid = (value?: number) =>
    value && Number.isInteger(value) && value <= 20000 ? value : null;
  return {
    cover_path: path,
    cover_mime: mime,
    cover_width: valid(size?.width),
    cover_height: valid(size?.height),
  };
}

/** Checks an upload: a real JPEG, PNG or WebP under 8 MB, in this folder. */
export async function checkUploadedCover(
  db: Db,
  bucketName: string,
  folder: string,
  path: unknown,
): Promise<{ ok: true; cover: UploadedCover } | { ok: false; error: string }> {
  const name =
    typeof path === "string" && path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : "";
  if (typeof path !== "string" || !uploadName.test(name)) {
    return { ok: false, error: "That image couldn't be used." };
  }
  const cover = await readCover(db, bucketName, path);
  if (cover) return { ok: true, cover };
  await db.storage.from(bucketName).remove([path]);
  return { ok: false, error: "Covers must be a JPEG, PNG or WebP under 8 MB." };
}

/** Removes the uploaded covers in a folder, except `keep`. */
export async function removeCovers(db: Db, bucketName: string, folder: string, keep?: string) {
  const bucket = db.storage.from(bucketName);
  const { data } = await bucket.list(folder, { limit: 100 });
  const stale = (data ?? []).map((file) => `${folder}/${file.name}`).filter((p) => p !== keep);
  if (!stale.length) return;
  const { error } = await bucket.remove(stale);
  if (error) logger.error("Covers: removing files failed", { bucket: bucketName });
}
