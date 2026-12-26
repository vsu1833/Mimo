import type { ItemDetails } from "@/features/library/details";
import type { MediaType } from "@/features/library/tracker-schema";

/** What can be searched for by name, besides places. */
export const LOOKUP_TYPES = ["movie", "tv_show", "book", "game", "recipe"] as const;
export type LookupType = MediaType | "recipe";

/** One search result. */
export interface FoundItem {
  /** The source's own id for it. */
  ref: string;
  title: string;
  /** "2010 film by Christopher Nolan" */
  subtitle: string | null;
  imageUrl: string | null;
  /** How well known it is, from 0 to 1, as far as the source can tell. */
  known?: number;
}

/** Everything a source says about one result; unknown details are left out. */
export interface FoundDetails {
  title: string;
  description: string | null;
  details: ItemDetails;
  imageUrl: string | null;
  /** The page it comes from, and what to call that. */
  url: string;
  source: string;
}

/** Reads JSON from a service: in the browser directly, or through our server. */
export type GetJson = <T>(url: string, timeoutMs?: number) => Promise<T>;

export interface LookupSource {
  /** What answers the words typed so far, best first. */
  search(query: string, get: GetJson): Promise<FoundItem[]>;
  read(ref: string, get: GetJson): Promise<FoundDetails | null>;
}

/** Where each type is looked up; shown under the results. */
export const LOOKUP_SOURCES: Record<LookupType, { name: string; url: string; license: string }> = {
  movie: { name: "Wikipedia", url: "https://en.wikipedia.org", license: "CC BY-SA" },
  tv_show: { name: "TVmaze", url: "https://www.tvmaze.com", license: "CC BY-SA" },
  book: { name: "Open Library", url: "https://openlibrary.org", license: "open data" },
  game: { name: "Wikipedia", url: "https://en.wikipedia.org", license: "CC BY-SA" },
  recipe: {
    name: "the Wikibooks Cookbook",
    url: "https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents",
    license: "CC BY-SA",
  },
};
