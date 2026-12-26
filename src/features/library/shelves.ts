import { LIBRARY_TYPES, itemTypeMeta, type LibraryType } from "./item-types";
import type { LibraryItem } from "./types";

/** How many are on a shelf, by where someone is with them. */
export interface ShelfCounts {
  /** All of them, those they gave up on included. */
  total: number;
  planned: number;
  current: number;
  finished: number;
}

export interface Shelf {
  type: LibraryType;
  counts: ShelfCounts;
  /** Pictures of what was put there last. */
  covers: string[];
}

/** Someone's library at a glance. */
export interface Shelves {
  shelves: Shelf[];
  /** What they're in the middle of. */
  underWay: LibraryItem[];
  /** What they want to get to, newest first. */
  next: LibraryItem[];
  /** What they finished, last first. */
  lately: LibraryItem[];
}

/** Where the shelves stand, and their placeholders before that. */
export const SHELF_GRID = "grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 md:gap-x-6 md:gap-y-9";

/** The kinds someone can be in the middle of: shows, books and games. */
export const LONG_TYPES = LIBRARY_TYPES.filter((type) => itemTypeMeta[type].status?.dropped);

const WORDS: Record<LibraryType, { planned: string; current?: string; finished: string }> = {
  movie: { planned: "to watch", finished: "watched" },
  tv_show: { planned: "to watch", current: "watching", finished: "finished" },
  book: { planned: "to read", current: "reading", finished: "finished" },
  game: { planned: "to play", current: "playing", finished: "finished" },
  place: { planned: "to visit", finished: "visited" },
  recipe: { planned: "to try", finished: "cooked" },
};

/** "2 reading · 5 to read · 19 finished", leaving out what there's none of. */
export function shelfSummary(type: LibraryType, counts: ShelfCounts) {
  const words = WORDS[type];
  const planned = words.current ? counts.planned : counts.planned + counts.current;
  return [
    words.current && counts.current ? `${counts.current} ${words.current}` : null,
    planned ? `${planned} ${words.planned}` : null,
    counts.finished ? `${counts.finished} ${words.finished}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
