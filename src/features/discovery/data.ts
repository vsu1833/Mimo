import "server-only";
import { cache } from "react";
import { getViewerLikes } from "@/features/engagement/data";
import { GUIDE_COLUMNS } from "@/features/guides/data";
import { toGuideSummary, type GuideSummary } from "@/features/guides/types";
import { isItemType, type ItemType } from "@/features/library/item-types";
import { getInterest, type InterestId } from "@/features/profile/interests";
import { PUBLIC_COLUMNS } from "@/features/publishing/data";
import {
  publicMediaUrl,
  toPublicRecommendation,
  type PublicRecommendation,
} from "@/features/publishing/types";
import { createClient } from "@/lib/supabase/server";
import {
  isTopicKey,
  type CollectionSort,
  type DiscoveryFilters,
  type RecommendationSort,
} from "./filters";
import { composeSections, type SectionId } from "./sections";

/**
 * Reads for Explore. Everything comes from the discovery functions, which
 * return rows of the public views only (published, allow-listed columns).
 * They run with the viewer's session just to order "For you" and leave out
 * the viewer's own; signed-out visitors get the same content without that.
 */

export const DISCOVERY_PAGE = 24;
export const COLLECTIONS_PAGE = 12;
/** Ranked candidates read per section of the front page. */
const CANDIDATES = 36;

/** Filters as the database takes them; missing means "any". */
function toArgs(filters: Partial<DiscoveryFilters>) {
  return {
    p_query: filters.query || undefined,
    p_types: filters.types?.length ? filters.types : undefined,
    p_topics: filters.topics?.length ? filters.topics : undefined,
    p_interest: filters.interest ?? undefined,
  };
}

export interface PageRequest {
  offset?: number;
  limit?: number;
  /**
   * When the first page was read. Later pages rank as of then, so likes and
   * new recommendations in between can't shuffle rows onto two pages.
   */
  asOf?: string | null;
}

export interface DiscoveryPage {
  recommendations: PublicRecommendation[];
  /** Which of these the viewer likes. */
  likedIds: string[];
  hasMore: boolean;
  /** Where the next page starts. */
  nextOffset: number;
  asOf: string;
}

/** A page of everyone's published recommendations, filtered and ordered. */
export async function listDiscovery(
  sort: RecommendationSort,
  filters: Partial<DiscoveryFilters> = {},
  request: PageRequest = {},
): Promise<DiscoveryPage> {
  const limit = request.limit ?? DISCOVERY_PAGE;
  const offset = request.offset ?? 0;
  const supabase = await createClient();
  const asOf = request.asOf ?? new Date().toISOString();
  const { data, error } = await supabase
    .rpc("discover_recommendations", {
      ...toArgs(filters),
      p_sort: sort,
      // The first page uses the database's own clock, so nothing just
      // published is missed if this server's runs behind.
      p_as_of: request.asOf ?? undefined,
      p_limit: limit + 1, // one extra row tells whether there's more
      p_offset: offset,
    })
    .select(PUBLIC_COLUMNS);
  if (error) throw new Error(`Couldn't load recommendations: ${error.message}`);
  const rows = data ?? [];
  const recommendations = rows.slice(0, limit).flatMap((row) => toPublicRecommendation(row) ?? []);
  return {
    recommendations,
    likedIds: await getViewerLikes(recommendations.map((rec) => rec.id)),
    hasMore: rows.length > limit,
    nextOffset: offset + Math.min(rows.length, limit),
    asOf,
  };
}

export interface CollectionsPage {
  guides: GuideSummary[];
  hasMore: boolean;
  nextOffset: number;
  asOf: string;
}

/** A page of published collections, filtered and ordered. */
export async function listDiscoveryCollections(
  sort: CollectionSort,
  filters: Partial<DiscoveryFilters> = {},
  request: PageRequest = {},
): Promise<CollectionsPage> {
  const limit = request.limit ?? COLLECTIONS_PAGE;
  const offset = request.offset ?? 0;
  const supabase = await createClient();
  const asOf = request.asOf ?? new Date().toISOString();
  const { data, error } = await supabase
    .rpc("discover_guides", {
      ...toArgs(filters),
      p_sort: sort,
      p_as_of: request.asOf ?? undefined,
      p_limit: limit + 1,
      p_offset: offset,
    })
    .select(GUIDE_COLUMNS);
  if (error) throw new Error(`Couldn't load collections: ${error.message}`);
  const rows = data ?? [];
  return {
    guides: rows.slice(0, limit).flatMap((row) => toGuideSummary(row) ?? []),
    hasMore: rows.length > limit,
    nextOffset: offset + Math.min(rows.length, limit),
    asOf,
  };
}

/** Published recommendations by id, in the order asked for. */
async function recommendationsById(ids: string[]) {
  const found = new Map<string, PublicRecommendation>();
  if (!ids.length) return found;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_recommendations")
    .select(PUBLIC_COLUMNS)
    .in("id", ids);
  if (error) throw new Error(`Couldn't load recommendations: ${error.message}`);
  for (const row of data ?? []) {
    const recommendation = toPublicRecommendation(row);
    if (recommendation) found.set(recommendation.id, recommendation);
  }
  return found;
}

export interface ExploreFront {
  sections: Record<SectionId, PublicRecommendation[]>;
  likedIds: string[];
  /** Everything shown above "recent", which carries on without repeating it. */
  shownIds: string[];
  /** There's more to load after the recent ones shown. */
  hasMoreRecent: boolean;
  /** Nobody has published anything (that the viewer could discover). */
  isEmpty: boolean;
  asOf: string;
}

/**
 * The posts on Explore's front page, each in one section only. `feed` is for
 * visitors: what's new and what to start with. Whoever is signed in reads that
 * in Community, and finds what's new here only while nothing stands out yet.
 */
