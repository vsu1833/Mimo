import type { ItemType } from "./item-types";

/** What tells whether two saves go together. */
export interface Trait {
  id: string;
  type: ItemType;
  genres: string[];
  tags: string[];
  collections: string[];
}

/** Kinds that go together: whoever looks at a film may like to see a show or a video. */
const KIN: readonly (readonly ItemType[])[] = [
  ["movie", "tv_show", "video"],
  ["book", "article", "quote", "note", "pdf"],
  ["recipe", "place"],
  ["game", "video"],
  ["image", "social_post", "product"],
  ["article", "website", "guide"],
];

const shared = (a: string[], b: string[]) => a.filter((one) => b.includes(one)).length;

/** How well one goes with the other; 0 when nothing connects them. */
export function likeness(a: Trait, b: Trait) {
  const kind =
    a.type === b.type
      ? 3
      : KIN.some((kinds) => kinds.includes(a.type) && kinds.includes(b.type))
        ? 1
        : 0;
  return (
    kind +
    4 * Math.min(2, shared(a.collections, b.collections)) +
    4 * Math.min(2, shared(a.tags, b.tags)) +
    2 * Math.min(2, shared(a.genres, b.genres))
  );
}

/** At most this many are shown, and what doesn't go with it only fills up this many. */
const MOST = 24;
const ENOUGH = 12;

/**
 * Which of someone's saves to show under another one: what goes with it best
 * comes first, and otherwise what's newest, as they're given.
 */
export function rankAlike(subject: Trait, others: Trait[]) {
  const ranked = others
    .map((one) => ({ id: one.id, score: likeness(subject, one) }))
    .toSorted((a, b) => b.score - a.score);
  const close = ranked.filter(({ score }) => score > 0).length;
  return ranked.slice(0, Math.min(MOST, Math.max(close, ENOUGH))).map(({ id }) => id);
}

export const genresOf = (value: unknown) =>
  typeof value === "string"
    ? value
        .split(",")
        .map((genre) => genre.trim().toLowerCase())
        .filter(Boolean)
    : [];
