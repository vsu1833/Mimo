import { Compass, House, LibraryBig, Map, UserRound, type LucideIcon } from "lucide-react";
import type { Route } from "next";

export interface NavItem {
  href: Route;
  label: string;
  icon: LucideIcon;
}

export const mainNav: NavItem[] = [
  { href: "/home", label: "Home", icon: House },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/map", label: "Map", icon: Map },
  { href: "/library", label: "My Library", icon: LibraryBig },
  { href: "/profile", label: "Profile", icon: UserRound },
];

/** A nav item is active on its own route and any nested route. */
export function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
