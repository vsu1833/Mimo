"use server";

import { redirect } from "next/navigation";
import { fieldErrorsFrom, type FieldErrors } from "@/features/auth/schemas";
import { LOGIN_PATH } from "@/features/auth/routes";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";
import type { Json, TablesInsert } from "@/lib/supabase/database.types";
import { captureLink, savedBefore, type SavedBefore } from "./capture";
import {
  MAX_THUMBNAIL_BYTES,
  THUMBNAIL_MIME_TYPES,
  extensionFor,
  isAllowedMime,
  maxBytes,
  sniffMime,
  type AllowedMime,
} from "./files";
import {
  deriveTitle,
  linkSaveSchema,
  lockedFieldsFor,
  quickNoteSchema,
  uploadSaveSchema,
  type LinkSaveInput,
  type QuickNoteInput,
  type UploadSaveInput,
} from "./schema";
import { ITEM_ASSETS_BUCKET, uploadPaths } from "./storage";
import { scheduleEnrichment } from "@/features/enrichment/schedule";
import { viewerDataChanged } from "@/lib/server/viewer-cache";

/**
 * Save Anything: Server Actions that create new private items from a link,
 * an uploaded image or PDF, a note or a quote.
 *
 * - The owner always comes from the session (column default `auth.uid()`).
 * - Links are validated and normalized here; nothing is fetched from them.
 * - Files are uploaded by the browser into the user's own private folder
 *   (storage policies allow nothing else). Before they're linked to an item,
 *   this checks their size and reads their first bytes to confirm they really
 *   are the image or PDF they claim to be. Anything that fails is deleted.
 */

export type SaveResult =
  | { ok: true; id: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors }
  | { ok: false; error: string; duplicate: SavedBefore };

const SERVER_ERROR = "Something went wrong on our side. Please try again.";

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

function failed(action: string, error: { code?: string; message?: string }) {
  logger.error(`Save: ${action} failed`, { code: error.code, message: error.message });
  return { ok: false as const, error: SERVER_ERROR };
}

function invalid(error: import("zod").ZodError) {
  return {
    ok: false as const,
    error: error.issues[0]?.message ?? "Check the highlighted fields.",
    fieldErrors: fieldErrorsFrom(error),
  };
}

// -----------------------------------------------------------------------------
// Links
// -----------------------------------------------------------------------------

export async function saveLink(input: LinkSaveInput): Promise<SaveResult> {
  const user = await requireUser();
  const parsed = linkSaveSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { url, type, title, description, notes, allowDuplicate } = parsed.data;
  const db = await createClient();
  try {
    // Saving the same link twice is usually an accident: ask first.
    const duplicate = allowDuplicate ? null : await savedBefore(db, user.id, url);
    if (duplicate) return { ok: false, error: "You've already saved this link.", duplicate };
    const locked_fields = lockedFieldsFor(parsed.data);
    const id = await captureLink(db, user.id, {
      url,
      type,
      title,
      description,
      notes,
      locked_fields,
    });
    viewerDataChanged();
    return { ok: true, id };
  } catch (error) {
    return failed("link", error as { code?: string; message?: string });
  }
}

// -----------------------------------------------------------------------------
// Notes and quotes
// -----------------------------------------------------------------------------

export async function saveNote(
  input: QuickNoteInput,
  origin: "quick-note" | "save" = "save",
): Promise<SaveResult> {
  await requireUser();
  const parsed = quickNoteSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { mode, text, attribution, title, sourceTitle, notes } = parsed.data;
  const metadata: Record<string, Json> = {};
  if (mode === "quote" && attribution) metadata.attribution = attribution;
  if (mode === "quote" && sourceTitle) metadata.source_title = sourceTitle;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .insert({
      type: mode,
      origin: "written",
      title: title ?? deriveTitle(text),
      description: text,
      notes: notes ?? null,
      source: origin === "quick-note" ? "Quick Note" : null,
      metadata,
    })
    .select("id")
    .single();
  if (error) return failed("note", error);

  // Notes and quotes are never processed (the database marks them "skipped").
  viewerDataChanged();
  return { ok: true, id: data.id };
}

// -----------------------------------------------------------------------------
// Uploaded images and PDFs
// -----------------------------------------------------------------------------

type ServerClient = Awaited<ReturnType<typeof createClient>>;

interface StoredFile {
  path: string;
  size: number;
  mime: AllowedMime;
}

