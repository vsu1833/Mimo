import type { Route } from "next";
import type { LibraryType } from "./item-types";

/** What someone captured. */
export const SAVED_PATH = "/saved" satisfies Route;
/** What they watch, read, play, visit and cook. */
export const LIBRARY_PATH = "/library" satisfies Route;
/** Both together, to search and filter. */
export const EVERYTHING_PATH = "/search" satisfies Route;

/** The shelves of someone's library: each kind has its own, and each thing on it a page. */
export const SHELF_PATHS = {
  movie: "/library/movies",
  tv_show: "/library/tv-shows",
  book: "/library/books",
  game: "/library/games",
  place: "/library/places",
  recipe: "/library/recipes",
} as const satisfies Record<LibraryType, Route>;

/** Kinds of saves whose pages were under the library before Saved had its own place. */
const MOVED = /^\/library\/(videos|social|images|documents|notes)$/;

/** Public collections had a list and an editor of their own, apart from the library's. */
const PUBLIC_COLLECTIONS = /^\/profile\/collections(?:\/([^/]+))?$/;

/** What a list's address can say. `/library` was a list of everything, and could say all of it. */
const LIST_KEYS =
  "q type tags collection platform fav saved archived progress genre author device rated sort page";

/**
 * Where an address leads now that was somewhere else before (when Saved and My
 * Library were one place, and public collections apart from the others), with
 * what it searched and filtered; null for any other address.
 */
export function movedAddress(pathname: string, params: URLSearchParams): string | null {
  const to = (path: string, without?: string) => {
    const kept = new URLSearchParams([...params].filter(([key]) => key !== without)).toString();
    return kept ? `${path}?${kept}` : path;
  };
  // A save's details used to open over whatever list it was in, and have a page now.
  const item = params.get("item");
  if (item && /^\/(home|library|saved)(\/|$)/.test(pathname)) {
    return `${SAVED_PATH}/${encodeURIComponent(item)}`;
  }
  const kind = MOVED.exec(pathname)?.[1];
  if (kind) return to(`${SAVED_PATH}/${kind}`);
  const shared = PUBLIC_COLLECTIONS.exec(pathname);
  if (shared) return to(`/library/collections${shared[1] ? `/${shared[1]}/arrange` : ""}`);
  if (pathname !== LIBRARY_PATH || !LIST_KEYS.split(" ").some((key) => params.has(key))) {
    return null;
  }
  const type = params.get("type");
  if (type && type in SHELF_PATHS) return to(SHELF_PATHS[type as LibraryType], "type");
  return to(type ? SAVED_PATH : EVERYTHING_PATH);
}
