import {
  Archive,
  BookOpen,
  Clapperboard,
  CookingPot,
  Folder,
  Heart,
  Layers,
  MapPin,
  Quote,
  type LucideIcon,
} from "lucide-react";
import type { Route } from "next";
import type { ContentItem } from "@/features/content/types";

export type LibrarySectionId =
  | "all"
  | "favorites"
  | "collections"
  | "recipes"
  | "places"
  | "movies-shows"
  | "books"
  | "notes"
  | "archive";

export interface LibrarySection {
  id: LibrarySectionId;
  href: Route;
  label: string;
  icon: LucideIcon;
  description: string;
  empty: { title: string; description: string };
  /** Which items belong in this section. Collections are listed separately. */
  filter?: (item: ContentItem) => boolean;
}

const active = (item: ContentItem) => !item.archived;

export const librarySections: LibrarySection[] = [
  {
    id: "all",
    href: "/library",
    label: "All Saves",
    icon: Layers,
    description: "Everything you've saved, in one place. Private unless you choose to share.",
    empty: {
      title: "Nothing saved yet",
      description: "Save a link, a place or a thought and it will appear here.",
    },
    filter: active,
  },
  {
    id: "favorites",
    href: "/library/favorites",
    label: "Favorites",
    icon: Heart,
    description: "The things you love most.",
    empty: {
      title: "No favorites yet",
      description: "Heart anything in your library to keep it close.",
    },
    filter: (item) => active(item) && Boolean(item.favorite),
  },
  {
    id: "collections",
    href: "/library/collections",
    label: "Collections",
    icon: Folder,
    description: "Group saves into collections. Keep them private or publish them as guides.",
    empty: {
      title: "No collections yet",
      description: "Collections help you group saves around a trip, a project or a mood.",
    },
  },
  {
    id: "recipes",
    href: "/library/recipes",
    label: "Recipes",
    icon: CookingPot,
    description: "Recipes you've saved, cooked and loved.",
    empty: {
      title: "No recipes yet",
      description: "Save a recipe from any site and it will land here.",
    },
    filter: (item) => active(item) && item.kind === "recipe",
  },
  {
    id: "places",
    href: "/library/places",
    label: "Places",
    icon: MapPin,
    description: "Restaurants, cafés and spots you've been or want to go.",
    empty: {
      title: "No places yet",
      description: "Save a restaurant or a spot to start your personal map.",
    },
    filter: (item) => active(item) && item.kind === "place",
  },
  {
    id: "movies-shows",
    href: "/library/movies-shows",
    label: "Movies & Shows",
    icon: Clapperboard,
    description: "Your watchlist and everything you've watched.",
    empty: {
      title: "Nothing to watch yet",
      description: "Save films and series to build your watchlist.",
    },
    filter: (item) => active(item) && item.kind === "film",
  },
  {
    id: "books",
    href: "/library/books",
    label: "Books",
    icon: BookOpen,
    description: "What you're reading, have read and want to read.",
    empty: { title: "No books yet", description: "Save books to track your reading." },
    filter: (item) => active(item) && item.kind === "book",
  },
  {
    id: "notes",
    href: "/library/notes",
    label: "Notes & Quotes",
    icon: Quote,
    description: "Thoughts, lines and passages worth keeping.",
    empty: { title: "No notes yet", description: "Jot down a thought or save a quote you love." },
    filter: (item) => active(item) && (item.kind === "note" || item.kind === "quote"),
  },
  {
    id: "archive",
    href: "/library/archive",
    label: "Archive",
    icon: Archive,
    description: "Saves you've put away. Still searchable, out of the way.",
    empty: {
      title: "Archive is empty",
      description: "Archived saves are kept here, out of your main library.",
    },
    filter: (item) => Boolean(item.archived),
  },
];

export function getLibrarySection(id: LibrarySectionId) {
  const section = librarySections.find((s) => s.id === id);
  if (!section) throw new Error(`Unknown library section: ${id}`);
  return section;
}
