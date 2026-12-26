import { isTopicKey } from "@/features/discovery/filters";
import { isMapCategory, type MapCategory } from "./categories";

/** Community Maps keeps its filters in the address, so views can be shared. */

export const MAP_SORTS = ["recent", "popular"] as const;
export type MapSort = (typeof MAP_SORTS)[number];
/** How the database can order maps; "featured" is only for the front page. */
export type MapOrder = MapSort | "featured";

export interface MapFilters {
  category: MapCategory | null;
  /** A destination's key ("goa", "lisbon"). */
  destination: string | null;
  /** Only by people the viewer follows. */
  following: boolean;
}

export interface MapsState extends MapFilters {
  sort: MapSort;
}

export const NO_MAP_FILTERS: MapFilters = { category: null, destination: null, following: false };

type Params = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Reads the address. Anything unknown is ignored. */
export function parseMaps(params: Params): MapsState & { filtered: boolean } {
  const category = first(params.category);
  const destination = first(params.destination);
  const sort = first(params.sort);
  const state: MapsState = {
    category: isMapCategory(category) ? category : null,
    destination: isTopicKey(destination) ? destination : null,
    following: first(params.following) === "1",
    sort: sort === "popular" ? "popular" : "recent",
  };
  return {
    ...state,
    filtered:
      Boolean(state.category || state.destination || state.following) ||
      sort === "popular" ||
      sort === "recent",
  };
}

/** The address of a filtered list. With nothing set, the front page. */
export function mapsHref(state: Partial<MapsState> = {}) {
  const params = new URLSearchParams();
  if (state.category) params.set("category", state.category);
  if (state.destination) params.set("destination", state.destination);
  if (state.following) params.set("following", "1");
  if (state.sort && (state.sort !== "recent" || !params.size)) params.set("sort", state.sort);
  const query = params.toString();
  return query ? `/maps?${query}` : "/maps";
}
