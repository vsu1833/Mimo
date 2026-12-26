import type { MapSummary } from "./types";

export type MapSectionId = "featured" | "following" | "popular" | "recent";

/** Most maps in each section of the front page. */
const LIMITS: Record<MapSectionId, number> = { featured: 3, following: 4, popular: 4, recent: 8 };
/** Which section has first pick of a map that suits several. */
const ORDER: readonly MapSectionId[] = ["featured", "following", "popular", "recent"];

/**
 * Chooses the front page's maps so each appears once. Popular only takes maps
 * people really saved; a section left with nothing isn't shown.
 */
export function composeMapSections(
  candidates: Record<MapSectionId, MapSummary[]>,
): Record<MapSectionId, MapSummary[]> {
  const seen = new Set<string>();
  const picked = {} as Record<MapSectionId, MapSummary[]>;
  for (const id of ORDER) {
    picked[id] = candidates[id]
      .filter((map) => !seen.has(map.id) && (id !== "popular" || map.saves > 0))
      .slice(0, LIMITS[id]);
    for (const map of picked[id]) seen.add(map.id);
  }
  return picked;
}

/** Enough candidates that a section can fill up after losing some to others. */
export const MAP_CANDIDATES = Object.values(LIMITS).reduce((sum, limit) => sum + limit, 0);
