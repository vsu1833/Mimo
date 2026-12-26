import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { LOGIN_PATH } from "@/features/auth/routes";
import { NO_NOTES, readNotes, type ItemNotes } from "@/features/enrichment/notes";
import { readKnownAbout, type KnownAbout } from "@/features/lookup/about/stored";
import { getSessionUser } from "@/features/profile/data";
import { publicMediaUrl } from "@/features/publishing/types";
import type { OwnSuggestion } from "@/features/save/types";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { inBatches } from "@/lib/in-batches";
import { RATING_MAX } from "@/lib/rating";
import { nameHas, typedMatch } from "@/lib/text-match";
import { genresOf, rankAlike } from "./alike";
import { itemFacts } from "./item-facts";
import { itemHref } from "./item-href";
import { isItemType, itemTypeMeta, LIBRARY_TYPES, statusLabel, type ItemType } from "./item-types";
import { parseSmartRules, type CollectionKind, type SmartRules } from "./organize";
import {
  PAGE_SIZE,
  defaultListParams,
  effectiveSavedWithin,
  effectiveState,
  effectiveTypes,
  FACETS,
  facetDetailKey,
  progressStatuses,
  recentSince,
  searchTerms,
  type Facet,
  type ListParams,
} from "./query";
import { librarySections, type SectionScope, type TypeCountColumn } from "./sections";
import { ITEM_COLUMNS, assetUrl, itemImage, toLibraryItem, type LibraryItem } from "./types";
import { toVisibility, type Visibility } from "./visibility";

/**
 * Data Access Layer for the personal library. Every read verifies the session
 * and is limited to the signed-in user. Row Level Security enforces the same
 * rule in the database (and `search_library` runs with the caller's
 * permissions), so a bug here still can't expose someone else's items.
 */

export interface ItemPage {
  items: LibraryItem[];
  /** Items matching the filters, across all pages. */
  total: number;
  hasMore: boolean;
}

export async function requireUserId() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user.id;
}

type Db = Awaited<ReturnType<typeof createClient>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What a list narrows to beyond its section and URL filters. */
export interface ListContext {
  /** Only items in this (manual) collection. */
  collectionId?: string;
  /** A smart collection's rules. */
  rules?: SmartRules;
}

const startOfDay = (day: string) => new Date(`${day}T00:00:00Z`).toISOString();
const dayAfter = (day: string) =>
  new Date(new Date(`${day}T00:00:00Z`).getTime() + 24 * 60 * 60 * 1000).toISOString();

