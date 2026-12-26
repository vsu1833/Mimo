import { OFFLINE, SESSION_ENDED } from "@/lib/call-action";
import { getSupabaseConfig } from "@/lib/env";
import { extensionFor, type AllowedMime } from "./files";
import { ITEM_ASSETS_BUCKET, uploadPaths } from "./storage";

/**
 * Browser side of saving a file. Files go straight from the browser into the
 * user's own private folder (`<user id>/<upload id>/`); storage policies
 * reject writes anywhere else. The server then verifies them before saving.
 */

/** Longest side of the card preview, in pixels. */
const THUMBNAIL_MAX = 800;

export class UploadError extends Error {}

export interface ImageInfo {
  width: number;
  height: number;
  /** Small re-encoded preview for cards. Missing if the browser can't decode the image. */
  thumbnail: Blob | null;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Reads an image's size and makes a small preview. Never throws. */
export async function readImage(file: Blob, maxSide = THUMBNAIL_MAX): Promise<ImageInfo | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const { width, height } = bitmap;
  try {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return { width, height, thumbnail: null };
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // WebP where supported; older Safari falls back to JPEG.
    let thumbnail = await canvasToBlob(canvas, "image/webp", 0.82);
    if (!thumbnail || thumbnail.type !== "image/webp") {
      thumbnail = await canvasToBlob(canvas, "image/jpeg", 0.85);
    }
    return { width, height, thumbnail };
  } catch {
    return { width, height, thumbnail: null };
  } finally {
    bitmap.close();
  }
}

/**
 * Who is signed in. What knows that is large, so it's only loaded once
 * something is uploaded, not with every page that could.
 */
async function currentSession() {
  const { createClient } = await import("@/lib/supabase/client").catch(() => {
    throw new UploadError(OFFLINE);
  });
  const { data } = await createClient().auth.getSession();
  if (!data.session) throw new UploadError(SESSION_ENDED);
  return data.session;
}

/** Uploads one file with progress events. Resolves when storage has it. */
function putObject(
  path: string,
  body: Blob,
  contentType: string,
  token: string,
  onProgress: (loaded: number) => void,
  signal: AbortSignal,
  bucket: string = ITEM_ASSETS_BUCKET,
) {
  const { url, publishableKey } = getSupabaseConfig();
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");

  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${url}/storage/v1/object/${bucket}/${encodedPath}`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", publishableKey);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.setRequestHeader("Cache-Control", "max-age=31536000");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      if (xhr.status === 413) return reject(new UploadError("That file is too large to upload."));
      if (xhr.status === 401 || xhr.status === 403) {
        return reject(new UploadError(SESSION_ENDED));
      }
      if (xhr.status === 415 || xhr.status === 400) {
        return reject(new UploadError("That file type isn't supported."));
      }
      reject(new UploadError("The upload failed. Please try again."));
    };
    xhr.onerror = () =>
      reject(new UploadError("The upload failed. Check your connection and try again."));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

export interface UploadedFile {
  width?: number;
  height?: number;
}

/**
 * Uploads a file (and, for images, its preview) to a new private folder.
 * The caller picks the folder's id (`crypto.randomUUID()`) so it can clean up
 * after a cancelled or failed upload.
 * `onProgress` receives a fraction from 0 to 1.
 */
export async function uploadFile(
  uploadId: string,
  file: File,
  mime: AllowedMime,
  image: ImageInfo | null,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<UploadedFile> {
  const session = await currentSession();

  const thumbnail = image?.thumbnail ?? null;
  const thumbExt = thumbnail ? (thumbnail.type === "image/webp" ? "webp" : "jpg") : undefined;
  const paths = uploadPaths(session.user.id, uploadId, extensionFor(mime), thumbExt);

  const total = file.size + (thumbnail?.size ?? 0);
  let thumbLoaded = 0;
  const report = (loaded: number) => onProgress(Math.min(1, (loaded + thumbLoaded) / total));

  if (thumbnail && paths.thumbnail) {
    await putObject(
      paths.thumbnail,
      thumbnail,
      thumbnail.type,
      session.access_token,
      (loaded) => onProgress(Math.min(1, loaded / total)),
      signal,
    );
    thumbLoaded = thumbnail.size;
  }
  await putObject(paths.original, file, mime, session.access_token, report, signal);

  return { width: image?.width, height: image?.height };
}

/** Longest side of an uploaded collection cover, in pixels. */
export const COVER_MAX = 1600;

/**
 * Uploads a ready-made image (e.g. a resized collection cover) to a path in
 * the user's own folder that the server handed out.
 */
export async function uploadToPath(
  path: string,
  body: Blob,
  signal?: AbortSignal,
  bucket: string = ITEM_ASSETS_BUCKET,
) {
  const session = await currentSession();
  await putObject(
    path,
    body,
    body.type,
    session.access_token,
    () => {},
    signal ?? new AbortController().signal,
    bucket,
  );
}
