import type { Route } from "next";
import { isRating } from "@/lib/rating";
import { nameHas } from "@/lib/text-match";
import { isItemType, type ItemStatus, type ItemType } from "./item-types";
import { isSourcePlatform, sourcePlatformOf, type SourcePlatformId } from "./platforms";
import type { LibrarySection, SectionScope } from "./sections";
import type { LibraryItem } from "./types";

/**
 * Library list state lives in the URL, so filters survive a refresh and the
 * server renders exactly what the user asked for:
 *
 *   ?q=&type=&tags=<id>,<id>&collection=<id>&platform=&fav=1&saved=30
 *   &archived=include|only&progress=want|done|queued|active|dropped
 *   &genre=&author=&device=&rated=8&sort=&page=
 *
 * Everything here is pure and shared by the server (querying) and the client
 * (links, optimistic updates).
 */

export const SORTS = ["recent", "oldest", "title", "updated", "rating", "year", "manual"] as const;
export type Sort = (typeof SORTS)[number];

export const sortLabels: Record<Sort, string> = {
  recent: "Newest first",
  oldest: "Oldest first",
  title: "Title A–Z",
  updated: "Recently updated",
  rating: "Top rated",
  year: "Release year",
  manual: "Collection order",
};

/** "Saved in the last N days" choices. */
export const SAVED_WITHIN = [7, 30, 90, 365] as const;
export type SavedWithin = (typeof SAVED_WITHIN)[number];

export const savedWithinLabels: Record<SavedWithin, string> = {
  7: "Last 7 days",
  30: "Last 30 days",
  90: "Last 3 months",
  365: "Last year",
};

/**
 * Status filters. Films, recipes and places use "want" (not done yet) and
 * "done"; shows, books and games tell every status apart.
 */
export const PROGRESS_FILTERS = ["want", "queued", "active", "done", "dropped"] as const;
export type ProgressFilter = (typeof PROGRESS_FILTERS)[number] | null;

/** Item statuses each progress filter matches. */
export const progressStatuses = {
  want: ["saved", "in_progress"],
  queued: ["saved"],
  active: ["in_progress"],
  done: ["completed"],
  dropped: ["dropped"],
} as const satisfies Record<NonNullable<ProgressFilter>, readonly ItemStatus[]>;

/**
 * Detail filters: a film's genre, a book's author, a game's platform. The URL
 * key for a game platform is `device`, as `platform` is the source filter.
 */
export const FACETS = ["genre", "author", "device"] as const;
export type Facet = (typeof FACETS)[number];
/** Where each facet is stored in `metadata.details`. */
export const facetDetailKey = { genre: "genre", author: "author", device: "platform" } as const;
export const FACET_MAX = 60;

/** Archived saves: hidden (default), shown alongside, or shown alone. */
export type ArchivedFilter = "include" | "only" | null;

/** Whole rows of two, three, four and six cards. */
export const PAGE_SIZE = 36;
export const MAX_PAGE = 50;
export const MAX_FILTER_TAGS = 10;
const MAX_QUERY_LENGTH = 200;
const MAX_TERMS = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ListParams {
  q: string;
  type: ItemType | null;
  sort: Sort;
  /** How many pages are shown (Load more increases it). */
  page: number;
  /** Tag ids; an item needs every one. */
  tags: string[];
  collection: string | null;
  platform: SourcePlatformId | null;
  favorite: boolean;
  saved: SavedWithin | null;
  archived: ArchivedFilter;
  progress: ProgressFilter;
  genre: string | null;
  author: string | null;
  device: string | null;
  /** Only items rated at least this, out of 10. */
  rated: number | null;
}