/** Arguments for `search_library`, combining section, URL filters and context. */
export function searchArgs(
  scope: SectionScope,
  params: ListParams,
  context: ListContext = {},
  page = { limit: PAGE_SIZE * params.page, offset: 0 },
) {
  const rules = context.rules ?? {};
  let types = effectiveTypes(scope, params);
  if (rules.types) types = types ? types.filter((t) => rules.types!.includes(t)) : rules.types;

  const tags = [...new Set([...params.tags, ...(rules.tags ?? [])])];
  let platforms: string[] | undefined;
  if (params.platform && rules.platforms) {
    platforms = rules.platforms.includes(params.platform) ? [params.platform] : [];
  } else if (params.platform) platforms = [params.platform];
  else if (rules.platforms) platforms = rules.platforms;

  const wantsFavorite = Boolean(scope.favorite || params.favorite);
  // Rules may ask for favorites or for non-favorites; the section/filter only for favorites.
  const favorite = wantsFavorite || rules.favorite === true ? true : rules.favorite;
  const favoriteConflict = wantsFavorite && rules.favorite === false;

  const within = [effectiveSavedWithin(scope, params), rules.savedWithinDays].filter(
    (days): days is number => typeof days === "number",
  );
  const after = [
    ...within.map((days) => recentSince(days)),
    ...(rules.savedAfter ? [startOfDay(rules.savedAfter)] : []),
  ].sort();

  // The section's want/done filter, narrowed further by smart-collection rules.
  const wanted = params.progress ? [...progressStatuses[params.progress]] : undefined;
  const statuses =
    wanted && rules.statuses
      ? wanted.filter((status) => rules.statuses!.includes(status))
      : (wanted ?? rules.statuses);

  const sort =
    params.sort === "manual" ? (context.collectionId ? "position" : "recent") : params.sort;

  // Detail filters (genre, author, platform); a smart collection may add a genre.
  const facets: { key: string; value: string }[] = [];
  for (const key of FACETS) {
    const value = params[key]?.trim();
    if (value) facets.push({ key: facetDetailKey[key], value });
  }
  if (rules.genre) facets.push({ key: "genre", value: rules.genre });

  return {
    empty:
      Boolean(types && !types.length) ||
      Boolean(platforms && !platforms.length) ||
      Boolean(statuses && !statuses.length) ||
      favoriteConflict,
    args: {
      p_state: effectiveState(scope, params),
      p_scope: scope.captured ? "saved" : undefined,
      p_types: types ? [...types] : undefined,
      p_platforms: platforms,
      p_tag_ids: tags.length ? tags : undefined,
      p_collection_id: context.collectionId ?? params.collection ?? undefined,
      p_favorite: favorite,
      p_saved_after: after.at(-1),
      p_saved_before: rules.savedBefore ? dayAfter(rules.savedBefore) : undefined,
      p_statuses: statuses,
      p_terms: searchTerms(params.q).length ? searchTerms(params.q) : undefined,
      p_facets: facets.length ? facets : undefined,
      p_min_rating: params.rated ?? undefined,
      p_sort: sort,
      p_limit: page.limit,
      p_offset: page.offset,
    },
  };
}

/** Most rows the database gives for one question (`max_rows`). */
const ROWS_MAX = 1000;

/** Matching item ids in order, plus the total, from the database search. */
async function searchIds(
  supabase: Db,
  scope: SectionScope,
  params: ListParams,
  context?: ListContext,
  page?: { limit: number; offset: number },
) {
  const { empty, args } = searchArgs(scope, params, context, page);
  if (empty) return { ids: [] as string[], total: 0 };
  const { p_limit: limit, p_offset: offset } = args;
  const parts = await Promise.all(
    Array.from({ length: Math.ceil(limit / ROWS_MAX) }, (_, index) => index * ROWS_MAX).map(
      (start) =>
        supabase.rpc("search_library", {
          ...args,
          p_limit: Math.min(limit - start, ROWS_MAX),
          p_offset: offset + start,
        }),
    ),
  );
  const failed = parts.find((part) => part.error)?.error;
  if (failed) throw new Error(`Couldn't search your library: ${failed.message}`);
  const rows = parts.flatMap((part) => part.data ?? []);
  return { ids: [...new Set(rows.map((row) => row.id))], total: Number(rows[0]?.total ?? 0) };
}

/** Full items for ids, in the given order. */
async function itemsByIds(supabase: Db, userId: string, ids: string[]) {
  const parts = await Promise.all(
    inBatches(ids).map((batch) =>
      supabase.from("items").select(ITEM_COLUMNS).eq("user_id", userId).in("id", batch),
    ),
  );
  const failed = parts.find((part) => part.error)?.error;
  if (failed) throw new Error(`Couldn't load your library: ${failed.message}`);
  const byId = new Map(
    parts.flatMap((part) => part.data ?? []).map((row) => [row.id, toLibraryItem(row)]),
  );
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** One page (or the first N pages) of the user's items for a list and its filters. */
export async function listItems(
  scope: SectionScope,
  params: ListParams,
  context?: ListContext,
  page?: { limit: number; offset: number },
): Promise<ItemPage> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const { ids, total } = await searchIds(supabase, scope, params, context, page);
  const items = await itemsByIds(supabase, userId, ids);
  return { items, total, hasMore: total > ids.length };
}

