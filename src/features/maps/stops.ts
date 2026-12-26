import { groupEntries } from "@/features/guides/draft";
import type { GuideEntry, GuideSection } from "@/features/guides/types";
import type { Coordinates } from "@/features/places/location";
import type { MapContents } from "./types";

/** One place on a map, with its number in the author's order. */
export interface MapStop extends GuideEntry {
  number: number;
  /** Null while its owner doesn't share where it is: listed, not pinned. */
  location: Coordinates | null;
}

export interface StopGroup {
  section: GuideSection | null;
  stops: MapStop[];
}

/**
 * The places in reading order (ungrouped first, then each group), numbered
 * 1, 2, 3… across the whole map. The list and the pins use the same numbers,
 * whether or not a place can be pinned. Groups with nothing in them are left
 * out. The order is the author's, not a route.
 */
export function mapStops({ sections, entries, locations }: MapContents): StopGroup[] {
  let number = 0;
  return groupEntries(sections, entries)
    .map((group) => ({
      section: group.section,
      stops: group.entries.map((entry) => ({
        ...entry,
        number: ++number,
        location: locations[entry.recommendation.id] ?? null,
      })),
    }))
    .filter((group) => group.stops.length);
}
