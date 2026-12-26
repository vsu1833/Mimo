import "server-only";
import type { ItemType } from "@/features/library/item-types";
import { setPublicationStatus } from "@/features/publishing/actions";
import { publishSavedItem, readOwnItem } from "@/features/publishing/publish";
import { communityInput } from "@/features/publishing/source";
import { moderationRefusal } from "@/features/safety/types";
import { logger } from "@/lib/logger";
import type { TablesUpdate } from "@/lib/supabase/database.types";
import type { createClient } from "@/lib/supabase/server";
import type { TakeValues } from "./schema";

type Db = Awaited<ReturnType<typeof createClient>>;

export const SERVER_ERROR = "Something went wrong on our side. Please try again.";

/** The post others see now, if there is one, and what kept it from being shared if not. */
export interface ShareResult {
  post: string | null;
  warning?: string;
}

/**
 * Shares something in someone's library with Community as it is now. What's
 * private is saved by then and stays saved, so a problem here is a warning.
 * `coming` is its picture, if that's still being copied.
 */
export async function shareItem(
  db: Db,
  userId: string,
  id: string,
  coming?: Promise<unknown>,
): Promise<ShareResult> {
  const not = (reason: string): ShareResult => ({
    post: null,
    warning: `It's saved, but only for you. ${reason}`,
  });
  const item = await readOwnItem(db, userId, id).catch(() => null);
  if (!item || item.deletedAt) return not(SERVER_ERROR);
  if (!item.review && !item.rating) {
    return not("Write something or rate it before sharing it.");
  }
  if (item.publication) {
    // Shared before: what its owner chose then still holds.
    const { id: post, status } = item.publication;
    if (status === "published") return { post };
    const again = await setPublicationStatus(post, "published");
    return again.ok ? { post } : not(again.error);
  }
  const input = communityInput(item);
  const made = await publishSavedItem(
    db,
    userId,
    item,
    coming ? { ...input, cover: "item" } : input,
    coming,
  );
  return made.ok ? { post: made.id, warning: made.warning } : not(made.error);
}

/** Someone's words about something new, as they're stored with it. */
export const takeColumns = ({ status, completedOn, rating, review }: TakeValues) => ({
  status,
  completed_on: status === "completed" ? completedOn : null,
  rating,
  review,
});

/**
 * Adding something that's in the library already: what was just said about it
 * goes there. A review it has is never written over by surprise.
 */
export async function addTake(
  db: Db,
  userId: string,
  id: string,
  type: ItemType,
  take: TakeValues,
): Promise<{ ok: true; updated: boolean } | { ok: false; error: string }> {
  const update: TablesUpdate<"items"> = {};
  if (take.status !== "saved") {
    update.status = take.status;
    update.completed_on = take.status === "completed" ? take.completedOn : null;
  }
  if (take.rating) update.rating = take.rating;
  if (take.review) {
    const { data, error } = await db
      .from("items")
      .select("review")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return { ok: false, error: SERVER_ERROR };
    if (data.review && data.review !== take.review) {
      return {
        ok: false,
        error: "You've reviewed this before. Open it in your library to change what you wrote.",
      };
    }
    update.review = take.review;
  }
  if (!Object.keys(update).length) return { ok: true, updated: false };
  const { error } = await db.from("items").update(update).eq("id", id).eq("user_id", userId);
  if (error) {
    const refused = moderationRefusal(error);
    if (!refused) logger.error("Reviews: adding a take failed", { code: error.code, type });
    return { ok: false, error: refused ?? SERVER_ERROR };
  }
  return { ok: true, updated: true };
}