/** How many of the user's items of each type a section holds (for its type filter). */
export async function getTypeCounts(column: TypeCountColumn) {
  await requireUserId();
  const supabase = await createClient();
  // The view runs with the caller's permissions, so it only counts their items.
  const { data, error } = await supabase.from("library_type_counts").select(`type, ${column}`);
  if (error) throw new Error(`Couldn't load your library: ${error.message}`);

  const counts: Partial<Record<ItemType, number>> = {};
  for (const row of data ?? []) {
    const value = Number((row as Record<string, unknown>)[column] ?? 0);
    if (isItemType(row.type) && value > 0) counts[row.type] = value;
  }
  return counts;
}

// -----------------------------------------------------------------------------
// Tags
// -----------------------------------------------------------------------------

export interface TagSummary {
  id: string;
  name: string;
  /** Saves (not in Trash) with this tag. */
  count: number;
}

/** The user's tags, A–Z, with how many saves use each. */
export const listTags = cache(async (): Promise<TagSummary[]> => {
  await requireUserId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tag_counts")
    .select("id, name, item_count")
    .order("name", { ascending: true })
    .limit(1000);
  if (error) throw new Error(`Couldn't load your tags: ${error.message}`);
  return (data ?? []).flatMap((row) =>
    row.id && row.name ? [{ id: row.id, name: row.name, count: Number(row.item_count ?? 0) }] : [],
  );
});

// -----------------------------------------------------------------------------
// Collections
// -----------------------------------------------------------------------------

export interface CollectionSummary {
  id: string;
  name: string;
  description: string | null;
  kind: CollectionKind;
  /** Everyone can open it, or only its owner. */
  visibility: Visibility;
  /** Its public address, which stays the same while it's private. */
  slug: string;
  /** Smart collections only. */
  rules: SmartRules | null;
  /**
   * Things in it (not counting Trash); for smart collections, current matches.
   * With posts from Community that its owner put in it.
   */
  itemCount: number;
  createdAt: string;
  updatedAt: string;
  /** The chosen cover (uploaded image or one of the saves), if any. */
  cover: string | null;
  coverItemId: string | null;
  hasUploadedCover: boolean;
  /** Up to three images from its saves, for the mosaic. */
  images: string[];
}

type ImageRow = {
  id: string;
  thumbnail_url: string | null;
  deleted_at: string | null;
  item_assets: { id: string; kind: string }[] | null;
};

/** The image a card shows for an item row (stored thumbnail first). */
export function rowImage(row: ImageRow | null | undefined) {
  if (!row || row.deleted_at) return null;
  const thumb = row.item_assets?.find((asset) => asset.kind === "thumbnail");
  return thumb ? assetUrl(thumb.id) : row.thumbnail_url;
}

/** URL of an uploaded collection cover; the version changes when the cover does. */
export function collectionCoverUrl(id: string, coverPath: string) {
  const version =
    coverPath
      .split("/")
      .pop()
      ?.replace(/\.[a-z]+$/, "") ?? "";
  return `/api/library/collections/${id}/cover?v=${encodeURIComponent(version)}`;
}

export const IMAGE_COLUMNS = "id, thumbnail_url, deleted_at, item_assets(id, kind)";

/** Pictures of posts that someone chose as covers of their collections. */
async function postCovers(supabase: Db, ids: string[]) {
  const covers = new Map<string, string>();
  const parts = await Promise.all(
    inBatches(ids).map((batch) =>
      supabase.from("guide_recommendations").select("id, cover_id").in("id", batch),
    ),
  );
  for (const { data, error } of parts) {
    if (error) throw new Error(`Couldn't load your collections: ${error.message}`);
    for (const row of data)
      if (row.id && row.cover_id) covers.set(row.id, publicMediaUrl(row.cover_id));
  }
  return covers;
}

