import {
  BookOpen,
  Building2,
  Camera,
  ChefHat,
  Cpu,
  Dumbbell,
  Film,
  Gamepad2,
  Leaf,
  Mic,
  Music,
  Palette,
  PenTool,
  Plane,
  Shirt,
  Sparkles,
  Tv,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

/**
 * Interests a profile can list. The ids are mirrored in the database constraint
 * `profiles_interests_valid`; add new ones in a migration and here together.
 */
export const interests = [
  { id: "food", label: "Food", icon: UtensilsCrossed },
  { id: "recipes", label: "Recipes", icon: ChefHat },
  { id: "travel", label: "Travel", icon: Plane },
  { id: "movies", label: "Movies", icon: Film },
  { id: "tv", label: "TV shows", icon: Tv },
  { id: "books", label: "Books", icon: BookOpen },
  { id: "photography", label: "Photography", icon: Camera },
  { id: "music", label: "Music", icon: Music },
  { id: "entertainment", label: "Entertainment", icon: Sparkles },
  { id: "art", label: "Art", icon: Palette },
  { id: "design", label: "Design", icon: PenTool },
  { id: "architecture", label: "Architecture", icon: Building2 },
  { id: "fashion", label: "Fashion", icon: Shirt },
  { id: "fitness", label: "Fitness", icon: Dumbbell },
  { id: "technology", label: "Technology", icon: Cpu },
  { id: "nature", label: "Nature", icon: Leaf },
  { id: "podcasts", label: "Podcasts", icon: Mic },
  { id: "gaming", label: "Gaming", icon: Gamepad2 },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon }[];

export type InterestId = (typeof interests)[number]["id"];

export const interestIds = interests.map((interest) => interest.id) as [
  InterestId,
  ...InterestId[],
];

export const MAX_INTERESTS = 12;

const byId = new Map<string, (typeof interests)[number]>(
  interests.map((interest) => [interest.id, interest]),
);

export function getInterest(id: string) {
  return byId.get(id);
}
