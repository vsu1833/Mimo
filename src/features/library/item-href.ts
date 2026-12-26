import type { Route } from "next";
import { isLibraryType, type ItemType, type LibraryType } from "./item-types";
import { SAVED_PATH, SHELF_PATHS } from "./paths";

/** The shelf one kind of thing is on. */
export const shelfHref = (type: LibraryType) => SHELF_PATHS[type];

/** The page of something of one's own: on its shelf, or among what was saved. */
export function itemHref(type: ItemType, id: string) {
  return `${isLibraryType(type) ? SHELF_PATHS[type] : SAVED_PATH}/${id}` as Route;
}