/** How much is in collections: in all of the user's, or only in some. */
async function countIn(supabase: Db, ids?: string[]) {
  const stats = supabase.from("collection_stats").select("collection_id, item_count, post_count");
  const { data, error } = await (ids ? stats.in("collection_id", ids) : stats);
  if (error) throw new Error(`Couldn't load your collections: ${error.message}`);
  return new Map(
    data.map((row) => [
      row.collection_id,
      { own: Number(row.item_count ?? 0), posts: Number(row.post_count ?? 0) },
    ]),
  );
}

/** Count and first pictures of smart collections, which come from their rules. */
async function smartContents(
  supabase: Db,
  userId: string,
  collections: { id: string; kind: string; rules: Json | null }[],
) {
  const found = await Promise.all(
    collections
      .filter((row) => row.kind === "smart")
      .map(async ({ id, rules: stored }) => {
        const rules = parseSmartRules(stored);
        const matches = rules
          ? await searchIds(
              supabase,
              { state: "active" },
              defaultListParams,
              { rules },
              { limit: 8, offset: 0 },
            )
          : { total: 0, ids: [] };
        return { id, ...matches };
      }),
  );
  const ids = [...new Set(found.flatMap((entry) => entry.ids))];
  const images = new Map<string, string | null>();
  const parts = await Promise.all(
    inBatches(ids).map((batch) =>
      supabase.from("items").select(IMAGE_COLUMNS).eq("user_id", userId).in("id", batch),
    ),
  );
  for (const row of parts.flatMap((part) => part.data ?? [])) images.set(row.id, rowImage(row));
  return new Map(
    found.map((entry) => [
      entry.id,
      { total: entry.total, images: entry.ids.flatMap((id) => images.get(id) ?? []) },
    ]),
  );
}

/**
 * The user's collections, most recently updated first, with counts and covers:
 * all of them, the `newest` few, or one. What's in the others isn't looked at.
 */
async function readCollections(
  which: { id?: string; newest?: number } = {},
): Promise<CollectionSummary[]> {
  const userId = await requireUserId();
  const supabase = await createClient();
  let query = supabase
    .from("collections")
    .select(
      `id, name, description, kind, visibility, slug, rules, cover_path, cover_item_id, cover_publication_id, created_at, updated_at, cover_item:items!collections_cover_item_fk(${IMAGE_COLUMNS}), covers:collection_items(position, items(${IMAGE_COLUMNS}))`,
    )
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .order("position", { referencedTable: "covers", ascending: true })
    .limit(8, { referencedTable: "covers" });
  if (which.id) query = query.eq("id", which.id);
  if (which.newest) query = query.limit(which.newest);

  // The newest few aren't known before they've been read; the others are.
  const known = which.id ? countIn(supabase, [which.id]) : which.newest ? null : countIn(supabase);
  const [{ data, error }, knownCounts] = await Promise.all([query, known]);
  if (error) throw new Error(`Couldn't load your collections: ${error.message}`);
  if (!data.length) return [];
  const [counts, chosenPosts, smart] = await Promise.all([
    knownCounts ??
      countIn(
        supabase,
        data.map(({ id }) => id),
      ),
    postCovers(
      supabase,
      data.flatMap((row) => row.cover_publication_id ?? []),
    ),
    smartContents(supabase, userId, data),
  ]);

  return data.map((row) => {
    const kind: CollectionKind = row.kind === "smart" ? "smart" : "manual";
    const images =
      kind === "smart"
        ? (smart.get(row.id)?.images ?? [])
        : row.covers.flatMap((link) => rowImage(link.items) ?? []);
    const count = counts.get(row.id);
    const cover = row.cover_path
      ? collectionCoverUrl(row.id, row.cover_path)
      : (rowImage(row.cover_item) ?? chosenPosts.get(row.cover_publication_id ?? "") ?? null);
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      kind,
      visibility: toVisibility(row.visibility),
      slug: row.slug,
      rules: kind === "smart" ? parseSmartRules(row.rules) : null,
      itemCount:
        (kind === "smart" ? (smart.get(row.id)?.total ?? 0) : (count?.own ?? 0)) +
        (count?.posts ?? 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      cover,
      coverItemId: row.cover_item_id,
      hasUploadedCover: Boolean(row.cover_path),
      images: images.slice(0, 3),
    };
  });
}