export const defaultListParams: ListParams = {
  q: "",
  type: null,
  sort: "recent",
  page: 1,
  tags: [],
  collection: null,
  platform: null,
  favorite: false,
  saved: null,
  archived: null,
  progress: null,
  genre: null,
  author: null,
  device: null,
  rated: null,
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/** Reads list params from a URL, ignoring anything invalid. */
export function parseListParams(raw: RawParams, defaultSort: Sort = "recent"): ListParams {
  const q = (first(raw.q) ?? "").slice(0, MAX_QUERY_LENGTH);
  const type = first(raw.type);
  const sort = first(raw.sort);
  const page = Number.parseInt(first(raw.page) ?? "", 10);
  const tags = (first(raw.tags) ?? "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter((id) => UUID.test(id));
  const collection = first(raw.collection)?.toLowerCase();
  const platform = first(raw.platform);
  const saved = Number(first(raw.saved));
  const archived = first(raw.archived);
  const progress = first(raw.progress);
  const rated = Number(first(raw.rated));
  const facet = (key: Facet) => {
    const value = (first(raw[key]) ?? "").replace(/\s+/g, " ").trim().slice(0, FACET_MAX);
    return value || null;
  };

  return {
    q,
    type: isItemType(type) ? type : null,
    sort: (SORTS as readonly string[]).includes(sort ?? "") ? (sort as Sort) : defaultSort,
    page: Number.isFinite(page) ? Math.min(Math.max(page, 1), MAX_PAGE) : 1,
    tags: [...new Set(tags)].slice(0, MAX_FILTER_TAGS),
    collection: collection && UUID.test(collection) ? collection : null,
    platform: isSourcePlatform(platform) ? platform : null,
    favorite: first(raw.fav) === "1",
    saved: (SAVED_WITHIN as readonly number[]).includes(saved) ? (saved as SavedWithin) : null,
    archived: archived === "include" || archived === "only" ? archived : null,
    progress: (PROGRESS_FILTERS as readonly string[]).includes(progress ?? "")
      ? (progress as ProgressFilter)
      : null,
    genre: facet("genre"),
    author: facet("author"),
    device: facet("device"),
    rated: isRating(rated) ? rated : null,
  };
}

/** Builds a link for the given params, leaving defaults out of the URL. */
export function listHref(
  pathname: string,
  params: Partial<ListParams>,
  defaultSort: Sort = "recent",
): Route {
  const search = new URLSearchParams();
  const q = params.q?.trim();
  if (q) search.set("q", q);
  if (params.type) search.set("type", params.type);
  if (params.tags?.length) search.set("tags", params.tags.join(","));
  if (params.collection) search.set("collection", params.collection);
  if (params.platform) search.set("platform", params.platform);
  if (params.favorite) search.set("fav", "1");
  if (params.saved) search.set("saved", String(params.saved));
  if (params.archived) search.set("archived", params.archived);
  if (params.progress) search.set("progress", params.progress);
  for (const key of FACETS) {
    const value = params[key]?.trim();
    if (value) search.set(key, value);
  }
  if (params.rated) search.set("rated", String(params.rated));
  if (params.sort && params.sort !== defaultSort) search.set("sort", params.sort);
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const query = search.toString();
  return (query ? `${pathname}?${query}` : pathname) as Route;
}

/**
 * Another part of the library, searched and filtered the same way. What only
 * made sense where it came from (a genre, a status, a sort) stays behind.
 */
export function sectionHref(section: Pick<LibrarySection, "href" | "tracker">, params: ListParams) {
  const { q, tags, collection, platform, favorite, saved, archived, sort } = params;
  const everywhere = sort !== "rating" && sort !== "year" && sort !== "manual";
  return listHref(section.href, {
    q,
    tags,
    collection,
    platform,
    favorite,
    saved,
    archived,
    sort: everywhere || section.tracker?.sorts.includes(sort) ? sort : undefined,
  });
}

/** How many of the filters in the filters dialog are on (not search, type, status or sort). */
export function activeFilterCount(params: ListParams) {
  return (
    params.tags.length +
    (params.collection ? 1 : 0) +
    (params.platform ? 1 : 0) +
    (params.favorite ? 1 : 0) +
    (params.saved ? 1 : 0) +
    (params.archived ? 1 : 0) +
    FACETS.filter((key) => params[key]).length +
    (params.rated ? 1 : 0)
  );
}

/** Whether any search or filter narrows the list. */
export function isFiltered(params: ListParams) {
  return Boolean(params.q.trim() || params.type || params.progress || activeFilterCount(params));
}

/** Splits a search into lower-cased words; every word must match. "#gift" looks for gift. */
export function searchTerms(q: string) {
  const terms = q
    .toLowerCase()
    .split(/\s+/)
    .map((term) => term.replace(/^#+(?=.)/, ""));
  return [...new Set(terms.filter(Boolean))].slice(0, MAX_TERMS);
}

/** Item types a query is limited to, combining the section and the filters. */
export function effectiveTypes(scope: SectionScope, params: ListParams) {
  const types: readonly ItemType[] | undefined = scope.types;
  if (!params.type) return types;
  return types ? types.filter((type) => type === params.type) : [params.type];
}

/** Which saves a list shows by state, combining the section and the Archived filter. */
export function effectiveState(scope: SectionScope, params: ListParams) {
  if (scope.state !== "active" || !params.archived) return scope.state;
  return params.archived === "include" ? "kept" : "archived";
}

/** Earliest creation time for "recent" sections and the Saved filter. */
export function recentSince(days: number, now = Date.now()) {
  return new Date(now - days * 24 * 60 * 60 * 1000).toISOString();
}

/** The narrower of the section's and the filter's "saved within" windows. */
export function effectiveSavedWithin(scope: SectionScope, params: ListParams) {
  const windows = [scope.recentDays, params.saved ?? undefined].filter(
    (days): days is number => typeof days === "number",
  );
  return windows.length ? Math.min(...windows) : null;
}

function stateOf(item: LibraryItem) {
  return item.deletedAt ? "trashed" : item.archivedAt ? "archived" : "active";
}

/**
 * Whether an item belongs in a list. Mirrors the server query, so optimistic
 * updates can drop items that no longer belong (e.g. after archiving).
 * Collection membership isn't known on the client, so it isn't checked here.
 */
export function matchesList(item: LibraryItem, scope: SectionScope, params: ListParams) {
  const wanted = effectiveState(scope, params);
  const state = stateOf(item);
  if (wanted === "kept" ? state === "trashed" : state !== wanted) return false;
  if (scope.captured && item.origin === "library") return false;
  if ((scope.favorite || params.favorite) && !item.favorite) return false;
  if (
    params.progress &&
    !(progressStatuses[params.progress] as readonly ItemStatus[]).includes(item.status)
  ) {
    return false;
  }
  if (params.rated && (item.rating ?? 0) < params.rated) return false;
  for (const key of FACETS) {
    const wanted = params[key]?.trim().toLowerCase();
    if (!wanted) continue;
    const stored = (item.metadata.details as Record<string, unknown> | undefined)?.[
      facetDetailKey[key]
    ];
    if (typeof stored !== "string" || !stored.toLowerCase().includes(wanted)) return false;
  }
  const within = effectiveSavedWithin(scope, params);
  if (within && item.createdAt < recentSince(within)) return false;
  const types = effectiveTypes(scope, params);
  if (types && !types.includes(item.type)) return false;
  if (params.platform && sourcePlatformOf(item) !== params.platform) return false;
  if (params.tags.length) {
    const ids = new Set(item.tags.map((tag) => tag.id));
    if (!params.tags.every((id) => ids.has(id))) return false;
  }
  const terms = searchTerms(params.q);
  if (terms.length) {
    const haystack = [
      item.title,
      item.description,
      item.review,
      item.notes,
      item.source,
      item.originalUrl,
      ...item.tags.map((tag) => tag.name),
      JSON.stringify(item.metadata),
    ].join(" ");
    if (!terms.every((term) => nameHas(haystack, term))) return false;
  }
  return true;
}

/** Orders items the way the server does ("manual" keeps the server's order). */
export function compareItems(sort: Sort) {
  return (a: LibraryItem, b: LibraryItem) => {
    if (sort === "manual") return 0;
    if (sort === "title") {
      return a.title.toLowerCase().localeCompare(b.title.toLowerCase()) || a.id.localeCompare(b.id);
    }
    if (sort === "rating") {
      return (
        (b.rating ?? 0) - (a.rating ?? 0) ||
        b.createdAt.localeCompare(a.createdAt) ||
        b.id.localeCompare(a.id)
      );
    }
    if (sort === "year") {
      return (
        (releaseYear(b) ?? 0) - (releaseYear(a) ?? 0) ||
        b.createdAt.localeCompare(a.createdAt) ||
        b.id.localeCompare(a.id)
      );
    }
    if (sort === "updated") {
      return b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id);
    }
    const byDate = a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
    return sort === "oldest" ? byDate : -byDate;
  };
}

/** The year a film, show, book or game came out, as the database reads it. */
export function releaseYear(item: LibraryItem) {
  const raw = (item.metadata.details as Record<string, unknown> | undefined)?.year;
  const match = typeof raw === "string" ? raw.match(/\b(1\d{3}|20\d\d|2100)\b/) : null;
  return match ? Number(match[1]) : null;
}
