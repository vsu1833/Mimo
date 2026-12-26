import { pluralize } from "@/lib/format";
import { itemDetails } from "./details";
import {
  itemHost,
  itemSourceLabel,
  originalFile,
  quoteAttribution,
  quoteSourceTitle,
  type LibraryItem,
} from "./types";

/** Longer than this it's a sentence, not a fact. */
const FACT_MAX = 40;

/**
 * What's worth knowing about a save at a glance, most telling first: a
 * recipe's time and cuisine, where a place is, who made a film and when.
 */
export function itemFacts(item: LibraryItem): string[] {
  const details = itemDetails(item);
  const fact = (key: string) => {
    const value = details[key];
    return typeof value === "string" && value.length <= FACT_MAX ? value : null;
  };
  /** The first of several names. */
  const lead = (key: string) => {
    const value = details[key];
    return typeof value === "string" ? value.split(/,|;/)[0].trim().slice(0, FACT_MAX) : null;
  };
  const facts = (() => {
    switch (item.type) {
      case "recipe":
        return [fact("total_time") ?? fact("cook_time"), lead("cuisine")];
      case "place":
        return [lead("place_category"), lead("city") ?? lead("region")];
      case "movie":
        return [fact("year"), lead("director")];
      case "tv_show": {
        const seasons = Number(fact("seasons"));
        return [fact("year"), seasons ? pluralize(seasons, "season") : lead("creator")];
      }
      case "book":
        return [lead("author"), fact("year")];
      case "game":
        return [fact("year"), lead("developer")];
      case "quote":
        return [quoteAttribution(item), quoteSourceTitle(item)];
      case "note":
        return [];
      default:
        return [item.source || itemHost(item) || originalFile(item) ? itemSourceLabel(item) : null];
    }
  })().filter((value): value is string => Boolean(value));
  // Nothing known about it yet: at least where it came from.
  return facts.length || !(item.source || itemHost(item)) || item.type === "note"
    ? facts
    : [itemSourceLabel(item)];
}
