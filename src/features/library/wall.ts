import { isLibraryType, type ItemType } from "./item-types";
import { isMediaType } from "./tracker-schema";

/**
 * What kind of cards there are in a list: every one as tall as what it shows,
 * or even rows of covers, of wide pictures, or of upright ones.
 */
export type Wall = "masonry" | "covers" | "wide" | "grid";
export type EvenWall = Exclude<Wall, "masonry">;

/**
 * The even rows that suit what's in a list. Posters and covers fill their
 * cards; places and recipes stand upright; what's saved from the internet
 * comes with wide pictures, which would lose half of themselves upright.
 */
export function wallFor(types: readonly ItemType[]): EvenWall {
  if (types.length && types.every(isMediaType)) return "covers";
  return types.length && types.every(isLibraryType) ? "grid" : "wide";
}

/** What a list looks like of its own accord: only covers stand in even rows. */
export function naturalWallFor(types: readonly ItemType[]): Wall {
  return wallFor(types) === "covers" ? "covers" : "masonry";
}
