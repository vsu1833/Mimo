import "server-only";
import { getSessionUser } from "@/features/profile/data";
import { parseCursor } from "@/lib/cursor";
import { createClient } from "@/lib/supabase/server";
import {
  COMMENT_COLUMNS,
  COMMENTS_PAGE,
  commentCursor,
  toPublicComment,
  type CommentPage,
} from "./types";

/**
 * Reads for likes and comments. Comments and counts are public and read
 * through `public_comments` / `public_recommendations`, which leave out people
 * the viewer blocked or was blocked by
 * (published recommendations only). Which recommendations the viewer liked is
 * read with their session, and the database only returns their own likes.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids among `ids` that the signed-in viewer likes. Empty when signed out. */
export async function getViewerLikes(ids: string[]): Promise<string[]> {
  const wanted = [...new Set(ids.filter((id) => UUID.test(id)))];
  if (!wanted.length) return [];
  const user = await getSessionUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recommendation_likes")
    .select("publication_id")
    .eq("user_id", user.id)
    .in("publication_id", wanted);
  if (error) throw new Error(`Couldn't load your likes: ${error.message}`);
  return (data ?? []).map((row) => row.publication_id);
}

/** Like and comment counts of a published recommendation, or null. */
export async function getEngagementCounts(id: string) {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_recommendations")
    .select("like_count, comment_count")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load counts: ${error.message}`);
  if (!data) return null;
  return { likes: Number(data.like_count ?? 0), comments: Number(data.comment_count ?? 0) };
}

/** Comments on a published recommendation, oldest first, a page at a time. */
export async function listComments(
  publicationId: string,
  after?: string | null,
): Promise<CommentPage> {
  if (!UUID.test(publicationId)) return { comments: [], next: null };
  const supabase = await createClient();
  let query = supabase
    .from("public_comments")
    .select(COMMENT_COLUMNS)
    .eq("publication_id", publicationId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(COMMENTS_PAGE + 1);
  const cursor = parseCursor(after);
  if (cursor) {
    query = query.or(
      `created_at.gt."${cursor.at}",and(created_at.eq."${cursor.at}",id.gt.${cursor.id})`,
    );
  }
  const { data, error } = await query;
  if (error) throw new Error(`Couldn't load comments: ${error.message}`);
  const rows = (data ?? []).flatMap((row) => toPublicComment(row) ?? []);
  const comments = rows.slice(0, COMMENTS_PAGE);
  const last = comments.at(-1);
  return { comments, next: rows.length > COMMENTS_PAGE && last ? commentCursor(last) : null };
}
