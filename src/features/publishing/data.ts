import "server-only";
import { cache } from "react";
import { toCoordinates, type Coordinates } from "@/features/places/location";
import { getSessionUser } from "@/features/profile/data";
import { createClient } from "@/lib/supabase/server";
import {
  PUBLICATION_COLUMNS,
  toOwnPublication,
  toPublicRecommendation,
  type OwnPublication,
  type PublicRecommendation,
} from "./types";

/**
 * Reads for posts. Public reads go through the
 * `public_recommendations` view only (published rows, allow-listed columns),
 * with the viewer's session only so that blocking applies, so they can never
 * reach a saved item.
 */

export const PUBLIC_COLUMNS =
  "id, type, title, caption, description, rating, source_url, source, details, published_at, author_username, author_display_name, author_avatar_path, cover_id, cover_width, cover_height, featured_position, like_count, comment_count, experience, cover_credit, cover_credit_url";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A published post, or null (taken back, deleted or never existed). */
export const getPublicRecommendation = cache(
  async (id: string): Promise<PublicRecommendation | null> => {
    if (!UUID.test(id)) return null;
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("public_recommendations")
      .select(PUBLIC_COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`Couldn't load that post: ${error.message}`);
    return data ? toPublicRecommendation(data) : null;
  },
);

/**
 * What the reader can add to their own library: a post, or something that's
 * only shown inside a public collection. For people who are signed in.
 */
export async function getShown(id: string): Promise<PublicRecommendation | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("guide_recommendations")
    .select(`${PUBLIC_COLUMNS}, only_here`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load that: ${error.message}`);
  return data ? toPublicRecommendation(data) : null;
}

/** Where a published place is, or null unless its owner shares that. */
export async function getSharedLocation(id: string): Promise<Coordinates | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_places")
    .select("latitude, longitude")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load that location: ${error.message}`);
  return data ? toCoordinates(data.latitude, data.longitude) : null;
}

/** One of the signed-in user's own posts, and how many of them are on their Taste Board. */
export async function getOwnPost(id: string) {
  const user = await getSessionUser();
  if (!user || !UUID.test(id)) return null;
  const supabase = await createClient();
  const [post, board] = await Promise.all([
    supabase
      .from("publications")
      .select(PUBLICATION_COLUMNS)
      .eq("id", id)
      .eq("user_id", user.id)
      .neq("status", "in_collection")
      .maybeSingle(),
    supabase
      .from("publications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .not("featured_position", "is", null),
  ]);
  const error = post.error ?? board.error;
  if (error) throw new Error(`Couldn't load your post: ${error.message}`);
  return post.data && { post: toOwnPublication(post.data), featured: board.count ?? 0 };
}

/** All of the signed-in user's posts, shared or not, newest first. */
export async function listOwnPublications(): Promise<OwnPublication[]> {
  const user = await getSessionUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("publications")
    .select(PUBLICATION_COLUMNS)
    .eq("user_id", user.id)
    // What's only in a collection of theirs isn't a post.
    .neq("status", "in_collection")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(`Couldn't load your posts: ${error.message}`);
  return (data ?? []).map(toOwnPublication);
}
