import type { Locations } from "./types";

/**
 * Updates what the editor knows about shared locations. For every place in
 * `ids` the new answer replaces the old one, including "not shared any more".
 */
export function mergeLocations(
  current: Locations,
  ids: readonly string[],
  found: Locations,
): Locations {
  const next = { ...current };
  for (const id of ids) {
    if (found[id]) next[id] = found[id];
    else delete next[id];
  }
  return next;
}
