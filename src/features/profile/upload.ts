import { RESTRICTED_ACCOUNT } from "@/features/safety/types";
import { OFFLINE } from "@/lib/call-action";
import type { ProfileImageKind } from "./schema";
import { PROFILE_IMAGES_BUCKET } from "./types";

/** Largest photo we'll try to read (it's resized before upload). */
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
/** Matches the bucket's limit. */
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export const ACCEPTED_IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/gif,image/avif";

const targets: Record<ProfileImageKind, { width: number; height: number }> = {
  avatar: { width: 512, height: 512 },
  cover: { width: 1800, height: 600 },
};

export class ImageUploadError extends Error {}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Center-crops and resizes a photo for its slot, and re-encodes it. Re-encoding
 * drops embedded metadata such as GPS location, and the output is a plain
 * raster image (never SVG or anything that can carry script).
 */
export async function prepareImage(file: File, kind: ProfileImageKind) {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new ImageUploadError("Choose a JPEG, PNG or WebP image.");
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new ImageUploadError("That image is over 15 MB. Choose a smaller one.");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageUploadError("We couldn't read that image. Try a JPEG or PNG.");
  }

  const target = targets[kind];
  // Crop window in source pixels, centered, with the target aspect ratio.
  const aspect = target.width / target.height;
  const cropWidth = Math.min(bitmap.width, bitmap.height * aspect);
  const cropHeight = cropWidth / aspect;
  // Downscale to the target size, never upscale.
  const outWidth = Math.max(1, Math.round(Math.min(target.width, cropWidth)));
  const outHeight = Math.max(1, Math.round(outWidth / aspect));

  const canvas = document.createElement("canvas");
  canvas.width = outWidth;
  canvas.height = outHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new ImageUploadError("Your browser couldn't process that image.");
  context.imageSmoothingQuality = "high";
  context.drawImage(
    bitmap,
    (bitmap.width - cropWidth) / 2,
    (bitmap.height - cropHeight) / 2,
    cropWidth,
    cropHeight,
    0,
    0,
    outWidth,
    outHeight,
  );
  bitmap.close();

  // WebP where supported; older Safari falls back to JPEG.
  let blob = await canvasToBlob(canvas, "image/webp", 0.86);
  if (!blob || blob.type !== "image/webp") blob = await canvasToBlob(canvas, "image/jpeg", 0.88);
  if (!blob) throw new ImageUploadError("Your browser couldn't process that image.");
  if (blob.size > MAX_UPLOAD_BYTES) throw new ImageUploadError("That image is too large.");
  return blob;
}

/**
 * Uploads straight from the browser to the user's own folder. Storage policies
 * reject writes anywhere else, so this can't touch another user's files.
 */
export async function uploadProfileImage(userId: string, kind: ProfileImageKind, file: File) {
  const blob = await prepareImage(file, kind);
  const extension = blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${kind}-${Date.now()}.${extension}`;

  // Large, so it's only loaded once something is uploaded.
  const { createClient } = await import("@/lib/supabase/client").catch(() => {
    throw new ImageUploadError(OFFLINE);
  });
  const { error } = await createClient().storage.from(PROFILE_IMAGES_BUCKET).upload(path, blob, {
    contentType: blob.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) {
    // The person's own folder only refuses them while moderators limit the account.
    const refused = "statusCode" in error && String(error.statusCode) === "403";
    throw new ImageUploadError(
      refused ? RESTRICTED_ACCOUNT : "The upload failed. Check your connection and try again.",
    );
  }
  return path;
}
