import {
  Archive,
  Bookmark,
  BookOpen,
  Clapperboard,
  Clock,
  CookingPot,
  FileText,
  Folder,
  Gamepad2,
  Globe,
  Heart,
  Image,
  Layers,
  MapPin,
  MessageCircle,
  Newspaper,
  PlaySquare,
  Quote,
  Tag,
  Trash2,
  Tv,
  type LucideIcon,
} from "lucide-react";
import type { Route } from "next";
import { APP_NAME } from "@/config/name";
import type { ItemType } from "./item-types";
import type { Facet, ProgressFilter, Sort } from "./query";

export type LibrarySectionId =
  | "all"
  | "saved"
  | "recent"
  | "favorites"
  | "collections"
  | "tags"
  | "articles"
  | "videos"
  | "websites"
  | "social"
  | "images"
  | "documents"
  | "recipes"
  | "places"
  | "movies"
  | "tv-shows"
  | "books"
  | "games"
  | "notes"
  | "archive"
  | "trash";

/**
 * What a person has comes in two kinds, each with a place of its own.
 * - "saved": what they captured: links, files, notes and quotes.
 * - "library": what they watch, read, play, visit and cook, however it came in.
 * - "everything": both together, for what applies to either (favorites, Trash).
 * A recipe saved from a link is in both: it was captured, and it's to be cooked.
 */
export type LibrarySpace = "saved" | "library" | "everything";

/** Which saved items a section shows. Applied on the server and mirrored on the client. */
export interface SectionScope {
  /** "kept" = active and archived (everything not in Trash), used by collections. */
  state: "active" | "archived" | "kept" | "trashed";
  /** Leaves out what was only added to the library by its name. */
  captured?: boolean;
  types?: readonly ItemType[];
  favorite?: boolean;
  /** Only items added within this many days. */
  recentDays?: number;
}

/** Column of `library_type_counts` that matches a section, for its type filter. */
export type TypeCountColumn =
  "active" | "captured" | "recent" | "favorites" | "archived" | "trashed";

export interface LibrarySection {
  id: LibrarySectionId;
  space: LibrarySpace;
  href: Route;
  label: string;
  icon: LucideIcon;
  /** Only where the title alone doesn't say it. */
  description?: string;
  empty: { title: string; description: string };
  /** Item scope. Collections and Tags are listed separately and have none. */
  scope?: SectionScope;
  /** What its saves are called when they're counted; "item" where they're mixed. */
  noun?: string;
  /** Sections that mix types get a type filter fed by this count column. */
  typeFilter?: TypeCountColumn;
  /** Tracker sections: status chips, detail filters and extra sorts. */
  tracker?: SectionTracker;
}

export interface SectionTracker {
  statuses: { value: NonNullable<ProgressFilter>; label: string }[];
  /** Detail filters offered (genre, author, platform). */
  facets?: Facet[];
  /** Sorts offered on top of the usual ones. */
  sorts: Sort[];
}

export const facetLabels: Record<Facet, string> = {
  genre: "Genre",
  author: "Author",
  device: "Platform",
};

export const RECENT_DAYS = 30;

