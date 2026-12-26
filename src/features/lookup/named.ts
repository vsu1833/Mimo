import "server-only";
import type { ItemDetails } from "@/features/library/details";
import type { MediaType } from "@/features/library/tracker-schema";
import { pause } from "@/lib/server/open-data";
import { typedMatch } from "@/lib/text-match";
import { readItem, searchItems } from "./lookup";
import { isSameWork } from "./same-work";
import type { FoundDetails } from "./types";

/** Nobody is waiting for it, but nothing should run forever either. */
const LONGEST_MS = 20_000;
/** Remakes and new editions share a title; this many are looked at. */
const MOST_READ = 3;

/**
 * Finds a film, show, book or game by its name, the way someone searching for
 * it would. Only when there's no doubt: exactly that title, from the same year
 * or by the same people.
 */
export async function findNamedWork(
  type: MediaType,
  title: string,
  known: ItemDetails,
): Promise<FoundDetails | null> {
  const look = async () => {
    const found = await searchItems(type, title);
    const named = found.filter((item) => typedMatch(title, item.title) === 4);
    for (const { ref } of named.slice(0, MOST_READ)) {
      const work = await readItem(type, ref);
      if (work && isSameWork(type, known, work.details)) return work;
    }
    return null;
  };
  return Promise.race([look(), pause(LONGEST_MS).then(() => null)]).catch(() => null);
}