/** Looks up a file the user uploaded and confirms what it really contains. */
async function inspectUpload(
  supabase: ServerClient,
  folder: string,
  name: string,
  allowed: readonly string[],
  limit: number,
): Promise<StoredFile | null> {
  const bucket = supabase.storage.from(ITEM_ASSETS_BUCKET);
  const { data: listing, error } = await bucket.list(folder, { search: name, limit: 5 });
  if (error) {
    logger.error("Save: listing an upload failed", { message: error.message });
    return null;
  }
  const entry = listing?.find((file) => file.name === name);
  const size = Number(entry?.metadata?.size);
  if (!entry || !Number.isFinite(size) || size <= 0 || size > limit) return null;

  // Read just the first bytes through a short-lived private link.
  const path = `${folder}/${name}`;
  const { data: signed } = await bucket.createSignedUrl(path, 30);
  if (!signed) return null;
  try {
    const response = await fetch(signed.signedUrl, {
      headers: { Range: "bytes=0-31" },
      cache: "no-store",
    });
    if (!response.ok) return null;
    const head = new Uint8Array(await response.arrayBuffer()).slice(0, 32);
    const mime = sniffMime(head);
    return mime && allowed.includes(mime) ? { path, size, mime } : null;
  } catch (error) {
    logger.error("Save: reading an upload failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function folderIsLinked(supabase: ServerClient, folder: string) {
  const { data } = await supabase
    .from("item_assets")
    .select("id")
    .like("storage_path", `${folder}/%`)
    .limit(1);
  return Boolean(data?.length);
}

/**
 * Deletes everything in one upload folder, unless its files already belong
 * to a saved item. Only the owner's own folder is reachable.
 */
async function removeUploadFolder(supabase: ServerClient, folder: string) {
  if (await folderIsLinked(supabase, folder)) return;
  const bucket = supabase.storage.from(ITEM_ASSETS_BUCKET);
  const { data } = await bucket.list(folder, { limit: 20 });
  const paths = (data ?? []).map((file) => `${folder}/${file.name}`);
  if (paths.length) await bucket.remove(paths);
}

export async function saveUpload(input: UploadSaveInput): Promise<SaveResult> {
  const user = await requireUser();
  const parsed = uploadSaveSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { kind, uploadId, type, title, description, notes, fileName, width, height } = parsed.data;
  const locked = lockedFieldsFor(parsed.data);
  const supabase = await createClient();
  const { folder } = uploadPaths(user.id, uploadId, "");
  // Each upload becomes one item; a repeated submit doesn't create another.
  if (await folderIsLinked(supabase, folder)) {
    return { ok: false, error: "This file has already been saved." };
  }

  // The browser chose the extension from the file's type; try each allowed one.
  const { data: listing } = await supabase.storage
    .from(ITEM_ASSETS_BUCKET)
    .list(folder, { limit: 20 });
  const names = (listing ?? []).map((file) => file.name);
  const originalName = names.find((name) => name.startsWith("original."));
  const thumbName = names.find((name) => name.startsWith("thumb."));

  const fileGone = {
    ok: false as const,
    error:
      kind === "pdf"
        ? "That file isn't a valid PDF, or the upload didn't finish. Please try again."
        : "That file isn't a supported image, or the upload didn't finish. Please try again.",
  };
  if (!originalName) return fileGone;

  const original = await inspectUpload(
    supabase,
    folder,
    originalName,
    kind === "pdf"
      ? ["application/pdf"]
      : ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
    maxBytes(kind),
  );
  // The stored name must match the real content, so links serve the right type.
  if (
    !original ||
    !isAllowedMime(kind, original.mime) ||
    originalName !== `original.${extensionFor(original.mime)}`
  ) {
    await removeUploadFolder(supabase, folder);
    return fileGone;
  }

  const thumb = thumbName
    ? await inspectUpload(supabase, folder, thumbName, THUMBNAIL_MIME_TYPES, MAX_THUMBNAIL_BYTES)
    : null;
  if (thumbName && !thumb) {
    // A bad preview isn't worth failing the save; drop it.
    await supabase.storage.from(ITEM_ASSETS_BUCKET).remove([`${folder}/${thumbName}`]);
  }

  const cleanName =
    fileName
      .replace(/[\u0000-\u001f\u007f/\\]/g, "")
      .trim()
      .slice(0, 200) || null;
  const metadata: Record<string, Json> = {};
  if (kind === "image" && width && height) metadata.thumbnail = { width, height };

  const { data: item, error: itemError } = await supabase
    .from("items")
    .insert({
      type,
      origin: "file",
      title,
      description,
      notes,
      source: null,
      metadata,
      locked_fields: locked,
    })
    .select("id")
    .single();
  if (itemError) {
    await removeUploadFolder(supabase, folder);
    return failed("upload item", itemError);
  }

  const assets: TablesInsert<"item_assets">[] = [
    {
      item_id: item.id,
      kind: kind === "pdf" ? "document" : "image",
      storage_path: original.path,
      mime_type: original.mime,
      byte_size: original.size,
      width: kind === "image" ? (width ?? null) : null,
      height: kind === "image" ? (height ?? null) : null,
      file_name: cleanName,
    },
  ];
  if (thumb) {
    assets.push({
      item_id: item.id,
      kind: "thumbnail",
      storage_path: thumb.path,
      mime_type: thumb.mime,
      byte_size: thumb.size,
      width: null,
      height: null,
      file_name: null,
    });
  }

  const { error: assetError } = await supabase.from("item_assets").insert(assets);
  if (assetError) {
    // Undo: no item without its file, no file without its item.
    await supabase.from("items").delete().eq("id", item.id).eq("user_id", user.id);
    await removeUploadFolder(supabase, folder);
    return failed("upload assets", assetError);
  }

  scheduleEnrichment(user.id, [item.id]);
  viewerDataChanged();
  return { ok: true, id: item.id };
}

/** Removes the files of an upload the user cancelled or abandoned. */
export async function discardUpload(uploadId: string): Promise<void> {
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(uploadId)) return;
  const supabase = await createClient();
  await removeUploadFolder(supabase, `${user.id}/${uploadId}`);
}
