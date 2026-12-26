"use server";

import { redirect } from "next/navigation";
import { LOGIN_PATH } from "@/features/auth/routes";
import { itemIdSchema } from "@/features/library/schema";
import { getSessionUser } from "@/features/profile/data";
import { setPublicationStatus } from "@/features/publishing/actions";
import { readOwnItem } from "@/features/publishing/publish";
import { moderationRefusal } from "@/features/safety/types";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { saveReviewSchema, type SaveReviewInput } from "./schema";
import { SERVER_ERROR, shareItem, type ShareResult } from "./share";

export type SaveReviewResult = ({ ok: true } & ShareResult) | { ok: false; error: string };

const NOT_FOUND = "That item no longer exists. It may have been deleted in another window.";

/**
 * Saves what someone thinks of something in their library, and whether others
 * may read it. In this order, so that nothing is ever public that wasn't meant
 * to be: taken back first, then written, then shared.
 */
export async function saveReview(id: string, input: SaveReviewInput): Promise<SaveReviewResult> {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  const itemId = itemIdSchema.safeParse(id);
  if (!itemId.success) return { ok: false, error: NOT_FOUND };
  const parsed = saveReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "That can't be saved." };
  }
  const { review, share } = parsed.data;

  const db = await createClient();
  const item = await readOwnItem(db, user.id, itemId.data).catch(() => undefined);
  if (item === undefined) return { ok: false, error: SERVER_ERROR };
  if (!item || item.deletedAt) return { ok: false, error: NOT_FOUND };
  const post = item.publication ?? null;
  const shared = post?.status === "published";

  if (post && shared && !share) {
    const taken = await setPublicationStatus(post.id, "unpublished");
    if (!taken.ok) {
      return { ok: false, error: `Nothing was changed: it's still shared. ${taken.error}` };
    }
  }

  if (review !== item.review) {
    const { data, error } = await db
      .from("items")
      .update({ review })
      .eq("id", item.id)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .select("id");
    if (error) {
      const refused = moderationRefusal(error);
      if (!refused) logger.error("Reviews: saving failed", { code: error.code });
      return { ok: false, error: refused ?? SERVER_ERROR };
    }
    if (!data.length) return { ok: false, error: NOT_FOUND };
    viewerDataChanged();
  }

  if (!share) return { ok: true, post: null };
  if (post && shared) return { ok: true, post: post.id };
  return { ok: true, ...(await shareItem(db, user.id, item.id)) };
}
