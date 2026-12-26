import type { ItemType } from "@/features/library/item-types";
import type { FoundItem, LookupType } from "@/features/lookup/types";
import type { FoundPlace } from "@/features/places/search/types";

/** What can be found by its name. */
export type FindType = LookupType | "place";
/** What people bring themselves. */
export type AddType = "link" | "note" | "quote" | "image" | "pdf";

/**
 * Where the save dialog opens: searching (maybe for one type), or adding
 * something. With `review`, someone comes to tell others what they think of
 * something: sharing is what they asked for, so it starts switched on.
 */
export type SaveStart =
  | { find: FindType | "all"; query?: string; review?: boolean }
  | {
      add: AddType;
      /** The link, and what the app it comes from calls it. */
      url?: string;
      title?: string;
      /** The words of a note. */
      text?: string;
      file?: File;
    };

/** One suggestion, of any type. */
export type Suggestion = {
  /** Unique across types: "movie:123". */
  key: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  /** How well known it is, from 0 to 1. */
  known?: number;
} & ({ type: LookupType; found: FoundItem } | { type: "place"; found: FoundPlace });

/** What a link's page says about itself. Anything it doesn't say is null. */
export interface LinkPreview {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  type: ItemType | null;
  source: string;
}

/** One of the person's own saves or collections, as the search box suggests it. */
export interface OwnSuggestion {
  key: string;
  href: string;
  title: string;
  meta: string;
  image: string | null;
  type: ItemType | "collection";
}
