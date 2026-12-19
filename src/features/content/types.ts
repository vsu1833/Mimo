/**
 * Content domain model. These types describe anything a person can save and
 * are shared by the library, feeds, profiles and maps. Persistence comes in a
 * later stage; until then, sample data lives in `src/fixtures/`.
 */

export interface MediaImage {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export type ContentTopic = "workouts" | "software" | "events" | "tutorials";

interface BaseItem {
  id: string;
  title: string;
  /** Original URL the item was saved from, when there is one. */
  url?: string;
  image?: MediaImage;
  /** ISO 8601 timestamp. */
  savedAt: string;
  favorite?: boolean;
  archived?: boolean;
  /** Private note the owner attached when saving. */
  note?: string;
  /** Optional secondary topic used by Home category filters (e.g. software, workouts). */
  topic?: ContentTopic;
  /** Optional compact category label displayed below the thumbnail. */
  categoryLabel?: string;
}

export interface ArticleItem extends BaseItem {
  kind: "article";
  source: string;
  excerpt: string;
  readingMinutes: number;
}

export interface PostItem extends BaseItem {
  kind: "post";
  platform: string;
  author: { name: string; handle: string };
  text: string;
}

export interface ImageItem extends BaseItem {
  kind: "image";
  source: string;
  image: MediaImage;
}

export interface VideoItem extends BaseItem {
  kind: "video";
  channel: string;
  platform: string;
  durationSeconds: number;
}

export interface RecipeItem extends BaseItem {
  kind: "recipe";
  source: string;
  totalMinutes: number;
  difficulty: "Easy" | "Medium" | "Advanced";
  servings?: number;
  rating?: number;
}

export interface PlaceItem extends BaseItem {
  kind: "place";
  category: string;
  neighborhood: string;
  city: string;
  priceLevel?: 1 | 2 | 3 | 4;
  rating?: number;
  status: "visited" | "want-to-go";
  coordinates: Coordinates;
}

export interface FilmItem extends BaseItem {
  kind: "film";
  format: "film" | "series";
  year: number;
  /** Runtime in minutes for films, number of seasons for series. */
  length: number;
  status: "watched" | "watchlist";
  rating?: number;
}

export interface BookItem extends BaseItem {
  kind: "book";
  author: string;
  status: "reading" | "finished" | "want-to-read";
  /** Reading progress 0–1 when status is "reading". */
  progress?: number;
  rating?: number;
}

export interface QuoteItem extends BaseItem {
  kind: "quote";
  text: string;
  attribution: string;
  sourceTitle?: string;
}

export interface NoteItem extends BaseItem {
  kind: "note";
  body: string;
}

export interface ProductItem extends BaseItem {
  kind: "product";
  brand: string;
  price: { amount: number; currency: string };
}

export type ContentItem =
  | ArticleItem
  | PostItem
  | ImageItem
  | VideoItem
  | RecipeItem
  | PlaceItem
  | FilmItem
  | BookItem
  | QuoteItem
  | NoteItem
  | ProductItem;

export type ContentKind = ContentItem["kind"];

export type CardLayout = "masonry" | "grid" | "list";
