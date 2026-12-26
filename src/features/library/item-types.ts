import {
  BookOpen,
  Calendar,
  Clapperboard,
  CookingPot,
  Dumbbell,
  FileText,
  Gamepad2,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  Newspaper,
  Play,
  Quote,
  ShoppingBag,
  StickyNote,
  Tv,
  type LucideIcon,
} from "lucide-react";

/** Every content type a library item can have. Mirrors the database check. */
export const ITEM_TYPES = [
  "article",
  "website",
  "social_post",
  "video",
  "image",
  "pdf",
  "note",
  "quote",
  "recipe",
  "place",
  "movie",
  "tv_show",
  "book",
  "game",
  "product",
  "workout",
  "guide",
  "event",
] as const;

export type ItemType = (typeof ITEM_TYPES)[number];

/**
 * What people watch, read, play, visit and cook: My Library. Each has steps, a
 * rating, a review and a page of its own, however it came in.
 */
export const LIBRARY_TYPES = ["movie", "tv_show", "book", "game", "place", "recipe"] as const;
export type LibraryType = (typeof LIBRARY_TYPES)[number];

export function isLibraryType(value: unknown): value is LibraryType {
  return typeof value === "string" && (LIBRARY_TYPES as readonly string[]).includes(value);
}

/** Generic progress states; each type gives them its own wording. */
export const ITEM_STATUSES = ["saved", "in_progress", "completed", "dropped"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

/** What each step is called. "dropped" is only there where it makes sense. */
type StatusLabels = Record<Exclude<ItemStatus, "dropped">, string> & { dropped?: string };

/**
 * Either still to do or done: there's no being in the middle of a film, a dish
 * or a place worth keeping track of. (Older saves may still say so.)
 */
const TWO_STEPS: readonly ItemType[] = ["movie", "recipe", "place"];

const readLabels: StatusLabels = { saved: "To read", in_progress: "Reading", completed: "Read" };
const watchLabels: StatusLabels = {
  saved: "To watch",
  in_progress: "Watching",
  completed: "Watched",
};
const movieLabels: StatusLabels = { ...watchLabels, saved: "Want to watch" };

export interface ItemTypeMeta {
  label: string;
  plural: string;
  icon: LucideIcon;
  /** Its color, by the hue (see `kind-*` in globals.css). */
  tint: string;
  /** Wording for progress, or null when progress doesn't apply (notes, quotes). */
  status: StatusLabels | null;
  /** Shown as a small category pill on cards instead of the source name. */
  pill: boolean;
}

export const itemTypeMeta: Record<ItemType, ItemTypeMeta> = {
  article: {
    label: "Article",
    plural: "Articles",
    icon: Newspaper,
    tint: "kind-240",
    status: readLabels,
    pill: false,
  },
  website: {
    label: "Website",
    plural: "Websites",
    icon: Globe,
    tint: "kind-210",
    status: null,
    pill: false,
  },
  social_post: {
    label: "Social post",
    plural: "Social posts",
    icon: MessageCircle,
    tint: "kind-345",
    status: null,
    pill: false,
  },
  video: {
    label: "Video",
    plural: "Videos",
    icon: Play,
    tint: "kind-10",
    status: watchLabels,
    pill: false,
  },
  image: {
    label: "Image",
    plural: "Images",
    icon: ImageIcon,
    tint: "kind-185",
    status: null,
    pill: false,
  },
  pdf: {
    label: "PDF",
    plural: "PDFs",
    icon: FileText,
    tint: "kind-30",
    status: readLabels,
    pill: false,
  },
  note: {
    label: "Note",
    plural: "Notes",
    icon: StickyNote,
    tint: "kind-95",
    status: null,
    pill: false,
  },
  quote: {
    label: "Quote",
    plural: "Quotes",
    icon: Quote,
    tint: "kind-125",
    status: null,
    pill: false,
  },
  recipe: {
    label: "Recipe",
    plural: "Recipes",
    icon: CookingPot,
    tint: "kind-50",
    status: { saved: "Want to try", in_progress: "Cooking", completed: "Cooked" },
    pill: true,
  },
  place: {
    label: "Place",
    plural: "Places",
    icon: MapPin,
    tint: "kind-25",
    status: { saved: "Want to visit", in_progress: "Planning", completed: "Visited" },
    pill: false,
  },
  movie: {
    label: "Movie",
    plural: "Movies",
    icon: Clapperboard,
    tint: "kind-315",
    status: movieLabels,
    pill: true,
  },
  tv_show: {
    label: "TV show",
    plural: "TV shows",
    icon: Tv,
    tint: "kind-275",
    status: {
      saved: "Want to watch",
      in_progress: "Watching",
      completed: "Finished",
      dropped: "Dropped",
    },
    pill: true,
  },
  book: {
    label: "Book",
    plural: "Books",
    icon: BookOpen,
    tint: "kind-75",
    status: {
      saved: "Want to read",
      in_progress: "Reading",
      completed: "Finished",
      dropped: "Dropped",
    },
    pill: true,
  },
  game: {
    label: "Game",
    plural: "Games",
    icon: Gamepad2,
    tint: "kind-150",
    status: {
      saved: "Want to play",
      in_progress: "Playing",
      completed: "Finished",
      dropped: "Dropped",
    },
    pill: true,
  },
  product: {
    label: "Product",
    plural: "Products",
    icon: ShoppingBag,
    tint: "kind-295",
    status: { saved: "Wishlist", in_progress: "Considering", completed: "Bought" },
    pill: false,
  },
  workout: {
    label: "Workout",
    plural: "Workouts",
    icon: Dumbbell,
    tint: "kind-165",
    status: { saved: "To try", in_progress: "In rotation", completed: "Done" },
    pill: true,
  },
  guide: {
    label: "Guide",
    plural: "Guides",
    icon: GraduationCap,
    tint: "kind-200",
    status: readLabels,
    pill: true,
  },
  event: {
    label: "Event",
    plural: "Events",
    icon: Calendar,
    tint: "kind-330",
    status: { saved: "Interested", in_progress: "Going", completed: "Went" },
    pill: true,
  },
};

export function isItemType(value: unknown): value is ItemType {
  return typeof value === "string" && (ITEM_TYPES as readonly string[]).includes(value);
}

export function statusLabel(type: ItemType, status: ItemStatus) {
  const labels = itemTypeMeta[type].status;
  if (!labels) return null;
  return labels[status] ?? (status === "dropped" ? "Dropped" : null);
}

/** How far someone got with something, where that says anything to others. */
export type Experience = Exclude<ItemStatus, "saved">;

/**
 * What a post may say about how far its author got: that they've watched it,
 * are reading it or gave up on it, never that they only want to. The database
 * works it out the same way (`private.follow_item`).
 */
export function experienceOf(type: ItemType, status: ItemStatus): Experience | null {
  if (status === "completed") return isLibraryType(type) ? status : null;
  if (status === "saved" || !isLibraryType(type)) return null;
  return TWO_STEPS.includes(type) ? null : status;
}

/** The steps a type offers, plus the one an item is on already. */
export function statusesFor(type: ItemType, current?: ItemStatus): ItemStatus[] {
  const labels = itemTypeMeta[type].status;
  if (!labels) return [];
  return ITEM_STATUSES.filter((status) => {
    if (status === current) return true;
    if (status === "dropped") return Boolean(labels.dropped);
    return status !== "in_progress" || !TWO_STEPS.includes(type);
  });
}