/** All of the user's collections, most recently updated first, with counts and covers. */
export const listCollections = cache(() => readCollections());

/** Only the first few of those. */
export const listNewestCollections = (count: number) => readCollections({ newest: count });

/** One of the user's collections, or null if it doesn't exist (or isn't theirs). */
export const getCollection = cache(async (id: string) =>
  UUID.test(id) ? ((await readCollections({ id }))[0] ?? null) : null,
);

/** The name of one of them, for where nothing else about it is shown. */
export async function getCollectionName(id: string): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const userId = await requireUserId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("collections")
    .select("name")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load your collections: ${error.message}`);
  return data?.name ?? null;
}

/** A collection of the user's that a save can be put in. */
export interface CollectionChoice {
  id: string;
  name: string;
  visibility: Visibility;
  /** Whether the save is already in it. */
  member: boolean;
  itemCount: number;
  updatedAt: string;
}

/** The user's own (not smart) collections, last used first, and which hold a save. */
export async function listCollectionChoices(itemId?: string | null): Promise<CollectionChoice[]> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const [collections, stats, links] = await Promise.all([
    supabase
      .from("collections")
      .select("id, name, visibility, updated_at")
      .eq("user_id", userId)
      .eq("kind", "manual")
      .order("updated_at", { ascending: false })
      .limit(500),
    supabase.from("collection_stats").select("collection_id, item_count, post_count"),
    itemId && UUID.test(itemId)
      ? supabase
          .from("collection_items")
          .select("collection_id")
          .eq("item_id", itemId)
          .eq("user_id", userId)
      : { data: [], error: null },
  ]);
  const error = collections.error ?? stats.error ?? links.error;
  if (error) throw new Error(`Couldn't load your collections: ${error.message}`);
  const counts = new Map(
    (stats.data ?? []).map((row) => [
      row.collection_id,
      Number(row.item_count ?? 0) + Number(row.post_count ?? 0),
    ]),
  );
  const members = new Set((links.data ?? []).map((link) => link.collection_id));
  return (collections.data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    visibility: toVisibility(row.visibility),
    member: members.has(row.id),
    itemCount: counts.get(row.id) ?? 0,
    updatedAt: row.updated_at,
  }));
}

