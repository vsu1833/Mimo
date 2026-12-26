import { suggestItems } from "@/features/lookup/browser";
import { placesMeant, suggestPlaces } from "@/features/places/search/browser";
import { placeLine } from "@/features/places/search/query";
import type { FoundPlace } from "@/features/places/search/types";
import { typedMatch } from "@/lib/text-match";
import type { FindType, Suggestion } from "./types";

/** In the order equally good answers are listed. */
export const FIND_TYPES = ["movie", "tv_show", "book", "game", "recipe", "place"] as const;

/** Several of these at once are enough to see which type was meant. */
const PER_TYPE = 3;
const MAX_ALL = 14;
/** Quick answers are waited for a moment, so the best can come first… */
const GATHER_MS = 300;
/** …and for a little longer while nothing well known fits. */
const PATIENCE_MS = 600;
/** From here on, something is well known. */
const WELL_KNOWN = 0.6;

const asPlace = (found: FoundPlace): Suggestion => ({
  key: `place:${found.key}`,
  type: "place",
  title: found.name,
  subtitle: [found.category, placeLine(found)].filter(Boolean).join(" · ") || null,
  imageUrl: null,
  known: found.known,
  found,
});

export const asSuggestions = (places: FoundPlace[]) => places.map(asPlace);

/** Suggestions of one type. */
export async function suggestOne(
  type: FindType,
  query: string,
  signal: AbortSignal,
): Promise<Suggestion[]> {
  if (type === "place") return asSuggestions(await suggestPlaces(query, signal));
  const items = await suggestItems(type, query, signal);
  return items.map((found) => ({
    key: `${type}:${found.ref}`,
    type,
    title: found.title,
    subtitle: found.subtitle,
    imageUrl: found.imageUrl,
    known: found.known,
    found,
  }));
}

const matchOf = (query: string, item: Suggestion) =>
  typedMatch(query, item.title, item.subtitle ?? "");

/** Places, with a famous one first when its name was misspelt. */
export async function suggestSpots(
  query: string,
  signal: AbortSignal,
  show: (items: Suggestion[]) => void,
  ask = suggestOne,
  meant = placesMeant,
): Promise<Suggestion[]> {
  const found = await ask("place", query, signal);
  if (!found.length || found.some((item) => isLikely(query, item))) return found;
  show(found);
  const famous = asSuggestions(await meant(query, signal).catch(() => []))
    .filter((item) => (item.known ?? 0) >= WELL_KNOWN)
    .slice(0, PER_TYPE);
  return [...famous, ...found];
}

/** Being well known counts for as much as fitting one and a half steps better. */
const FAME = 1.5;

/** Well known, and called what's typed so far: most likely what's meant. */
const isLikely = (query: string, item: Suggestion) =>
  (item.known ?? 0) >= WELL_KNOWN && matchOf(query, item) >= 3;

/**
 * The best few of each type, best first; equally good ones in the usual order.
 * Harry Potter's films and books come before a shop called just that. A type's
 * second answer counts for less than another type's first, so three villages
 * called Piran don't come before the book Piranesi. Once something clearly
 * fits, half-fitting answers are only in the way.
 */
export function rankTogether(query: string, answers: Suggestion[][]): Suggestion[] {
  const all = answers.map((items) => items.map((item) => ({ item, match: matchOf(query, item) })));
  const top = Math.max(...all.flat().map(({ match }) => match));
  const enough = top >= 3 ? 2 : 1;
  return all
    .flatMap((items) =>
      items
        .filter(({ match }) => match >= enough)
        .sort((a, b) => b.match - a.match)
        .slice(0, PER_TYPE)
        .map(({ item, match }, at) => ({ item, worth: match - at + FAME * (item.known ?? 0) })),
    )
    .sort(
      (a, b) =>
        b.worth - a.worth || FIND_TYPES.indexOf(a.item.type) - FIND_TYPES.indexOf(b.item.type),
    )
    .map(({ item }) => item);
}

/**
 * Asks about every type at once, and shows what's there as soon as there is
 * something. Later answers go below, so what's shown stays where it is. Only
 * something well known still gets the place it deserves: the series The Crown
 * isn't left under six pubs because its source took a second longer.
 */
export async function suggestAll(
  query: string,
  signal: AbortSignal,
  show: (items: Suggestion[], note?: string | null) => void,
  nameOf: (type: FindType) => string,
  ask: typeof suggestOne = suggestOne,
): Promise<Suggestion[]> {
  const waiting = new Set<FindType>(FIND_TYPES);
  const failed: FindType[] = [];
  const answers: Suggestion[][] = [];
  let shown: Suggestion[] = [];
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstError: unknown;

  const list = (types: Iterable<FindType>) => [...types].map(nameOf).join(", ");
  const noteNow = () =>
    waiting.size && shown.length
      ? `Still looking for ${list(waiting)}…`
      : failed.length
        ? `No answer for ${list(failed)}. The rest is here.`
        : null;
  const publish = () => {
    clearTimeout(timer);
    if (signal.aborted) return;
    const ranked = rankTogether(query, answers);
    const isWorse = (item: Suggestion, than: number) => {
      const at = ranked.indexOf(item);
      return at < 0 || at > than;
    };
    ranked.forEach((item, rank) => {
      if (shown.includes(item)) return;
      const next = isLikely(query, item) ? shown.findIndex((other) => isWorse(other, rank)) : -1;
      shown = shown.toSpliced(next < 0 ? shown.length : next, 0, item);
    });
    shown = shown.slice(0, MAX_ALL);
    if (shown.length) show(shown, noteNow());
  };
  /** Shows what's there, or waits a moment for something better to put first. */
  const consider = () => {
    clearTimeout(timer);
    if (shown.length || !waiting.size) return publish();
    since ||= Date.now();
    const likely = answers.flat().some((item) => isLikely(query, item));
    const left = since + (likely ? GATHER_MS : PATIENCE_MS) - Date.now();
    if (left > 0) timer = setTimeout(publish, left);
    else publish();
  };

  await Promise.all(
    FIND_TYPES.map(async (type) => {
      try {
        answers.push(await ask(type, query, signal));
      } catch (error) {
        firstError ??= error;
        failed.push(type);
      }
      waiting.delete(type);
      if (!signal.aborted) consider();
    }),
  );
  clearTimeout(timer);
  if (failed.length === FIND_TYPES.length) throw firstError;
  // Nothing looks like what was typed: better what the sources made of it.
  if (!shown.length) shown = answers.flatMap((items) => items.slice(0, 2)).slice(0, MAX_ALL);
  show(shown, noteNow());
  return shown;
}
