import "server-only";
import { cache } from "react";
import { getViewer } from "@/features/profile/data";
import { keepForViewer } from "@/lib/server/viewer-cache";
import {
  getMapFacets,
  getMapsFront,
  getPublicMap,
  isMapSaved,
  listMaps,
  listOwnMaps,
  listSavedMaps,
} from "./data";
import type { MapFilters, MapOrder } from "./filters";

/** What Community Maps reads, kept for the viewer for a moment (see `keepForViewer`). */

async function readMap(slug: string) {
  "use cache: private";
  keepForViewer("others");
  const [map, viewer] = await Promise.all([getPublicMap(slug), getViewer()]);
  return { map, viewer: viewer?.username ?? null };
}

/** A map's page, and who is looking at it. Asked for once, though its title needs it too. */
export const readPublicMap = cache(readMap);

/** Whether the viewer saved a map, and when that was read: they may have changed it since. */
export async function readMapSaved(id: string) {
  "use cache: private";
  keepForViewer("others");
  const at = Date.now();
  return { saved: await isMapSaved(id), at };
}

/** The first of the maps the viewer saved. */
export async function readSavedMaps() {
  "use cache: private";
  keepForViewer("others");
  return listSavedMaps();
}

/** The viewer's own maps, drafts and published. */
export async function readOwnMaps() {
  "use cache: private";
  keepForViewer();
  return listOwnMaps();
}

export async function readMapsFront(signedIn: boolean) {
  "use cache: private";
  keepForViewer("others");
  return getMapsFront(signedIn);
}

export async function readMaps(
  order: MapOrder,
  filters: Partial<MapFilters> = {},
  request: { limit?: number } = {},
) {
  "use cache: private";
  keepForViewer("others");
  return listMaps(order, filters, request);
}

export async function readMapFacets(filters: Partial<MapFilters> = {}) {
  "use cache: private";
  keepForViewer("others");
  return getMapFacets(filters);
}
