import { getInterest, type InterestId } from "@/features/profile/interests";
import { profileImageUrl } from "@/features/profile/types";
import { publicMediaUrl, type PublicImage } from "@/features/publishing/types";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Real people, as anyone may see them: public profile fields, counts computed
 * from real follows and published recommendations, and (for the signed-in
 * viewer) whether they follow each other. Nothing private.
 */
export interface PersonSummary {
  id: string;
  username: string;
  displayName: string;
  bio: string | null;
  location: string | null;
  avatarUrl: string | null;
  interests: InterestId[];
  /** Interests the viewer also has. Empty when signed out or nothing shared. */
  sharedInterests: InterestId[];
  followers: number;
  recommendations: number;
  /** The viewer follows them. */
  isFollowing: boolean;
  /** They follow the viewer. */
  followsYou: boolean;
  /** Covers of their latest public recommendations (discovery only). */
  previews: PublicImage[];
}

/** A page of people, and whether more follow. */
export interface PeoplePage {
  people: PersonSummary[];
  hasMore: boolean;
}

/** Public counts on a profile. */
export interface ProfileCounts {
  followers: number;
  following: number;
  recommendations: number;
}

/** The viewer's relationship with a profile. */
export interface FollowStatus {
  isFollowing: boolean;
  followsYou: boolean;
}

export const DISCOVER_SORTS = ["suggested", "popular", "active", "recent"] as const;
export type DiscoverSort = (typeof DISCOVER_SORTS)[number];

export const CONNECTION_DIRECTIONS = ["followers", "following"] as const;
export type ConnectionDirection = (typeof CONNECTION_DIRECTIONS)[number];

/** People per page in lists and search results. */
export const PEOPLE_PAGE_SIZE = 24;

/** Most recommendations a Taste Board holds (also enforced by the database). */
export const TASTE_BOARD_MAX = 12;

/** Search terms longer than this are cut (the database does the same). */
export const PEOPLE_QUERY_MAX = 60;

export function isDiscoverSort(value: unknown): value is DiscoverSort {
  return typeof value === "string" && (DISCOVER_SORTS as readonly string[]).includes(value);
}

/** A search box value as the database will use it: trimmed, no leading @. */
export function normalizePeopleQuery(value: unknown) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .replace(/^@+/, "")
    .slice(0, PEOPLE_QUERY_MAX)
    .trim();
}

export function toInterestIds(values: readonly string[] | null | undefined): InterestId[] {
  return (values ?? []).filter((id): id is InterestId => Boolean(getInterest(id)));
}

/** Interests two people have in common, in the first person's order. */
export function sharedInterests(
  theirs: readonly InterestId[],
  mine: readonly string[] | null | undefined,
): InterestId[] {
  if (!mine?.length) return [];
  const set = new Set(mine);
  return theirs.filter((id) => set.has(id));
}

type DiscoverRow = Database["public"]["Functions"]["discover_profiles"]["Returns"][number];
type ConnectionRow = Database["public"]["Functions"]["profile_connections"]["Returns"][number];

export function personFromDiscover(row: DiscoverRow): PersonSummary {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    location: row.location,
    avatarUrl: profileImageUrl(row.avatar_path),
    interests: toInterestIds(row.interests),
    sharedInterests: toInterestIds(row.shared_interests),
    followers: Number(row.followers_count) || 0,
    recommendations: Number(row.recommendations_count) || 0,
    isFollowing: Boolean(row.is_following),
    followsYou: Boolean(row.follows_you),
    previews: (row.preview_ids ?? []).map((id) => ({
      src: publicMediaUrl(id),
      width: null,
      height: null,
    })),
  };
}

export function personFromConnection(
  row: ConnectionRow,
  viewerInterests: readonly string[] | null,
): PersonSummary {
  const interests = toInterestIds(row.interests);
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    location: null,
    avatarUrl: profileImageUrl(row.avatar_path),
    interests,
    sharedInterests: sharedInterests(interests, viewerInterests),
    followers: Number(row.followers_count) || 0,
    recommendations: Number(row.recommendations_count) || 0,
    isFollowing: Boolean(row.is_following),
    followsYou: Boolean(row.follows_you),
    previews: [],
  };
}

/** Public paths for a person. */
export function profilePath(username: string) {
  return `/u/${username}`;
}

export function connectionsPath(username: string | null, direction: ConnectionDirection) {
  return username ? `/u/${username}/${direction}` : `/profile/${direction}`;
}
