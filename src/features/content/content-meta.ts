import {
  BookOpen,
  Calendar,
  Clapperboard,
  Code2,
  CookingPot,
  Dumbbell,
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
import { formatDuration, formatMinutes, formatPrice, formatPriceLevel } from "@/lib/format";
import type { ContentItem, ContentKind, ContentTopic } from "./types";

export const kindMeta: Record<ContentKind, { label: string; plural: string; icon: LucideIcon }> = {
  article: { label: "Article", plural: "Articles", icon: Newspaper },
  post: { label: "Post", plural: "Posts", icon: MessageCircle },
  image: { label: "Image", plural: "Images", icon: ImageIcon },
  video: { label: "Video", plural: "Videos", icon: Play },
  recipe: { label: "Recipe", plural: "Recipes", icon: CookingPot },
  place: { label: "Place", plural: "Places", icon: MapPin },
  film: { label: "Film", plural: "Movies & Shows", icon: Clapperboard },
  book: { label: "Book", plural: "Books", icon: BookOpen },
  quote: { label: "Quote", plural: "Quotes", icon: Quote },
  note: { label: "Note", plural: "Notes", icon: StickyNote },
  product: { label: "Product", plural: "Products", icon: ShoppingBag },
};

export const topicMeta: Record<ContentTopic, { label: string; icon: LucideIcon }> = {
  workouts: { label: "Workout", icon: Dumbbell },
  software: { label: "Software", icon: Code2 },
  events: { label: "Event", icon: Calendar },
  tutorials: { label: "Tutorial", icon: GraduationCap },
};

export function kindLabel(item: ContentItem) {
  if (item.kind === "film") return item.format === "series" ? "TV Show" : "Film";
  return kindMeta[item.kind].label;
}

/** Optional compact category label + icon shown in minimal masonry footers. */
export function itemCategoryBadge(
  item: ContentItem,
): { label: string; icon: LucideIcon } | undefined {
  if (item.topic) {
    return topicMeta[item.topic];
  }
  if (item.categoryLabel) {
    const icon = item.kind === "film" && item.format === "series" ? Tv : kindMeta[item.kind].icon;
    return { label: item.categoryLabel, icon };
  }
  if (item.kind === "film") {
    return {
      label: item.format === "series" ? "TV Show" : "Film",
      icon: item.format === "series" ? Tv : Clapperboard,
    };
  }
  if (item.kind === "recipe") {
    return { label: "Recipe", icon: CookingPot };
  }
  if (item.kind === "book") {
    return { label: "Book", icon: BookOpen };
  }
  return undefined;
}

export type SourcePlatform =
  "youtube" | "instagram" | "web" | "place" | "book" | "film" | "product" | "image" | "note";

/** Identifies the normalized source/platform key for icons and source filtering. */
export function itemSourcePlatform(item: ContentItem): SourcePlatform {
  if (item.kind === "video") {
    if (item.platform.toLowerCase().includes("youtube")) return "youtube";
    if (item.platform.toLowerCase().includes("instagram")) return "instagram";
    return "youtube";
  }
  if (item.kind === "post") {
    if (item.platform.toLowerCase().includes("instagram")) return "instagram";
    return "web";
  }
  if (item.kind === "place") return "place";
  if (item.kind === "book") return "book";
  if (item.kind === "film") return "film";
  if (item.kind === "product") return "product";
  if (item.kind === "image") return "image";
  if (item.kind === "note" || item.kind === "quote") return "note";
  return "web";
}

/** Human-readable source label for card tooltips and detail views. */
export function itemSourceName(item: ContentItem): string {
  switch (item.kind) {
    case "article":
    case "recipe":
    case "image":
      return item.source;
    case "post":
      return `${item.platform} · @${item.author.handle}`;
    case "video":
      return `${item.platform} · ${item.channel}`;
    case "place":
      return `${item.neighborhood}, ${item.city}`;
    case "film":
      return `${item.year}`;
    case "book":
      return item.author;
    case "quote":
      return item.attribution;
    case "note":
      return "Personal note";
    case "product":
      return item.brand;
  }
}

const bookStatus = {
  reading: "Reading",
  finished: "Finished",
  "want-to-read": "Want to read",
} as const;

/** Short metadata parts for an item, used by list rows and detail views. */
export function describeItem(item: ContentItem): string[] {
  switch (item.kind) {
    case "article":
      return [item.source, `${item.readingMinutes} min read`];
    case "post":
      return [`@${item.author.handle}`, item.platform];
    case "image":
      return [item.source];
    case "video":
      return [item.channel, formatDuration(item.durationSeconds)];
    case "recipe":
      return [formatMinutes(item.totalMinutes), item.difficulty];
    case "place":
      return [
        item.category,
        item.neighborhood,
        ...(item.priceLevel ? [formatPriceLevel(item.priceLevel)] : []),
      ];
    case "film":
      return [
        String(item.year),
        item.format === "series"
          ? `${item.length} season${item.length === 1 ? "" : "s"}`
          : formatMinutes(item.length),
      ];
    case "book":
      return [item.author, bookStatus[item.status]];
    case "quote":
      return [item.attribution];
    case "note":
      return ["Note"];
    case "product":
      return [item.brand, formatPrice(item.price.amount, item.price.currency)];
  }
}

export function itemRating(item: ContentItem): number | undefined {
  return "rating" in item ? item.rating : undefined;
}
