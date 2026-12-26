"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { LOGIN_PATH } from "@/features/auth/routes";
import { imageSize } from "@/features/enrichment/image-info";
import { sniffMime } from "@/features/library/files";
import { itemIdSchema } from "@/features/library/schema";
import { getViewer } from "@/features/profile/data";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import {
  copyItemCover,
  insertMedia,
  MEDIA_MAX_BYTES,
  removeMedia,
  type Db,
  type MediaMime,
} from "./media";
import {
  NOT_READY,
  parsePublishInput,
  publishingFailed,
  publishSavedItem,
  QUOTE_TEXT,
  readOwnItem,
  writeReview,
  type PublishResult,
} from "./publish";
import { publicationIdSchema, type PublishInput } from "./schema";
import {
  buildPublication,
  publishSourceFromItem,
  publishSourceFromPublication,
  type PublishSource,
} from "./source";
import { PUBLICATION_MEDIA_BUCKET } from "./storage";
import {
  PUBLICATION_COLUMNS,
  toOwnPublication,
  type OwnPublication,
  type PublicationStatus,
  type PublicRecommendation,
} from "./types";

/**
 * Sharing a saved item with Community, and managing the post. Every action
 * checks the session, validates its input and writes only the signed-in
 * owner's rows (Row Level Security checks again).
 *
 * What someone thinks of it (their review and rating) is written once: on the
 * saved item. The post shows what stands there, which the database sees to
 * (`private.follow_item`). Everything else in a post is a copy, with nothing
 * in it but what the owner chose.
 */

export type { PublishResult };
export type ManageResult = { ok: true } | { ok: false; error: string };

const NOT_FOUND = "That post no longer exists. It may have been deleted in another window.";
const ITEM_NOT_FOUND = "That item no longer exists. It may have been deleted in another window.";

async function requireAuthor() {
  const viewer = await getViewer();
  if (!viewer) redirect(`${LOGIN_PATH}?error=session_expired`);
  return viewer;
}

async function ownPublication(db: Db, userId: string, id: string) {
  const { data, error } = await db
    .from("publications")
    .select(PUBLICATION_COLUMNS)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? toOwnPublication(data) : null;
}

/**
 * Where a post's shareable values come from: its saved item as it is now, or
 * (once that item is deleted or changed type) the post itself, which can then
 * only keep or drop what it already shares.
 */
async function sourceFor(db: Db, userId: string, publication: OwnPublication) {
  if (publication.itemId) {
    const item = await readOwnItem(db, userId, publication.itemId);
    if (item && item.type === publication.type)
      return { source: publishSourceFromItem(item), item };
  }
  return { source: publishSourceFromPublication(publication), item: null };
}

/** Removes a post's pictures; a problem is a warning, for an edit that was otherwise saved. */
async function dropMedia(db: Db, userId: string, publicationId: string, keepId?: string) {
  try {
    await removeMedia(db, userId, publicationId, keepId);
  } catch (error) {
    logger.error("Publishing: removing an image failed", {
      code: (error as { code?: string }).code,
    });
    return "Your changes were saved, but the old image couldn't be removed and is still public. Please try again.";
  }
}

// -----------------------------------------------------------------------------
// Draft for the dialog
// -----------------------------------------------------------------------------

export type PublishDraft =
  | {
      ok: true;
      source: PublishSource;
      publication: OwnPublication | null;
      author: PublicRecommendation["author"];
    }
  | { ok: false; error: string };

