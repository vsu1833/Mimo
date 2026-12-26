import type { ItemDetails } from "@/features/library/details";
import { decodeSafe } from "@/features/library/links";
import type { MediaType } from "@/features/library/tracker-schema";
import { IMDB_ID } from "../sources/wikidata";

/** What it takes to know which film, show, book or game is meant. */
export interface Work {
  type: MediaType;
  title: string;
  /** Where it was found or saved from. */
  url: string | null;
  details: ItemDetails;
}

/** The numbers and names a page's address gives away, and what Wikidata calls them. */
const ADDRESSES: [host: RegExp, path: RegExp, property: string][] = [
  [/(^|\.)imdb\.com$/, /\/title\/(tt\d+)/, IMDB_ID],
  [/(^|\.)netflix\.com$/, /\/title\/(\d+)/, "P1874"],
  [/(^|\.)themoviedb\.org$/, /^\/movie\/(\d+)/, "P4947"],
  [/(^|\.)themoviedb\.org$/, /^\/tv\/(\d+)/, "P4983"],
  [/(^|\.)letterboxd\.com$/, /^\/film\/([\w-]+)/, "P6127"],
  [/(^|\.)rottentomatoes\.com$/, /^\/((?:m|tv)\/[\w-]+)/, "P1258"],
  [/(^|\.)metacritic\.com$/, /^\/((?:movie|tv|game)\/[\w-]+)/, "P1712"],
  [/^store\.steampowered\.com$/, /^\/app\/(\d+)/, "P1733"],
];

export type Address =
  { page: string } | { property: string; value: string } | { show: string } | { book: string };

/** What a page's address says about which work it's about; null when that's nothing. */
export function readAddress(url: string | null): Address | null {
  if (!url || !URL.canParse(url)) return null;
  const { hostname, pathname } = new URL(url);
  const host = hostname.replace(/^(www|m)\./, "");
  if (/^en\.(m\.)?wikipedia\.org$/.test(host)) {
    const page = pathname.match(/^\/wiki\/(.+)$/)?.[1];
    return page ? { page: decodeSafe(page).replaceAll("_", " ") } : null;
  }
  if (host === "tvmaze.com") {
    const show = pathname.match(/^\/shows\/(\d+)/)?.[1];
    return show ? { show } : null;
  }
  if (host === "openlibrary.org") {
    const book = pathname.match(/^\/works\/(OL\d+W)/)?.[1];
    return book ? { book } : null;
  }
  for (const [site, path, property] of ADDRESSES) {
    const value = site.test(host) ? pathname.match(path)?.[1] : null;
    if (value) return { property, value };
  }
  return null;
}

/** Tells two works apart, and says when what's known is about another one by now. */
export const aboutKey = ({ type, title, url, details }: Work) =>
  `${type}:${readAddress(url) ? url : [title, details.year, details.author].filter(Boolean).join("|")}`;
