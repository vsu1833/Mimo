import type { ItemDetails } from "@/features/library/details";
import type { MediaType } from "@/features/library/tracker-schema";
import { fold } from "@/lib/text-match";

/** Who a work is by, as its details call them. */
const MAKERS: Record<MediaType, string> = {
  movie: "director",
  tv_show: "creator",
  book: "author",
  game: "developer",
};

/** "Lana Wachowski, Lilly Wachowski" → each of them */
const names = (value: unknown) =>
  typeof value === "string"
    ? fold(value)
        .split(/,|;|&|\band\b/)
        .map((name) => name.replace(/[^\p{L}\p{N}]+/gu, ""))
        .filter(Boolean)
    : [];

const year = (value: unknown) => /\b\d{4}\b/.exec(String(value ?? ""))?.[0] ?? null;

/**
 * Whether two works with one title are the same, going by what both sides say.
 * A film is told apart by its year; a book, which comes out again and again,
 * by its author. Saying nothing isn't enough.
 */
export function isSameWork(type: MediaType, a: ItemDetails, b: ItemDetails) {
  const [years, others] = [year(a.year), year(b.year)];
  const sameYear = years && others ? years === others : null;
  const [by, otherBy] = [names(a[MAKERS[type]]), names(b[MAKERS[type]])];
  const sameMaker = by.length && otherBy.length ? by.some((name) => otherBy.includes(name)) : null;
  const [first, second] = type === "book" ? [sameMaker, sameYear] : [sameYear, sameMaker];
  return first ?? second ?? false;
}