/** What the publish dialog needs: the shareable values and the post there is already. */
export async function loadPublishDraft(target: {
  itemId?: string;
  publicationId?: string;
}): Promise<PublishDraft> {
  const viewer = await requireAuthor();
  if (!viewer.onboarded) return { ok: false, error: NOT_READY };
  const author = {
    username: viewer.username,
    displayName: viewer.displayName,
    avatarUrl: viewer.avatarUrl,
  };
  const db = await createClient();
  try {
    let publicationId = target.publicationId;
    if (!publicationId && target.itemId) {
      const itemId = itemIdSchema.safeParse(target.itemId);
      if (!itemId.success) return { ok: false, error: ITEM_NOT_FOUND };
      const item = await readOwnItem(db, viewer.id, itemId.data);
      if (!item || item.deletedAt) return { ok: false, error: ITEM_NOT_FOUND };
      const { data: existing } = await db
        .from("publications")
        .select("id")
        .eq("item_id", item.id)
        .eq("user_id", viewer.id)
        // Being in a public collection isn't having been shared with Community.
        .neq("status", "in_collection")
        .maybeSingle();
      if (!existing) {
        return { ok: true, source: publishSourceFromItem(item), publication: null, author };
      }
      publicationId = existing.id;
    }
    const id = publicationIdSchema.safeParse(publicationId);
    if (!id.success) return { ok: false, error: NOT_FOUND };
    const publication = await ownPublication(db, viewer.id, id.data);
    if (!publication) return { ok: false, error: NOT_FOUND };
    const { source } = await sourceFor(db, viewer.id, publication);
    return { ok: true, source, publication, author };
  } catch (error) {
    return publishingFailed("loading a draft", error as { code?: string });
  }
}

// -----------------------------------------------------------------------------
// Publish, edit, unpublish, delete
// -----------------------------------------------------------------------------

/** Shares a saved item, with what its owner chose in the dialog. */
export async function publishItem(itemId: string, input: PublishInput): Promise<PublishResult> {
  const viewer = await requireAuthor();
  if (!viewer.onboarded) return { ok: false, error: NOT_READY };
  const parsedId = itemIdSchema.safeParse(itemId);
  if (!parsedId.success) return { ok: false, error: ITEM_NOT_FOUND };
  const db = await createClient();
  try {
    const item = await readOwnItem(db, viewer.id, parsedId.data);
    if (!item || item.deletedAt) return { ok: false, error: ITEM_NOT_FOUND };
    return await publishSavedItem(db, viewer.id, item, input);
  } catch (error) {
    return publishingFailed("publishing", error as { code?: string });
  }
}

/** Saves edits to a post. The review and rating go to the saved item, which the post follows. */
export async function updatePublication(id: string, input: PublishInput): Promise<PublishResult> {
  const viewer = await requireAuthor();
  const parsedId = publicationIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const parsed = parsePublishInput(input);
  if (!parsed.ok) return parsed;
  const values = parsed.values;

  const db = await createClient();
  try {
    const publication = await ownPublication(db, viewer.id, parsedId.data);
    if (!publication) return { ok: false, error: NOT_FOUND };
    if (publication.type === "quote" && !values.description) {
      return { ok: false, error: QUOTE_TEXT, fieldErrors: { description: QUOTE_TEXT } };
    }
    const { source, item } = await sourceFor(db, viewer.id, publication);
    const row = buildPublication(source, values);
    if (publication.itemId) {
      const unwritten = await writeReview(db, viewer.id, publication.itemId, source, values);
      if (unwritten) return publishingFailed("saving a review", unwritten);
    }
    const { error } = await db
      .from("publications")
      .update({
        title: row.title,
        caption: row.caption,
        description: row.description,
        rating: row.rating,
        shows_rating: row.shows_rating,
        shows_experience: row.shows_experience,
        source_url: row.source_url,
        source: row.source,
        details: row.details as { [key: string]: Json },
      })
      .eq("id", publication.id)
      .eq("user_id", viewer.id);
    if (error) return publishingFailed("saving", error);

    let warning: string | undefined;
    if (values.cover === "none") {
      warning = await dropMedia(db, viewer.id, publication.id);
    } else if (values.cover === "item") {
      const copied = item
        ? await copyItemCover(db, viewer.id, publication.id, item).catch(() => null)
        : null;
      if (copied) {
        warning = await dropMedia(db, viewer.id, publication.id, copied);
      } else {
        warning = "Your changes were saved, but the image couldn't be copied.";
      }
    }

    viewerDataChanged();
    return { ok: true, id: publication.id, warning };
  } catch (error) {
    return publishingFailed("saving", error as { code?: string });
  }
}

