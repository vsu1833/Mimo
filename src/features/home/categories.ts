import {
  BookOpen,
  Calendar,
  Clapperboard,
  Code2,
  Dumbbell,
  GraduationCap,
  MapPin,
  Newspaper,
  ShoppingBag,
  StickyNote,
  Tv,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { itemSourcePlatform, type SourcePlatform } from "@/features/content/content-meta";
import type { ContentItem } from "@/features/content/types";

export type HomeCategoryId =
  | "all"
  | "films"
  | "articles"
  | "recipes"
  | "places"
  | "books"
  | "products"
  | "workouts"
  | "software"
  | "tv-shows"
  | "events"
  | "tutorials"
  | "notes-quotes";

export type SourceFilterId =
  "all" | "instagram" | "youtube" | "web" | "place" | "book" | "film" | "product" | "note";

export interface HomeCategory {
  id: Exclude<HomeCategoryId, "all">;
  label: string;
  icon: LucideIcon;
  matches: (item: ContentItem) => boolean;
}

export const homeCategories: HomeCategory[] = [
  {
    id: "films",
    label: "Films",
    icon: Clapperboard,
    matches: (item) => item.kind === "film" && item.format === "film",
  },
  {
    id: "articles",
    label: "Articles",
    icon: Newspaper,
    matches: (item) => item.kind === "article",
  },
  {
    id: "recipes",
    label: "Recipes",
    icon: UtensilsCrossed,
    matches: (item) => item.kind === "recipe",
  },
  {
    id: "places",
    label: "Places",
    icon: MapPin,
    matches: (item) => item.kind === "place",
  },
  {
    id: "books",
    label: "Books",
    icon: BookOpen,
    matches: (item) => item.kind === "book",
  },
  {
    id: "products",
    label: "Products",
    icon: ShoppingBag,
    matches: (item) => item.kind === "product",
  },
  {
    id: "workouts",
    label: "Workouts",
    icon: Dumbbell,
    matches: (item) => item.topic === "workouts",
  },
  {
    id: "software",
    label: "Software",
    icon: Code2,
    matches: (item) => item.topic === "software",
  },
  {
    id: "tv-shows",
    label: "TV Shows",
    icon: Tv,
    matches: (item) => item.kind === "film" && item.format === "series",
  },
  {
    id: "events",
    label: "Events",
    icon: Calendar,
    matches: (item) => item.topic === "events",
  },
  {
    id: "tutorials",
    label: "Tutorials",
    icon: GraduationCap,
    matches: (item) => item.topic === "tutorials",
  },
  {
    id: "notes-quotes",
    label: "Notes & Quotes",
    icon: StickyNote,
    matches: (item) => item.kind === "note" || item.kind === "quote",
  },
];

export interface SourceFilterOption {
  id: SourceFilterId;
  label: string;
}

export const sourceFilterOptions: SourceFilterOption[] = [
  { id: "all", label: "All sources" },
  { id: "instagram", label: "Instagram" },
  { id: "youtube", label: "YouTube" },
  { id: "web", label: "Articles & Web" },
  { id: "place", label: "Places" },
  { id: "book", label: "Books" },
  { id: "film", label: "Films & TV" },
  { id: "product", label: "Products" },
  { id: "note", label: "Notes & Quotes" },
];

export function matchesSource(item: ContentItem, sourceFilter: SourceFilterId): boolean {
  if (sourceFilter === "all") return true;
  const platform: SourcePlatform = itemSourcePlatform(item);
  if (sourceFilter === "web") return platform === "web" || platform === "image";
  return platform === sourceFilter;
}