/** One of the user's own items (including archived and trashed ones), or null. */
export const getItem = cache(async (id: string): Promise<LibraryItem | null> => {
  if (!UUID.test(id)) return null;
  const userId = await requireUserId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(
      `${ITEM_COLUMNS}, shown:publications(status, guide_entries!guide_entries_publication_id_fkey(collections!guide_entries_guide_id_user_id_fkey(name, slug, visibility)))`,
    )
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load this item: ${error.message}`);
  if (!data) return null;
  const { shown, ...row } = data;
  const seen = shown
    .filter((publication) => publication.status !== "unpublished")
    .flatMap((publication) => publication.guide_entries)
    .flatMap(({ collections: held }) =>
      held?.visibility === "public" ? [{ title: held.name, slug: held.slug }] : [],
    );
  const item = toLibraryItem(row);
  return seen.length && !item.deletedAt ? { ...item, shownIn: seen } : item;
});

/** What's in one of the user's saves, beyond what every list shows of it. */
export interface ItemContent {
  notes: ItemNotes;
  /** What public sources say about a film, show, book or game. */
  about: KnownAbout | null;
  /** The text there is of it, which is only loaded when someone wants to read it. */
  text: { kind: string; byHand: boolean } | null;
}

export const NO_CONTENT: ItemContent = { notes: NO_NOTES, about: null, text: null };

export async function getItemContent(id: string): Promise<ItemContent> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const [notes, text] = await Promise.all([
    supabase
      .from("item_notes")
      .select("page, ai, about")
      .eq("item_id", id)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("item_extracts")
      .select("kind, by_hand")
      .eq("item_id", id)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const error = notes.error ?? text.error;
  if (error) throw new Error(`Couldn't load its notes: ${error.message}`);
  return {
    notes: readNotes(notes.data),
    about: readKnownAbout(notes.data?.about),
    text: text.data ? { kind: text.data.kind, byHand: text.data.by_hand } : null,
  };
}

/** How many of the newest saves are looked through for ones that go together. */
const ALIKE_SCAN = 400;

/** What else the user has saved that goes with this one, for the wall under it. */
export async function listAlike(item: LibraryItem): Promise<LibraryItem[]> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(
      "id, type, genre:metadata->details->>genre, item_tags(tag_id), collection_items(collection_id)",
    )
    .eq("user_id", userId)
    .neq("id", item.id)
    .is("deleted_at", null)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(ALIKE_SCAN);
  if (error) throw new Error(`Couldn't look for similar saves: ${error.message}`);
  const subject = {
    id: item.id,
    type: item.type,
    genres: genresOf((item.metadata.details as { genre?: unknown } | undefined)?.genre),
    tags: item.tags.map(({ id }) => id),
    collections: item.collections.map(({ id }) => id),
  };
  const others = data.map((row) => ({
    id: row.id,
    type: row.type as ItemType,
    genres: genresOf(row.genre),
    tags: row.item_tags.map(({ tag_id }) => tag_id),
    collections: row.collection_items.map(({ collection_id }) => collection_id),
  }));
  return itemsByIds(supabase, userId, rankAlike(subject, others));
}

/** The readable text found in one of the user's saves, or added by them; null without one. */
export async function getItemText(id: string): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const userId = await requireUserId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("item_extracts")
    .select("content")
    .eq("item_id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load the text: ${error.message}`);
  return data?.content ?? null;
}

/** Most places shown on the personal map at once. */
export const MAP_PLACES_MAX = 1000;

/** The user's own saved places (not archived or in Trash), newest first, for the map. */
export async function listMapPlaces(): Promise<LibraryItem[]> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("user_id", userId)
    .eq("type", "place")
    .is("deleted_at", null)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(MAP_PLACES_MAX);
  if (error) throw new Error(`Couldn't load your places: ${error.message}`);
  return (data ?? []).map(toLibraryItem);
}

// -----------------------------------------------------------------------------
// Detail filter choices (genres, authors, platforms)
// -----------------------------------------------------------------------------

const FACET_SCAN_MAX = 2000;
const FACET_OPTIONS_MAX = 40;

/**
 * The most common values of a detail (genre, author, platform) across the
 * user's own saves of the given types, for a section's filter menu. Lists
 * like "Crime, Drama" count as two values.
 */
export async function listFacetOptions(
  types: readonly ItemType[],
  key: "genre" | "author" | "platform",
): Promise<string[]> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(`value:metadata->details->>${key}`)
    .eq("user_id", userId)
    .in("type", [...types])
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(FACET_SCAN_MAX);
  if (error) throw new Error(`Couldn't load filters: ${error.message}`);

  const counts = new Map<string, { label: string; count: number }>();
  for (const row of (data ?? []) as { value: unknown }[]) {
    if (typeof row.value !== "string") continue;
    for (const part of row.value.split(/[,/|;]|\s&\s/)) {
      const label = part.replace(/\s+/g, " ").trim().slice(0, 60);
      if (label.length < 2) continue;
      const id = label.toLowerCase();
      const entry = counts.get(id);
      if (entry) entry.count += 1;
      else counts.set(id, { label, count: 1 });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, FACET_OPTIONS_MAX)
    .map((entry) => entry.label)
    .sort((a, b) => a.localeCompare(b));
}

