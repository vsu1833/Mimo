/**
 * Rules for files saved to the library. Shared by the browser (early, friendly
 * errors) and the server (the checks that count). The server also reads each
 * file's first bytes, so a renamed file can't pass as an image or PDF.
 */

export const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
] as const;
export const PDF_MIME_TYPE = "application/pdf";
export const THUMBNAIL_MIME_TYPES = ["image/webp", "image/jpeg"] as const;

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;

export type UploadKind = "image" | "pdf";
export type AllowedMime = (typeof IMAGE_MIME_TYPES)[number] | typeof PDF_MIME_TYPE;

export const ACCEPT: Record<UploadKind, string> = {
  image: IMAGE_MIME_TYPES.join(","),
  pdf: PDF_MIME_TYPE,
};

const EXTENSIONS: Record<AllowedMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "application/pdf": "pdf",
};

export function extensionFor(mime: AllowedMime) {
  return EXTENSIONS[mime];
}

export function isAllowedMime(kind: UploadKind, mime: string): mime is AllowedMime {
  return kind === "pdf"
    ? mime === PDF_MIME_TYPE
    : (IMAGE_MIME_TYPES as readonly string[]).includes(mime);
}

export function maxBytes(kind: UploadKind) {
  return kind === "pdf" ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

/** Why a file can't be saved, or null when it's fine. */
export function fileProblem(kind: UploadKind, file: { type: string; size: number; name?: string }) {
  if (file.size === 0) return "That file is empty.";
  if (kind === "image") {
    if (/hei[cf]$/i.test(file.type) || /\.hei[cf]$/i.test(file.name ?? "")) {
      return "HEIC photos aren't supported yet. Export it as JPEG or PNG and try again.";
    }
    if (!isAllowedMime("image", file.type)) {
      return "Choose a JPEG, PNG, WebP, GIF or AVIF image.";
    }
  } else if (!isAllowedMime("pdf", file.type)) {
    return "Choose a PDF file.";
  }
  const limit = maxBytes(kind);
  if (file.size > limit) {
    // Rounded up, so a file just over the limit doesn't seem to be exactly at it.
    const size = formatBytes(Math.max(file.size, limit * 1.005));
    return `That file is ${size}. The limit is ${formatBytes(limit)}.`;
  }
  return null;
}

/** Identifies a file from its first bytes. Returns null for anything not allowed. */
export function sniffMime(bytes: Uint8Array): AllowedMime | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)
  ) {
    return "image/png";
  }
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(ascii(0, 6))) return "image/gif";
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (bytes.length >= 12 && ascii(4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(8, 12))) {
    return "image/avif";
  }
  if (bytes.length >= 5 && ascii(0, 5) === "%PDF-") return "application/pdf";
  return null;
}

/** "Screenshot_2026-12-19 at 10.02.11.png" → "Screenshot 2026-12-19 at 10.02.11" */
export function titleFromFileName(name: string) {
  const base = name
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ");
  return base.trim().slice(0, 300);
}

/** Pasted screenshots arrive as "image.png"; give them a nicer name. */
export function looksLikeScreenshot(name: string) {
  return /^(image|screenshot|screen shot|capture)/i.test(name);
}

/** Keeps a file name safe to show and to offer as a download name. */
export function safeFileName(name: string) {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f/\\]+/g, "")
    .replace(/["<>:|?*]+/g, "")
    .trim();
  return (cleaned || "file").slice(0, 200);
}
