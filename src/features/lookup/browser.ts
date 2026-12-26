import { directOrServer, publicJson } from "@/lib/public-json";
import { SOURCES } from "./sources";
import type { FoundDetails, FoundItem, LookupType } from "./types";

/** Looking things up from the browser. */

export const suggestItems = (type: LookupType, query: string, signal: AbortSignal) =>
  directOrServer<FoundItem[], { items: FoundItem[] }>({
    service: type,
    signal,
    direct: () => SOURCES[type].search(query, publicJson(signal)),
    path: "/api/lookup/search",
    body: { type, query },
    pick: ({ items }) => items,
  });

export const readDetails = (type: LookupType, ref: string, signal: AbortSignal) =>
  directOrServer<FoundDetails | null, { item: FoundDetails | null }>({
    service: type,
    signal,
    direct: () => SOURCES[type].read(ref, publicJson(signal)),
    path: "/api/lookup/details",
    body: { type, ref },
    pick: ({ item }) => item,
  });