export interface FilterChoices {
  tags: TagSummary[];
  collections: CollectionChoice[];
  /** Genres, authors and platforms of what's in the section. */
  facets: Partial<Record<Facet, string[]>>;
}

/** Everything a list's filters can be set to. */
export async function getFilterChoices(sectionId: string): Promise<FilterChoices> {
  const section = librarySections.find(({ id }) => id === sectionId);
  const [tags, collections, facets] = await Promise.all([
    listTags(),
    listCollectionChoices(),
    Promise.all(
      (section?.tracker?.facets ?? []).map(async (facet) => [
        facet,
        await listFacetOptions(section?.scope?.types ?? [], facetDetailKey[facet]),
      ]),
    ),
  ]);
  return { tags, collections, facets: Object.fromEntries(facets) };
}

const SUGGESTED_SAVES = 6;
const SUGGESTED_COLLECTIONS = 2;
/** Enough of the newest matches to pick the best titles from. */
const CONSIDERED = 30;

/** Things to choose from when someone wants to share a review. */
const TO_REVIEW = 24;

/**
 * What the user has watched, read, played, visited or cooked without saying
 * what they think of it, latest first. Each leads to where that's written.
 */
export async function listToReview(): Promise<OwnSuggestion[]> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("user_id", userId)
    .in("type", [...LIBRARY_TYPES])
    .neq("status", "saved")
    .is("review", null)
    .is("deleted_at", null)
    .is("archived_at", null)
    .order("completed_on", { ascending: false, nullsFirst: false })
    .order("updated_at", { ascending: false })
    .limit(TO_REVIEW);
  if (error) throw new Error(`Couldn't load your library: ${error.message}`);
  return data
    .map(toLibraryItem)
    .filter((item) => item.publication?.status !== "published")
    .map((item) => ({
      key: item.id,
      href: `${itemHref(item.type, item.id)}#your-review`,
      title: item.title,
      meta: [statusLabel(item.type, item.status), item.rating && `${item.rating}/${RATING_MAX}`]
        .filter(Boolean)
        .join(" · "),
      image: itemImage(item),
      type: item.type,
    }));
}

/** The user's own saves and collections that fit what's been typed so far, best first. */
export async function suggestSaves(query: string): Promise<OwnSuggestion[]> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const terms = searchTerms(query);
  if (!terms.length) return [];

  const [found, collections] = await Promise.all([
    searchIds(supabase, { state: "active" }, { ...defaultListParams, q: query }, undefined, {
      limit: CONSIDERED,
      offset: 0,
    }).then(({ ids }) => itemsByIds(supabase, userId, ids)),
    supabase
      .from("collections")
      .select("id, name, kind")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(500),
  ]);
  if (collections.error) {
    throw new Error(`Couldn't search your collections: ${collections.error.message}`);
  }

  const named = (collections.data ?? [])
    .filter(({ name }) => terms.every((term) => nameHas(name, term)))
    .slice(0, SUGGESTED_COLLECTIONS);
  const match = (item: LibraryItem) => typedMatch(query, item.title, itemFacts(item).join(" "));
  // The search is newest first, which settles equally good titles.
  const best = found.sort((a, b) => match(b) - match(a)).slice(0, SUGGESTED_SAVES);
  return [
    ...named.map(({ id, name, kind }) => ({
      key: `collection:${id}`,
      href: `/library/collections/${id}`,
      title: name,
      meta: kind === "smart" ? "Smart collection" : "Collection",
      image: null,
      type: "collection" as const,
    })),
    ...best.map((item) => ({
      key: item.id,
      href: itemHref(item.type, item.id),
      title: item.title,
      meta: [itemTypeMeta[item.type].label, ...itemFacts(item)].join(" · "),
      image: itemImage(item),
      type: item.type,
    })),
  ];
}
