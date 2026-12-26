import "server-only";
import { after } from "next/server";
import { fieldErrorsFrom, type FieldErrors } from "@/features/auth/schemas";
import { ITEM_COLUMNS, toLibraryItem, type LibraryItem } from "@/features/library/types";
import { moderationRefusal } from "@/features/safety/types";
import { logger } from "@/lib/logger";
import { pause } from "@/lib/server/open-data";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";
import { copyItemCover, removeMedia, type Db } from "./media";
import { publishInputSchema, type PublishInput, type PublishValues } from "./schema";
import {
  buildPublication,
  itemCoverImage,
  publishSourceFromItem,
  type PublishSource,
} from "./source";

/**
 * Making a post of something in someone's library. The dialog's action and
 * "Share with Community" next to a review both come here, once they know who
 * is asking.
 */

export type PublishResult =
  | { ok: true; id: string; warning?: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors; existingId?: string };

export const NOT_READY = "Finish setting up your profile before sharing with Community.";
export const QUOTE_TEXT = "A quote needs its text to be shared.";

/** Sharing doesn't wait longer than this for a picture from somewhere else. */
const COVER_WAIT_MS = 4000;

export function publishingFailed(action: string, error: { code?: string; hint?: string | null }) {
  const refused = moderationRefusal(error);
  if (refused) return { ok: false as const, error: refused };
  logger.error(`Publishing: ${action} failed`, { code: error.code });
  return { ok: false as const, error: "Something went wrong on our side. Please try again." };
}

/** The person's own item as it is now, also from the trash. */
export async function readOwnItem(db: Db, userId: string, id: string): Promise<LibraryItem | null> {
  const { data, error } = await db
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? toLibraryItem(data) : null;
}

export function parsePublishInput(input: PublishInput) {
  const parsed = publishInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  return { ok: true as const, values: parsed.data };
}

/**
 * Writes what someone thinks of a saved item where it belongs: on the item.
 * Only what they changed, compared with what the form showed them.
 */
export async function writeReview(
  db: Db,
  userId: string,
  itemId: string,
  source: PublishSource,
  { caption, rating }: PublishValues,
) {
  const update: TablesUpdate<"items"> = {};
  if (caption !== source.review) update.review = caption;
  if (rating !== source.rating) update.rating = rating;
  if (!Object.keys(update).length) return null;
  const { error } = await db.from("items").update(update).eq("id", itemId).eq("user_id", userId);
  return error;
}

/** Gives a new post its picture, if there is one. */
async function attachCover(
  db: Db,
  userId: string,
  publicationId: string,
  item: LibraryItem,
  coming?: Promise<unknown>,
): Promise<"there" | "none" | "failed"> {
  try {
    let from = item;
    if (coming) {
      await coming;
      from = (await readOwnItem(db, userId, item.id)) ?? item;
    }
    if (!itemCoverImage(from)) return "none";
    return (await copyItemCover(db, userId, publicationId, from)) ? "there" : "failed";
  } catch (error) {
    logger.error("Publishing: copying a cover failed", { code: (error as { code?: string }).code });
    return "failed";
  }
}

/**
 * Shares a saved item. It stays private itself; a public post is made of what
 * was chosen. `coming` is its picture when that's still being copied to the
 * library: the post gets the same one, if need be after the answer was sent.
 */
export async function publishSavedItem(
  db: Db,
  userId: string,
  item: LibraryItem,
  input: PublishInput,
  coming?: Promise<unknown>,
): Promise<PublishResult> {
  const parsed = parsePublishInput(input);
  if (!parsed.ok) return parsed;
  const { values } = parsed;
  try {
    const source = publishSourceFromItem(item);
    if (item.type === "quote" && !values.description) {
      return { ok: false, error: QUOTE_TEXT, fieldErrors: { description: QUOTE_TEXT } };
    }
    // Shown in a public collection of theirs so far: that becomes the post, and
    // stays in the collection as one.
    const { data: pick, error: pickError } = await db
      .from("publications")
      .select("id, publication_media(id)")
      .eq("item_id", item.id)
      .eq("user_id", userId)
      .eq("status", "in_collection")
      .maybeSingle();
    if (pickError) return publishingFailed("publishing", pickError);
    const pictured = Boolean(pick?.publication_media.length);
    const withCover = values.cover === "item" && !pictured && Boolean(source.itemCover || coming);
    const row = buildPublication(source, values);
    const unwritten = await writeReview(db, userId, item.id, source, values);
    if (unwritten) return publishingFailed("saving a review", unwritten);
    if (pick && pictured && values.cover === "none") await removeMedia(db, userId, pick.id);

    // Not live until its picture is in place, if that doesn't take long.
    const post = {
      ...row,
      details: row.details as { [key: string]: Json },
      status: withCover ? "unpublished" : "published",
    };
    const writing = pick
      ? db.from("publications").update(post).eq("id", pick.id).eq("user_id", userId)
      : db.from("publications").insert({ ...post, item_id: item.id });
    const { data: created, error } = await writing.select("id").single();
    if (error) {
      if (error.code === "23505") {
        const { data: existing } = await db
          .from("publications")
          .select("id")
          .eq("item_id", item.id)
          .eq("user_id", userId)
          .maybeSingle();
        return {
          ok: false,
          error: "You've already shared this. Edit the post instead.",
          existingId: existing?.id,
        };
      }
      if (error.code === "23514" && error.message.includes("profile")) {
        return { ok: false, error: NOT_READY };
      }
      return publishingFailed("publishing", error);
    }

    let warning: string | undefined;
    if (withCover) {
      const attaching = attachCover(db, userId, created.id, item, coming);
      const attached = await Promise.race([
        attaching,
        pause(COVER_WAIT_MS).then(() => "later" as const),
      ]);
      if (attached === "later") {
        warning = "Its picture is still on its way. It appears by itself.";
        after(() => attaching);
      } else if (attached === "failed") {
        warning = "Its picture couldn't be copied, so it was shared without one.";
      }
      const { error: liveError } = await db
        .from("publications")
        .update({ status: "published" })
        .eq("id", created.id)
        .eq("user_id", userId);
      if (liveError) {
        // Nothing was shared, so nothing half-finished should stay behind.
        if (pick) {
          await db
            .from("publications")
            .update({ status: "in_collection" })
            .eq("id", pick.id)
            .eq("user_id", userId);
        } else {
          await removeMedia(db, userId, created.id).catch(() => null);
          await db.from("publications").delete().eq("id", created.id).eq("user_id", userId);
        }
        return publishingFailed("going live", liveError);
      }
    }

    viewerDataChanged();
    return { ok: true, id: created.id, warning };
  } catch (error) {
    return publishingFailed("publishing", error as { code?: string });
  }
}
