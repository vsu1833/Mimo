import "server-only";
import { cache } from "react";
import { attempt } from "@/features/discovery/attempt";
import { toGuideSource, type GuideSource } from "@/features/guides/types";
import { toGuideSection } from "@/features/guides/types";
import { listMapPlaces } from "@/features/library/data";
import { itemImage } from "@/features/library/types";
import { getSessionUser } from "@/features/profile/data";
import { PUBLIC_COLUMNS } from "@/features/publishing/data";
import type { PublicRecommendation } from "@/features/publishing/types";
import { createClient } from "@/lib/supabase/server";
import { isMapCategory, type MapCategory } from "./categories";
import type { MapFilters, MapOrder } from "./filters";
import { mapIdSchema, mapSlugSchema } from "./schema";
import { composeMapSections, MAP_CANDIDATES, type MapSectionId } from "./sections";
import {
  toMapEntry,
  toMapSummary,
  toOwnMapEntry,
  toOwnMapSummary,
  toPlaces,
  type Locations,
  type MapSummary,
  type OwnMap,
  type OwnMapSummary,
  type PublicMap,
  type SavedMap,
} from "./types";

/**
 * Reads for Community Maps. Public reads use the viewer's session (so blocking applies) and the
 * `public_map*` views: published maps, available places, allow-listed columns,
 * and coordinates only where the place's owner shares them. Owner reads use
 * the session, so Row Level Security limits them to the signed-in user's own.
 */

export const MAPS_PAGE = 12;

const MAP_COLUMNS =
  "id, slug, title, description, category, destination, published_at, updated_at, author_username, author_display_name, author_avatar_path, cover_version, cover_width, cover_height, cover_media_id, place_count, pinned_count, preview_ids, save_count";
const PLACE_COLUMNS = `${PUBLIC_COLUMNS}, latitude, longitude` as const;
const ENTRY_COLUMNS = `entry_id, map_id, group_id, position, note, ${PLACE_COLUMNS}` as const;
const OWN_MAP_COLUMNS =
  "id, slug, title, description, category, destination, status, published_at, created_at, updated_at, revision, cover_version, cover_width, cover_height, cover_publication_id, cover_media_id, total_count, place_count, pinned_count, preview_ids";
const OWN_ENTRY_COLUMNS = `${ENTRY_COLUMNS}, publication_id, own_title` as const;