export async function getExploreFront(feed: boolean): Promise<ExploreFront> {
  const supabase = await createClient();
  const asOf = new Date().toISOString();
  const { data, error } = await supabase.rpc("explore_sections", { p_limit: CANDIDATES });
  if (error) throw new Error(`Couldn't load Explore: ${error.message}`);
  const candidates = (data ?? []).map((row) => ({
    section: row.section,
    id: row.id,
    type: row.type,
    author: row.author_username,
    titleKey: row.title_key,
    followed: row.followed,
  }));
  const picked = composeSections(
    feed ? candidates : candidates.filter(({ section }) => section !== "for_you"),
  );
  if (!feed && (picked.trending.length || picked.popular.length)) picked.recent = [];
  const ids = Object.values(picked).flat();
  const recent = (data ?? []).filter((row) => row.section === "recent").map((row) => row.id);
  const [found, likedIds] = await Promise.all([recommendationsById(ids), getViewerLikes(ids)]);
  const resolve = (section: SectionId) => picked[section].flatMap((id) => found.get(id) ?? []);
  return {
    sections: {
      for_you: resolve("for_you"),
      trending: resolve("trending"),
      popular: resolve("popular"),
      recent: resolve("recent"),
    },
    likedIds,
    shownIds: [...picked.for_you, ...picked.trending, ...picked.popular],
    hasMoreRecent: recent.length >= CANDIDATES || recent.some((id) => !ids.includes(id)),
    isEmpty: ids.length === 0,
    asOf,
  };
}

export interface TypeFacet {
  type: ItemType;
  total: number;
  /** An image of its latest recommendation, when asked for. */
  image: string | null;
}

export type TopicKind = "genre" | "cuisine" | "place" | "platform" | "area";

export interface TopicFacet {
  key: string;
  label: string;
  kind: TopicKind | null;
  total: number;
}

export interface InterestFacet {
  id: InterestId;
  total: number;
}

export interface Facets {
  types: TypeFacet[];
  topics: TopicFacet[];
  interests: InterestFacet[];
}

const TOPIC_KINDS: readonly string[] = ["genre", "cuisine", "place", "platform", "area"];

/**
 * The types, topics and interests there are recommendations for, most first.
 * Each count is what choosing it would show with the other filters kept.
 */
export async function getFacets(
  filters: Partial<DiscoveryFilters> = {},
  options: { covers?: boolean; topics?: number } = {},
): Promise<Facets> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("discover_facets", {
    ...toArgs(filters),
    p_topic_limit: options.topics ?? 24,
    p_covers: options.covers ?? false,
  });
  if (error) throw new Error(`Couldn't load topics: ${error.message}`);
  const facets: Facets = { types: [], topics: [], interests: [] };
  for (const row of data ?? []) {
    const total = Number(row.total) || 0;
    if (row.facet === "type" && isItemType(row.key)) {
      facets.types.push({
        type: row.key,
        total,
        image: row.cover_id ? publicMediaUrl(row.cover_id) : null,
      });
    } else if (row.facet === "topic" && isTopicKey(row.key)) {
      facets.topics.push({
        key: row.key,
        label: row.label ?? row.key,
        kind: TOPIC_KINDS.includes(row.kind) ? (row.kind as TopicKind) : null,
        total,
      });
    } else if (row.facet === "interest" && getInterest(row.key)) {
      facets.interests.push({ id: row.key as InterestId, total });
    }
  }
  return facets;
}

/** The front page's types and topics, shared by two of its sections. */
export const getFrontFacets = cache(() => getFacets({}, { covers: true }));

/** How many recommendations a set of filters matches, from its type counts. */
export function countMatching(facets: Facets, types: readonly ItemType[]) {
  return facets.types
    .filter((facet) => !types.length || types.includes(facet.type))
    .reduce((sum, facet) => sum + facet.total, 0);
}

export interface Related {
  /** By other people, about similar things. */
  similar: PublicRecommendation[];
  /** The same person's latest. */
  fromAuthor: PublicRecommendation[];
  collections: GuideSummary[];
  likedIds: string[];
}

/** What to show under a published recommendation. Each thing once. */
export async function getRelated(id: string): Promise<Related> {
  const empty: Related = { similar: [], fromAuthor: [], collections: [], likedIds: [] };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("related_to_recommendation", { p_id: id });
  if (error) throw new Error(`Couldn't load related recommendations: ${error.message}`);
  const idsFor = (relation: string) =>
    (data ?? [])
      .filter((row) => row.relation === relation)
      .sort((a, b) => a.place - b.place)
      .map((row) => row.id);
  const similar = idsFor("similar");
  const fromAuthor = idsFor("author");
  const guideIds = idsFor("guide");
  const ids = [...similar, ...fromAuthor];
  if (!ids.length && !guideIds.length) return empty;

  const readGuides = async () => {
    if (!guideIds.length) return [];
    const { data: rows, error: guideError } = await (
      await createClient()
    )
      .from("public_guides")
      .select(GUIDE_COLUMNS)
      .in("id", guideIds);
    if (guideError) throw new Error(`Couldn't load collections: ${guideError.message}`);
    const guides = new Map((rows ?? []).map((row) => [row.id, toGuideSummary(row)]));
    return guideIds.flatMap((guideId) => guides.get(guideId) ?? []);
  };
  const [found, likedIds, collections] = await Promise.all([
    recommendationsById(ids),
    getViewerLikes(ids),
    readGuides(),
  ]);
  return {
    similar: similar.flatMap((relatedId) => found.get(relatedId) ?? []),
    fromAuthor: fromAuthor.flatMap((relatedId) => found.get(relatedId) ?? []),
    collections,
    likedIds,
  };
}
