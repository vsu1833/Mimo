import {
  Coffee,
  Drama,
  Landmark,
  Leaf,
  MapPinned,
  Palette,
  Plane,
  ShoppingBag,
  Sparkles,
  Waves,
  type LucideIcon,
} from "lucide-react";

/** What a map is about. The database allows exactly these. */
export const MAP_CATEGORIES = [
  "food",
  "travel",
  "nature",
  "beaches",
  "shopping",
  "entertainment",
  "architecture",
  "culture",
  "hidden_gems",
  "other",
] as const;

export type MapCategory = (typeof MAP_CATEGORIES)[number];

export const mapCategoryMeta: Record<MapCategory, { label: string; icon: LucideIcon }> = {
  food: { label: "Food and Cafés", icon: Coffee },
  travel: { label: "Travel", icon: Plane },
  nature: { label: "Nature", icon: Leaf },
  beaches: { label: "Beaches", icon: Waves },
  shopping: { label: "Shopping", icon: ShoppingBag },
  entertainment: { label: "Entertainment", icon: Drama },
  architecture: { label: "Architecture", icon: Landmark },
  culture: { label: "Culture", icon: Palette },
  hidden_gems: { label: "Hidden Gems", icon: Sparkles },
  other: { label: "Other", icon: MapPinned },
};

export function isMapCategory(value: unknown): value is MapCategory {
  return MAP_CATEGORIES.includes(value as MapCategory);
}