/** A published map as its card shows it, or null (unpublished, deleted, unknown). */
export const getMapSummary = cache(async (slug: string): Promise<MapSummary | null> => {
  if (!mapSlugSchema.safeParse(slug).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_maps")
    .select(MAP_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load that map: ${error.message}`);
  return data ? toMapSummary(data) : null;
});

/** A published map with its places, or null. */
export async function getPublicMap(slug: string): Promise<PublicMap | null> {
  const map = await getMapSummary(slug);
  if (!map) return null;
  const supabase = await createClient();
  const [groups, entries] = await Promise.all([
    supabase
      .from("public_map_groups")
      .select("id, title, description")
      .eq("map_id", map.id)
      .order("position"),
    supabase
      .from("public_map_entries")
      .select(ENTRY_COLUMNS)
      .eq("map_id", map.id)
      .order("position"),
  ]);
  if (groups.error || entries.error) {
    throw new Error(`Couldn't load that map: ${(groups.error ?? entries.error)!.message}`);
  }
  return {
    ...map,
    sections: groups.data.flatMap((row) => toGuideSection(row) ?? []),
    entries: entries.data.flatMap((row) => toMapEntry(row) ?? []),
    locations: toPlaces(entries.data).locations,
  };
}

export interface MapPage {
  maps: MapSummary[];
  hasMore: boolean;
  nextOffset: number;
  asOf: string;
}

/** A page of published maps, filtered and ordered. */
export async function listMaps(
  order: MapOrder,
  filters: Partial<MapFilters> = {},
  request: { offset?: number; limit?: number; asOf?: string | null } = {},
): Promise<MapPage> {
  const limit = request.limit ?? MAPS_PAGE;
  const offset = request.offset ?? 0;
  const asOf = request.asOf ?? new Date().toISOString();
  // Only "people you follow" depends on who's asking.
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("discover_maps", {
      p_sort: order,
      p_category: filters.category ?? undefined,
      p_destination: filters.destination ?? undefined,
      p_following: filters.following ?? false,
      // The first page uses the database's own clock.
      p_as_of: request.asOf ?? undefined,
      p_limit: limit + 1, // one extra row tells whether there's more
      p_offset: offset,
    })
    .select(MAP_COLUMNS);
  if (error) throw new Error(`Couldn't load maps: ${error.message}`);
  const rows = data ?? [];
  return {
    maps: rows.slice(0, limit).flatMap((row) => toMapSummary(row) ?? []),
    hasMore: rows.length > limit,
    nextOffset: offset + Math.min(rows.length, limit),
    asOf,
  };
}

export interface MapsFront {
  sections: Record<MapSectionId, MapSummary[]>;
  /** There are more maps than the front page shows. */
  hasMore: boolean;
}

/** The front page's maps, each in one section only. */
export async function getMapsFront(signedIn: boolean): Promise<MapsFront> {
  const page = { limit: MAP_CANDIDATES };
  const [recent, featured, popular, following] = await Promise.all([
    listMaps("recent", {}, page),
    // The page still works without these.
    attempt("featured maps", () => listMaps("featured", {}, page)),
    attempt("popular maps", () => listMaps("popular", {}, page)),
    signedIn ? attempt("followed maps", () => listMaps("recent", { following: true }, page)) : null,
  ]);
  const sections = composeMapSections({
    featured: featured?.maps ?? [],
    following: following?.maps ?? [],
    popular: popular?.maps ?? [],
    recent: recent.maps,
  });
  const shown = new Set(Object.values(sections).flatMap((maps) => maps.map((map) => map.id)));
  return { sections, hasMore: recent.hasMore || recent.maps.some((map) => !shown.has(map.id)) };
}

export interface MapFacets {
  categories: { key: MapCategory; total: number }[];
  destinations: { key: string; label: string; total: number }[];
}

/** The categories and destinations there are maps for, most first. */
export async function getMapFacets(
  filters: Partial<Pick<MapFilters, "category" | "destination">> = {},
): Promise<MapFacets> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("discover_map_facets", {
    p_category: filters.category ?? undefined,
    p_destination: filters.destination ?? undefined,
  });
  if (error) throw new Error(`Couldn't load map filters: ${error.message}`);
  const facets: MapFacets = { categories: [], destinations: [] };
  for (const row of data ?? []) {
    const total = Number(row.total) || 0;
    if (row.facet === "category" && isMapCategory(row.key)) {
      facets.categories.push({ key: row.key, total });
    } else if (row.facet === "destination") {
      facets.destinations.push({ key: row.key, label: row.label ?? row.key, total });
    }
  }
  return facets;
}

/** Someone's published maps, newest first, for their profile. */
export async function listProfileMaps(username: string, offset = 0): Promise<MapPage> {
  const asOf = new Date().toISOString();
  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    return { maps: [], hasMore: false, nextOffset: 0, asOf };
  }
  const from = Math.min(Math.max(offset, 0), 10000);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_maps")
    .select(MAP_COLUMNS)
    .eq("author_username", username)
    .gt("place_count", 0)
    .order("published_at", { ascending: false })
    .order("id")
    .range(from, from + MAPS_PAGE);
  if (error) throw new Error(`Couldn't load maps: ${error.message}`);
  const rows = data ?? [];
  return {
    maps: rows.slice(0, MAPS_PAGE).flatMap((row) => toMapSummary(row) ?? []),
    hasMore: rows.length > MAPS_PAGE,
    nextOffset: from + Math.min(rows.length, MAPS_PAGE),
    asOf,
  };
}

/** How many maps a profile shows. */
export async function countProfileMaps(username: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("public_maps")
    .select("id", { count: "exact", head: true })
    .eq("author_username", username)
    .gt("place_count", 0);
  if (error) throw new Error(`Couldn't load maps: ${error.message}`);
  return count ?? 0;
}

/** All of the signed-in user's maps, published or not, last edited first. */
export async function listOwnMaps(): Promise<OwnMapSummary[]> {
  const user = await getSessionUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("own_maps")
    .select(OWN_MAP_COLUMNS)
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(`Couldn't load your maps: ${error.message}`);
  return (data ?? []).map(toOwnMapSummary);
}

