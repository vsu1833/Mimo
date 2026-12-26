import "server-only";
import { cache } from "react";
import { isItemType, type ItemType } from "@/features/library/item-types";
import { getSessionUser, getViewer } from "@/features/profile/data";
import { PUBLIC_COLUMNS } from "@/features/publishing/data";
import { toPublicRecommendation, type PublicRecommendation } from "@/features/publishing/types";
import { createClient } from "@/lib/supabase/server";
import {
  normalizePeopleQuery,
  PEOPLE_PAGE_SIZE,
  personFromConnection,
  personFromDiscover,
  type ConnectionDirection,
  type DiscoverSort,
  type FollowStatus,
  type PeoplePage,
  type ProfileCounts,
} from "./people";

export type { PeoplePage };

/**
 * Reads for the social layer. Public reads go through public views, which leave
 * out people the viewer blocked or was blocked by; everything here uses
 * their session, so Row Level Security applies. Nothing here returns email,
 * auth data or anything from the private library.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USERNAME = /^[a-z0-9_]{3,30}$/;

/** Followers, following and published recommendation counts of a profile. */
export const getProfileCounts = cache(async (profileId: string): Promise<ProfileCounts> => {
  const empty = { followers: 0, following: 0, recommendations: 0 };
  if (!UUID.test(profileId)) return empty;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_profiles")
    .select("followers_count, following_count, recommendations_count")
    .eq("id", profileId)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load profile counts: ${error.message}`);
  if (!data) return empty;
  return {
    followers: Number(data.followers_count) || 0,
    following: Number(data.following_count) || 0,
    recommendations: Number(data.recommendations_count) || 0,
  };
});

/**
 * Whether the signed-in user follows this profile and the other way round.
 * Null when signed out or when it's their own profile.
 */
export const getFollowStatus = cache(async (profileId: string): Promise<FollowStatus | null> => {
  const user = await getSessionUser();
  if (!user || user.id === profileId || !UUID.test(profileId)) return null;
  const supabase = await createClient();
  // Row Level Security only returns follows the viewer is part of.
  const { data, error } = await supabase
    .from("follows")
    .select("follower_id, followed_id")
    .in("follower_id", [user.id, profileId])
    .in("followed_id", [user.id, profileId]);
  if (error) throw new Error(`Couldn't load follow status: ${error.message}`);
  const rows = data ?? [];
  return {
    isFollowing: rows.some((r) => r.follower_id === user.id && r.followed_id === profileId),
    followsYou: rows.some((r) => r.follower_id === profileId && r.followed_id === user.id),
  };
});

/** Someone's followers or the people they follow, newest first. */
export async function listConnections(
  username: string,
  direction: ConnectionDirection,
  options: { query?: string; offset?: number; limit?: number } = {},
): Promise<PeoplePage> {
  if (!USERNAME.test(username)) return { people: [], hasMore: false };
  const limit = Math.min(Math.max(options.limit ?? PEOPLE_PAGE_SIZE, 1), 48);
  const offset = Math.min(Math.max(options.offset ?? 0, 0), 10000);
  const query = normalizePeopleQuery(options.query);
  const [supabase, viewer] = await Promise.all([createClient(), getViewer()]);
  const { data, error } = await supabase.rpc("profile_connections", {
    p_username: username,
    p_direction: direction,
    p_query: query || undefined,
    p_limit: limit + 1,
    p_offset: offset,
  });
  if (error) throw new Error(`Couldn't load ${direction}: ${error.message}`);
  const rows = data ?? [];
  const interests = viewer?.interests ?? null;
  return {
    people: rows.slice(0, limit).map((row) => personFromConnection(row, interests)),
    hasMore: rows.length > limit,
  };
}

export interface DiscoverOptions {
  query?: string;
  interest?: string | null;
  sort?: DiscoverSort;
  offset?: number;
  limit?: number;
}

/**
 * People to discover: never the viewer, never unfinished profiles. Signed-out
 * visitors get the same real people, ordered without anything personal.
 */
export async function discoverPeople(options: DiscoverOptions = {}): Promise<PeoplePage> {
  const limit = Math.min(Math.max(options.limit ?? PEOPLE_PAGE_SIZE, 1), 48);
  const offset = Math.min(Math.max(options.offset ?? 0, 0), 10000);
  const query = normalizePeopleQuery(options.query);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("discover_profiles", {
    p_query: query || undefined,
    p_interest: options.interest ?? undefined,
    p_sort: options.sort ?? "suggested",
    p_limit: limit + 1,
    p_offset: offset,
  });
  if (error) throw new Error(`Couldn't load people: ${error.message}`);
  const rows = data ?? [];
  return { people: rows.slice(0, limit).map(personFromDiscover), hasMore: rows.length > limit };
}

/** A profile's Taste Board: featured published recommendations, in order. */
export const getTasteBoard = cache(async (username: string): Promise<PublicRecommendation[]> => {
  if (!USERNAME.test(username)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_recommendations")
    .select(PUBLIC_COLUMNS)
    .eq("author_username", username)
    .not("featured_position", "is", null)
    .order("featured_position")
    .limit(12);
  if (error) throw new Error(`Couldn't load the Taste Board: ${error.message}`);
  return (data ?? []).flatMap((row) => toPublicRecommendation(row) ?? []);
});

export interface TypeCount {
  type: ItemType;
  total: number;
}

/** How many recommendations of each type a profile has published. */
export const getRecommendationTypeCounts = cache(async (username: string): Promise<TypeCount[]> => {
  if (!USERNAME.test(username)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_recommendation_types")
    .select("type, total")
    .eq("author_username", username);
  if (error) throw new Error(`Couldn't load recommendation types: ${error.message}`);
  return (data ?? [])
    .flatMap((row) =>
      row.type && isItemType(row.type) ? [{ type: row.type, total: Number(row.total) || 0 }] : [],
    )
    .sort((a, b) => b.total - a.total || a.type.localeCompare(b.type));
});

export const PROFILE_RECOMMENDATIONS_PAGE = 24;

export interface RecommendationPage {
  recommendations: PublicRecommendation[];
  hasMore: boolean;
}

/** A page of someone's published recommendations, newest first. */
export async function listRecommendationsPage(
  username: string,
  options: { type?: ItemType | null; offset?: number } = {},
): Promise<RecommendationPage> {
  if (!USERNAME.test(username)) return { recommendations: [], hasMore: false };
  const offset = Math.min(Math.max(options.offset ?? 0, 0), 10000);
  const supabase = await createClient();
  let request = supabase
    .from("public_recommendations")
    .select(PUBLIC_COLUMNS)
    .eq("author_username", username)
    .order("published_at", { ascending: false })
    .order("id");
  if (options.type) request = request.eq("type", options.type);
  const { data, error } = await request.range(
    offset,
    offset + PROFILE_RECOMMENDATIONS_PAGE, // one extra row tells whether there's more
  );
  if (error) throw new Error(`Couldn't load recommendations: ${error.message}`);
  const rows = (data ?? []).flatMap((row) => toPublicRecommendation(row) ?? []);
  return {
    recommendations: rows.slice(0, PROFILE_RECOMMENDATIONS_PAGE),
    hasMore: rows.length > PROFILE_RECOMMENDATIONS_PAGE,
  };
}
