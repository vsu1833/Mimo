import "server-only";
import { getJson, HOUR, remember } from "@/lib/server/open-data";
import { SOURCES } from "./sources";
import type { FoundDetails, FoundItem, LookupType } from "./types";

/**
 * Finding films, shows, books, games and recipes through our server, for a
 * browser that can't reach the sources itself (a strict network, a blocker).
 */
const searches = remember<FoundItem[]>("lookup-searches", 300, 12 * HOUR);
const reads = remember<FoundDetails | null>("lookup-details", 300, 12 * HOUR);

export const searchItems = (type: LookupType, query: string) =>
  searches(`${type}:${query.toLowerCase()}`, () => SOURCES[type].search(query, getJson));

export const readItem = (type: LookupType, ref: string) =>
  reads(`${type}:${ref}`, () => SOURCES[type].read(ref, getJson));

const COOKBOOK_PAGE = /^https:\/\/en\.wikibooks\.org\/wiki\/(Cookbook:[^?#]+)/;

/** The whole recipe a link to the Wikibooks Cookbook leads to; null for any other link. */
export function readCookbookLink(url: string | null) {
  const page = COOKBOOK_PAGE.exec(url ?? "")?.[1];
  if (!page) return null;
  return readItem("recipe", decodeURIComponent(page).replaceAll("_", " "));
}