export const librarySections: LibrarySection[] = [
  {
    id: "saved",
    space: "saved",
    href: "/saved",
    label: "Saved",
    icon: Bookmark,
    noun: "save",
    empty: {
      title: "Nothing saved yet",
      description:
        "Paste a link to a video, an article, a post or any page, upload a file, or write a note. Only you can see what you save.",
    },
    scope: { state: "active", captured: true },
    typeFilter: "captured",
  },
  {
    id: "all",
    space: "everything",
    href: "/search",
    label: "Everything",
    icon: Layers,
    description: "What you've saved and what's in your library, together.",
    empty: {
      title: "Nothing here yet",
      description:
        "Paste a link, write a note, or find a movie, book, place or recipe by its name. Only you can see it.",
    },
    scope: { state: "active" },
    typeFilter: "active",
  },
  {
    id: "recent",
    space: "everything",
    href: "/library/recent",
    label: "Recently added",
    icon: Clock,
    description: `What you've added in the last ${RECENT_DAYS} days.`,
    empty: {
      title: "Nothing added recently",
      description: `Whatever you add shows up here for ${RECENT_DAYS} days.`,
    },
    scope: { state: "active", recentDays: RECENT_DAYS },
    typeFilter: "recent",
  },
  {
    id: "favorites",
    space: "everything",
    href: "/library/favorites",
    label: "Favorites",
    icon: Heart,
    empty: {
      title: "No favorites yet",
      description: "Heart anything you've saved or added to your library to keep it close.",
    },
    scope: { state: "active", favorite: true },
    typeFilter: "favorites",
  },
  {
    id: "collections",
    space: "everything",
    href: "/library/collections",
    label: "Collections",
    icon: Folder,
    description: "Lists you put together yourself. The public ones are on your profile.",
    empty: {
      title: "No collections yet",
      description:
        "Put anything together, like the best cafés of a trip or books for this year. Collections are public unless you choose Private.",
    },
  },
  {
    id: "tags",
    space: "everything",
    href: "/library/tags",
    label: "Tags",
    icon: Tag,
    description: "Your own labels. Only you can see them.",
    empty: {
      title: "No tags yet",
      description:
        "Create a tag here, or add tags from any save's details. Suggested tags appear there too.",
    },
  },
  {
    id: "articles",
    space: "saved",
    href: "/saved/articles",
    label: "Articles",
    icon: Newspaper,
    noun: "article",
    empty: {
      title: "No articles yet",
      description: "Paste a link to something worth reading into Save to keep it here.",
    },
    scope: { state: "active", captured: true, types: ["article"] },
  },
  {
    id: "videos",
    space: "saved",
    href: "/saved/videos",
    label: "Videos",
    icon: PlaySquare,
    empty: {
      title: "No videos yet",
      description: "Paste a YouTube or TikTok link into Save to keep it here.",
    },
    scope: { state: "active", captured: true, types: ["video"] },
    noun: "video",
  },
  {
    id: "social",
    space: "saved",
    href: "/saved/social",
    label: "Social posts",
    icon: MessageCircle,
    empty: {
      title: "No social posts yet",
      description: "Paste a link to a post or reel into Save to keep it here.",
    },
    scope: { state: "active", captured: true, types: ["social_post"] },
    noun: "post",
  },
  {
    id: "websites",
    space: "saved",
    href: "/saved/websites",
    label: "Websites",
    icon: Globe,
    noun: "website",
    empty: {
      title: "No websites yet",
      description: "Paste the address of a site, a tool or a project into Save to keep it here.",
    },
    scope: { state: "active", captured: true, types: ["website"] },
  },
  {
    id: "images",
    space: "saved",
    href: "/saved/images",
    label: "Images",
    icon: Image,
    empty: {
      title: "No images yet",
      description: "Upload an image or a screenshot from Save to keep it here.",
    },
    scope: { state: "active", captured: true, types: ["image"] },
    noun: "image",
  },
  {
    id: "documents",
    space: "saved",
    href: "/saved/documents",
    label: "Documents",
    icon: FileText,
    empty: {
      title: "No documents yet",
      description: "Upload a PDF from Save. It stays private to you.",
    },
    scope: { state: "active", captured: true, types: ["pdf"] },
    noun: "document",
  },
  {
    id: "notes",
    space: "saved",
    href: "/saved/notes",
    label: "Notes & quotes",
    icon: Quote,
    empty: {
      title: "No notes yet",
      description: "Write down a thought, or a line you want to remember.",
    },
    scope: { state: "active", captured: true, types: ["note", "quote"] },
    noun: "note",
  },
  {
    id: "movies",
    space: "library",
    noun: "movie",
    href: "/library/movies",
    label: "Movies",
    icon: Clapperboard,
    empty: {
      title: "No movies yet",
      description: "Search for a movie by name to start your watchlist.",
    },
    scope: { state: "active", types: ["movie"] },
    tracker: {
      statuses: [
        { value: "want", label: "Want to watch" },
        { value: "done", label: "Watched" },
      ],
      facets: ["genre"],
      sorts: ["rating", "year"],
    },
  },
  {
    id: "tv-shows",
    space: "library",
    noun: "TV show",
    href: "/library/tv-shows",
    label: "TV shows",
    icon: Tv,
    empty: {
      title: "No TV shows yet",
      description: `Search for a show by name. ${APP_NAME} remembers the season and episode you're on.`,
    },
    scope: { state: "active", types: ["tv_show"] },
    tracker: {
      statuses: [
        { value: "queued", label: "Want to watch" },
        { value: "active", label: "Watching" },
        { value: "done", label: "Finished" },
        { value: "dropped", label: "Dropped" },
      ],
      facets: ["genre"],
      sorts: ["rating", "year"],
    },
  },
  {
    id: "books",
    space: "library",
    noun: "book",
    href: "/library/books",
    label: "Books",
    icon: BookOpen,
    empty: {
      title: "No books yet",
      description: "Search for a book by title or author, and keep track of what you're reading.",
    },
    scope: { state: "active", types: ["book"] },
    tracker: {
      statuses: [
        { value: "queued", label: "Want to read" },
        { value: "active", label: "Reading" },
        { value: "done", label: "Finished" },
        { value: "dropped", label: "Dropped" },
      ],
      facets: ["author", "genre"],
      sorts: ["rating", "year"],
    },
  },
  {
    id: "games",
    space: "library",
    noun: "game",
    href: "/library/games",
    label: "Games",
    icon: Gamepad2,
    empty: {
      title: "No games yet",
      description: "Search for a game by name to start your backlog.",
    },
    scope: { state: "active", types: ["game"] },
    tracker: {
      statuses: [
        { value: "queued", label: "Want to play" },
        { value: "active", label: "Playing" },
        { value: "done", label: "Finished" },
        { value: "dropped", label: "Dropped" },
      ],
      facets: ["device", "genre"],
      sorts: ["rating", "year"],
    },
  },
  {
    id: "places",
    space: "library",
    noun: "place",
    href: "/library/places",
    label: "Places",
    icon: MapPin,
    empty: {
      title: "No places yet",
      description:
        "Search for a restaurant, café or sight by name. Each one also appears on your map.",
    },
    scope: { state: "active", types: ["place"] },
    tracker: {
      statuses: [
        { value: "want", label: "Want to visit" },
        { value: "done", label: "Visited" },
      ],
      sorts: ["rating"],
    },
  },
  {
    id: "recipes",
    space: "library",
    noun: "recipe",
    href: "/library/recipes",
    label: "Recipes",
    icon: CookingPot,
    empty: {
      title: "No recipes yet",
      description:
        "Search for a dish by name, or paste a recipe's link: ingredients and steps come with it.",
    },
    scope: { state: "active", types: ["recipe"] },
    tracker: {
      statuses: [
        { value: "want", label: "Want to try" },
        { value: "done", label: "Cooked" },
      ],
      sorts: ["rating"],
    },
  },
  {
    id: "archive",
    space: "everything",
    href: "/library/archive",
    label: "Archive",
    icon: Archive,
    description: "What you've put away. Still searchable, out of the way.",
    empty: {
      title: "Archive is empty",
      description: "Whatever you archive is kept here, out of your lists.",
    },
    scope: { state: "archived" },
    typeFilter: "archived",
  },
  {
    id: "trash",
    space: "everything",
    href: "/library/trash",
    label: "Trash",
    icon: Trash2,
    description: "What you've deleted. Restore it, or delete it for good.",
    empty: {
      title: "Trash is empty",
      description: "What you delete stays here until you restore it or delete it forever.",
    },
    scope: { state: "trashed" },
    typeFilter: "trashed",
  },
];

export function getLibrarySection(id: LibrarySectionId) {
  const section = librarySections.find((s) => s.id === id);
  if (!section) throw new Error(`Unknown library section: ${id}`);
  return section;
}
