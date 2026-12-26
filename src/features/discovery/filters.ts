import { isItemType, itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { getInterest, type InterestId } from "@/features/profile/interests";
import { isDiscoverSort, normalizePeopleQuery, type DiscoverSort } from "@/features/social/people";

/**
 * What Explore is showing, as kept in its address. Everything is optional: no
 * filters at all is the curated front page. The same address works on
 * `/explore` (signed in) and `/discover` (anyone).
 */

/** "all" is the overview of a search: a few of each kind. */
export const EXPLORE_VIEWS = ["all", "recommendations", "people", "collections"] as const;
export type ExploreView = (typeof EXPLORE_VIEWS)[number];

export const RECOMMENDATION_SORTS = [
  "for_you",
  "trending",
  "recent",
  "popular",
  "relevance",
] as const;
export type RecommendationSort = (typeof RECOMMENDATION_SORTS)[number];

export const COLLECTION_SORTS = ["recent", "popular", "relevance"] as const;
export type CollectionSort = (typeof COLLECTION_SORTS)[number];

/** Most topics that can be selected at once. */
export const MAX_TOPICS = 8;

/** A topic key as the database makes them: folded words joined by hyphens. */
const TOPIC = /^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u;

export function isTopicKey(value: unknown): value is string {
  return typeof value === "string" && value.length >= 2 && value.length <= 60 && TOPIC.test(value);
}

/** What narrows a result, whichever kind of thing is listed. */
export interface DiscoveryFilters {
  query: string;
  /** Any of these types. Empty means every type. */
  types: ItemType[];
  /** Any of these topics. Empty means every topic. */
  topics: string[];
  interest: InterestId | null;
}

export interface ExploreState extends DiscoveryFilters {
  /** Null on the front page. */
  view: ExploreView | null;
  /** Only when chosen; otherwise the view's default applies. */
  sort: string | null;
}

export const NO_FILTERS: ExploreState = {
  view: null,
  query: "",
  types: [],
  topics: [],
  interest: null,
  sort: null,
};

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** "a,b" or repeated parameters, without repeats or anything invalid. */
function list<T extends string>(
  value: string | string[] | undefined,
  valid: (entry: string) => entry is T,
  max: number,
): T[] {
  const parts = (Array.isArray(value) ? value : [value ?? ""]).flatMap((part) => part.split(","));
  return [...new Set(parts.map((part) => part.trim()).filter(valid))].slice(0, max);
}

function isOneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (options as readonly string[]).includes(value);
}

function sortFor(view: ExploreView, value: string) {
  if (view === "people") return isDiscoverSort(value) ? value : null;
  if (view === "collections") return isOneOf(COLLECTION_SORTS, value) ? value : null;
  return isOneOf(RECOMMENDATION_SORTS, value) ? value : null;
}

/** Reads an Explore address. Anything unknown is ignored rather than an error. */
export function parseExplore(params: SearchParams): ExploreState {
  const query = normalizePeopleQuery(first(params.q));
  const types = list(params.type, isItemType, 18);
  const topics = list(params.topic, isTopicKey, MAX_TOPICS);
  const interestParam = first(params.interest);
  const interest = getInterest(interestParam) ? (interestParam as InterestId) : null;
  const sortParam = first(params.sort);

  const asked = first(params.view);
  const filtered = Boolean(types.length || topics.length || interest);
  let view: ExploreView | null = isOneOf(EXPLORE_VIEWS, asked) ? asked : null;
  if (!view) {
    if (query) view = "all";
    else if (filtered || isOneOf(RECOMMENDATION_SORTS, sortParam)) view = "recommendations";
  }
  // An overview of everything only means something for a search.
  if (view === "all" && !query) view = filtered ? "recommendations" : null;

  return {
    view,
    query,
    types,
    topics,
    interest,
    sort: view ? sortFor(view, sortParam) : null,
  };
}

/** The view that applies without saying so in the address. */
function impliedView(state: ExploreState): ExploreView | null {
  if (state.query) return "all";
  return state.types.length || state.topics.length || state.interest || state.sort
    ? "recommendations"
    : null;
}

/** Address parameters for a state, leaving out whatever is implied. */
export function exploreParams(state: ExploreState): Record<string, string> {
  const out: Record<string, string> = {};
  // Always kept for people and collections, whose sorts share names with others.
  if (state.view && state.view !== impliedView(state)) out.view = state.view;
  if (state.query) out.q = state.query;
  if (state.types.length) out.type = state.types.join(",");
  if (state.topics.length) out.topic = state.topics.join(",");
  if (state.interest) out.interest = state.interest;
  if (state.sort) out.sort = state.sort;
  return out;
}

export function exploreHref(basePath: string, state: Partial<ExploreState> = {}) {
  const query = new URLSearchParams(exploreParams({ ...NO_FILTERS, ...state })).toString();
  // Commas are fine in a query and keep the address readable.
  return query ? `${basePath}?${query.replaceAll("%2C", ",")}` : basePath;
}

/** Interests that are simply a type under another name, which has its own filter. */
const TYPE_INTERESTS: readonly InterestId[] = ["recipes", "movies", "tv", "books", "gaming"];

/** Whether an interest adds anything next to the type filters. */
export function isDistinctInterest(id: InterestId) {
  return !TYPE_INTERESTS.includes(id);
}

/** Adds the value, or removes it when it's already there. */
export function toggled<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value];
}

/** How recommendations are ordered when nothing was chosen. */
export function recommendationSort(state: ExploreState, signedIn: boolean): RecommendationSort {
  const chosen = isOneOf(RECOMMENDATION_SORTS, state.sort) ? state.sort : null;
  // Best match needs something to match; For you needs someone.
  if (chosen === "relevance" && !state.query) return "recent";
  if (chosen === "for_you" && !signedIn) return "recent";
  return chosen ?? (state.query ? "relevance" : "recent");
}

export function collectionSort(state: ExploreState): CollectionSort {
  const chosen = isOneOf(COLLECTION_SORTS, state.sort) ? state.sort : null;
  if (chosen === "relevance" && !state.query) return "recent";
  return chosen ?? (state.query ? "relevance" : "recent");
}

export function peopleSort(state: ExploreState): DiscoverSort {
  return isDiscoverSort(state.sort) ? state.sort : "suggested";
}

/** A readable name for a topic when the database didn't send one. */
export function topicName(key: string) {
  const words = key.replaceAll("-", " ");
  return words.charAt(0).toLocaleUpperCase() + words.slice(1);
}

/** "Books, Movies · Drama · “dune”", to say what a list is narrowed to. */
export function describeFilters(
  filters: DiscoveryFilters,
  topicLabels: ReadonlyMap<string, string> = new Map(),
) {
  const parts: string[] = [];
  if (filters.types.length) {
    parts.push(filters.types.map((type) => itemTypeMeta[type].plural).join(", "));
  }
  if (filters.topics.length) {
    parts.push(filters.topics.map((key) => topicLabels.get(key) ?? topicName(key)).join(", "));
  }
  if (filters.interest) parts.push(getInterest(filters.interest)?.label ?? "");
  if (filters.query) parts.push(`“${filters.query}”`);
  return parts.filter(Boolean).join(" · ");
}