/** Unpublish (gone from public view at once) or publish again. */
export async function setPublicationStatus(
  id: string,
  status: PublicationStatus,
): Promise<ManageResult> {
  const viewer = await requireAuthor();
  const parsedId = publicationIdSchema.safeParse(id);
  if (!parsedId.success || (status !== "published" && status !== "unpublished")) {
    return { ok: false, error: NOT_FOUND };
  }
  const db = await createClient();
  const { data, error } = await db
    .from("publications")
    .update({ status })
    .eq("id", parsedId.data)
    .eq("user_id", viewer.id)
    .select("id");
  if (error) {
    if (error.code === "23514" && error.message.includes("profile")) {
      return { ok: false, error: NOT_READY };
    }
    return publishingFailed("changing visibility", error);
  }
  if (!data?.length) return { ok: false, error: NOT_FOUND };
  viewerDataChanged();
  return { ok: true };
}

/** Deletes a post and its public images. The saved item stays, with its review and rating. */
export async function deletePublication(id: string): Promise<ManageResult> {
  const viewer = await requireAuthor();
  const parsedId = publicationIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { data: media } = await db
    .from("publication_media")
    .select("storage_path")
    .eq("publication_id", parsedId.data)
    .eq("user_id", viewer.id);
  const { data, error } = await db
    .from("publications")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", viewer.id)
    .select("id");
  if (error) return publishingFailed("deleting", error);
  if (!data?.length) return { ok: false, error: NOT_FOUND };
  if (media?.length) {
    const { error: removeError } = await db.storage
      .from(PUBLICATION_MEDIA_BUCKET)
      .remove(media.map((entry) => entry.storage_path));
    if (removeError) logger.error("Publishing: removing images failed", {});
  }
  viewerDataChanged();
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Replacing the image with a new upload
// -----------------------------------------------------------------------------

const uploadName = /^[a-f0-9-]{36}\.(webp|jpg|png)$/;

/** A fresh path in the recommendation's folder for the browser to upload to. */
export async function newPublicationMediaPath(
  id: string,
  ext: "webp" | "jpg" | "png",
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const viewer = await requireAuthor();
  const parsedId = publicationIdSchema.safeParse(id);
  if (!parsedId.success || !["webp", "jpg", "png"].includes(ext)) {
    return { ok: false, error: NOT_FOUND };
  }
  const db = await createClient();
  const publication = await ownPublication(db, viewer.id, parsedId.data).catch(() => null);
  if (!publication) return { ok: false, error: NOT_FOUND };
  return { ok: true, path: `${viewer.id}/${publication.id}/${randomUUID()}.${ext}` };
}

/**
 * Uses an uploaded image as the recommendation's image, after checking it
 * (real JPEG/PNG/WebP, under 8 MB, in this recommendation's own folder).
 */
export async function setPublicationMedia(
  id: string,
  path: string,
  size: { width: number; height: number } | null,
): Promise<ManageResult> {
  const viewer = await requireAuthor();
  const parsedId = publicationIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const bucket = db.storage.from(PUBLICATION_MEDIA_BUCKET);
  const publication = await ownPublication(db, viewer.id, parsedId.data).catch(() => null);
  if (!publication) return { ok: false, error: NOT_FOUND };

  const folder = `${viewer.id}/${publication.id}/`;
  const name = typeof path === "string" && path.startsWith(folder) ? path.slice(folder.length) : "";
  if (!uploadName.test(name)) return { ok: false, error: "That image couldn't be used." };

  const { data: file, error: downloadError } = await bucket.download(path);
  const bytes = file ? new Uint8Array(await file.arrayBuffer()) : null;
  const mime = bytes ? sniffMime(bytes.subarray(0, 32)) : null;
  if (
    downloadError ||
    !bytes ||
    bytes.length > MEDIA_MAX_BYTES ||
    !mime ||
    !["image/jpeg", "image/png", "image/webp"].includes(mime)
  ) {
    await bucket.remove([path]);
    return { ok: false, error: "Images must be a JPEG, PNG or WebP under 8 MB." };
  }
  try {
    const mediaId = await insertMedia(
      db,
      publication.id,
      path,
      bytes,
      mime as MediaMime,
      imageSize(bytes) ?? size,
    );
    await removeMedia(db, viewer.id, publication.id, mediaId);
  } catch (error) {
    return publishingFailed("adding an image", error as { code?: string });
  }
  viewerDataChanged();
  return { ok: true };
}