/** One of the signed-in user's maps with its places, or null. */
export async function getOwnMap(id: string): Promise<OwnMap | null> {
  const user = await getSessionUser();
  if (!user || !mapIdSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const [map, groups, entries] = await Promise.all([
    supabase.from("own_maps").select(OWN_MAP_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("map_groups").select("id, title, description").eq("map_id", id).order("position"),
    supabase.from("own_map_entries").select(OWN_ENTRY_COLUMNS).eq("map_id", id).order("position"),
  ]);
  const error = map.error ?? groups.error ?? entries.error;
  if (error) throw new Error(`Couldn't load that map: ${error.message}`);
  if (!map.data) return null;
  return {
    ...toOwnMapSummary(map.data),
    sections: (groups.data ?? []).flatMap((row) => toGuideSection(row) ?? []),
    entries: (entries.data ?? []).map(toOwnMapEntry),
    locations: toPlaces(entries.data ?? []).locations,
  };
}

export interface PlacesPage {
  recommendations: PublicRecommendation[];
  locations: Locations;
  hasMore: boolean;
}

const SEARCH_PAGE = 24;

/** Published places to add: the user's own, or anyone's. */
export async function searchPlaces(options: {
  query: string;
  mine: boolean;
  offset: number;
}): Promise<PlacesPage> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("search_places", {
      p_query: options.query,
      p_mine: options.mine,
      p_offset: options.offset,
      p_limit: SEARCH_PAGE + 1,
    })
    .select(PLACE_COLUMNS);
  if (error) throw new Error(`Couldn't search places: ${error.message}`);
  const rows = data ?? [];
  const { places, locations } = toPlaces(rows.slice(0, SEARCH_PAGE));
  return { recommendations: places, locations, hasMore: rows.length > SEARCH_PAGE };
}

/**
 * The owner's saved places, for them to choose from. Ones without a published
 * recommendation are listed as such; they can't go on a map until shared.
 * Their private pins aren't included.
 */
export async function listPlaceSources(): Promise<{
  saves: GuideSource[];
  locations: Locations;
}> {
  const items = await listMapPlaces();
  const ids = items.flatMap((item) =>
    item.publication?.status === "published" ? [item.publication.id] : [],
  );
  const found = new Map<string, PublicRecommendation>();
  const locations: Locations = {};
  const supabase = await createClient();
  // In parts, so a long list still fits in a request's address.
  for (let start = 0; start < ids.length; start += 100) {
    const { data, error } = await supabase
      .from("public_places")
      .select(PLACE_COLUMNS)
      .in("id", ids.slice(start, start + 100));
    if (error) throw new Error(`Couldn't load your places: ${error.message}`);
    const page = toPlaces(data ?? []);
    for (const place of page.places) found.set(place.id, place);
    Object.assign(locations, page.locations);
  }
  return {
    saves: items.map((item) =>
      toGuideSource(item, found.get(item.publication?.id ?? "") ?? null, {
        image: itemImage(item),
      }),
    ),
    locations,
  };
}

/** Whether the signed-in viewer saved a map. False when signed out. */
export async function isMapSaved(id: string): Promise<boolean> {
  const user = await getSessionUser();
  if (!user) return false;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_maps")
    .select("map_id")
    .eq("user_id", user.id)
    .eq("map_id", id)
    .maybeSingle();
  if (error) throw new Error(`Couldn't check your saved maps: ${error.message}`);
  return Boolean(data);
}

/** The viewer's saved maps, last saved first, as they are publicly now. */
export async function listSavedMaps(
  offset = 0,
): Promise<{ saved: SavedMap[]; hasMore: boolean; nextOffset: number }> {
  const user = await getSessionUser();
  if (!user) return { saved: [], hasMore: false, nextOffset: 0 };
  const from = Math.min(Math.max(offset, 0), 10000);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_maps")
    .select("map_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .order("map_id")
    .range(from, from + MAPS_PAGE);
  if (error) throw new Error(`Couldn't load your saved maps: ${error.message}`);
  const ids = (data ?? []).slice(0, MAPS_PAGE).map((row) => row.map_id);
  const maps = new Map<string, MapSummary>();
  if (ids.length) {
    const { data: rows, error: mapsError } = await (
      await createClient()
    )
      .from("public_maps")
      .select(MAP_COLUMNS)
      .in("id", ids);
    if (mapsError) throw new Error(`Couldn't load your saved maps: ${mapsError.message}`);
    for (const row of rows ?? []) {
      const map = toMapSummary(row);
      if (map) maps.set(map.id, map);
    }
  }
  return {
    saved: ids.map((id) => ({ id, map: maps.get(id) ?? null })),
    hasMore: (data ?? []).length > MAPS_PAGE,
    nextOffset: from + ids.length,
  };
}
