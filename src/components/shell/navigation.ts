import { Compass, House, LibraryBig, Map, Users, type LucideIcon } from "lucide-react";
import type { Route } from "next";
import { COMMUNITY_PATH } from "@/features/community/paths";
import { shelfHref } from "@/features/library/item-href";
import { LIBRARY_TYPES } from "@/features/library/item-types";
import {
  getLibrarySection,
  type LibrarySectionId,
  type LibrarySpace,
} from "@/features/library/sections";
import type { FindType } from "@/features/save/types";

export interface NavItem {
  href: Route;
  label: string;
  icon: LucideIcon;
}

const isWithin = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

const section = (id: LibrarySectionId): NavItem => {
  const { href, label, icon } = getLibrarySection(id);
  return { href, label, icon };
};

/** Where everything comes together. The mark at the top left leads there. */
export const homeItem: NavItem = { href: "/home", label: "Home", icon: House };
/** What someone captured. */
export const savedItem = section("saved");
/** What they watch, read, play, visit and cook. */
export const libraryItem: NavItem = { href: "/library", label: "My Library", icon: LibraryBig };
/** What they put together by hand. */
export const collectionsItem = section("collections");
/** What they share, and what others do. */
export const communityItem: NavItem = { href: COMMUNITY_PATH, label: "Community", icon: Users };
export const exploreItem: NavItem = { href: "/explore", label: "Explore", icon: Compass };

/** The app's five places: icons in the sidebar, and tabs on a phone. */
export const mainItems = [savedItem, libraryItem, collectionsItem, communityItem, exploreItem];

/** References to other people's maps, not items of the person's own. */
const savedMaps: NavItem = { href: "/library/maps", label: "Saved maps", icon: Map };

/** The lists someone's things are in, each a page of its own: what's in Saved… */
export const savedSections = [
  "articles",
  "videos",
  "social",
  "websites",
  "images",
  "documents",
  "notes",
].map((id) => section(id as LibrarySectionId));
/** …the shelves of their library… */
export const shelfSections = ["movies", "tv-shows", "books", "games", "places", "recipes"].map(
  (id) => section(id as LibrarySectionId),
);
/** …what goes for both… */
export const everythingSections: NavItem[] = [
  ...(["all", "favorites", "recent", "tags"] as const).map(section),
  savedMaps,
];
/** …and what was put away. */
export const putAwaySections = (["archive", "trash"] as const).map(section);

/** The pages that belong together, first the one that shows them all. */
export const spaceSections: Record<LibrarySpace, NavItem[]> = {
  saved: [{ ...savedItem, label: "All" }, ...savedSections],
  library: [{ ...libraryItem, label: "Overview" }, ...shelfSections],
  everything: [...everythingSections, ...putAwaySections],
};

/** On a shelf, saving starts with looking for what belongs there; elsewhere with anything. */
export function saveStartOn(pathname: string): { find: FindType } | undefined {
  const type = LIBRARY_TYPES.find((one) => isWithin(pathname, shelfHref(one)));
  return type && { find: type };
}

/** Pages of what's published, which belong to one place wherever they were opened from. */
const PUBLISHED: Partial<Record<string, string[]>> = {
  [communityItem.href]: ["/p", "/u"],
  [exploreItem.href]: ["/maps", "/collections"],
};

/** A nav item is active on its own route and any nested route. */
export function isActivePath(pathname: string, href: string) {
  return [href, ...(PUBLISHED[href] ?? [])].some((path) => isWithin(pathname, path));
}

/** Pages for editing something, which have a Save of their own. */
export const isEditorPath = (pathname: string) =>
  /^\/(profile\/(edit|maps\/[^/]+)|library\/collections\/[^/]+\/arrange)$/.test(pathname);

/** Pages of the person's own things, which may be changed elsewhere while they're open. */
export const showsOwnThings = (pathname: string) =>
  /^\/(home|saved|library|search|map|profile|settings)(\/|$)/.test(pathname) &&
  !isEditorPath(pathname);

/** The list a page belongs to; an overview only when it's the page itself. */
export const isActiveSection = (pathname: string, href: string) =>
  href === savedItem.href || href === libraryItem.href
    ? pathname === href
    : isWithin(pathname, href);

/**
 * Which of the app's places a page is in. Favorites, tags and Trash hold a bit
 * of everything, so they're in none of them; the map shows the library's places.
 */
export function mainPageOf(pathname: string): Route | null {
  if (isWithin(pathname, collectionsItem.href)) return collectionsItem.href;
  if (spaceSections.everything.some(({ href }) => isWithin(pathname, href))) return null;
  if (isWithin(pathname, "/map")) return libraryItem.href;
  return mainItems.find(({ href }) => isActivePath(pathname, href))?.href ?? null;
}
