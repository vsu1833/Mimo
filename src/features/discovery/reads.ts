import "server-only";
import { discoverPeople, type DiscoverOptions } from "@/features/social/data";
import { keepForViewer } from "@/lib/server/viewer-cache";
import {
  getExploreFront,
  getFacets,
  getRelated,
  listDiscovery,
  listDiscoveryCollections,
  type PageRequest,
} from "./data";
import type { CollectionSort, DiscoveryFilters, RecommendationSort } from "./filters";

/**
 * What Explore reads, kept for the viewer for a moment (see `keepForViewer`),
 * so that going back to it is immediate. Two parts of a page that need the
 * same thing ask for it once. A failure is thrown, and so never kept.
 */

export async function readFront(feed: boolean) {
  "use cache: private";
  keepForViewer("others");
  return getExploreFront(feed);
}

export async function readFacets(filters: Partial<DiscoveryFilters>) {
  "use cache: private";
  keepForViewer("others");
  return getFacets(filters);
}

export async function readRecommendations(
  sort: RecommendationSort,
  filters: DiscoveryFilters,
  request?: PageRequest,
) {
  "use cache: private";
  keepForViewer("others");
  return listDiscovery(sort, filters, request);
}

export async function readCollections(
  sort: CollectionSort,
  filters: Partial<DiscoveryFilters>,
  request?: PageRequest,
) {
  "use cache: private";
  keepForViewer("others");
  return listDiscoveryCollections(sort, filters, request);
}

export async function readPeople(request: DiscoverOptions) {
  "use cache: private";
  keepForViewer("others");
  return discoverPeople(request);
}

export async function readRelated(id: string) {
  "use cache: private";
  keepForViewer("others");
  return getRelated(id);
}
