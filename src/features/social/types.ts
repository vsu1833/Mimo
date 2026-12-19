import type { MediaImage } from "@/features/content/types";

export interface UserProfile {
  id: string;
  name: string;
  username: string;
  bio?: string;
  location?: string;
  avatar?: MediaImage;
  cover?: MediaImage;
  stats: { followers: number; following: number; recommendations: number };
}

export interface Collection {
  id: string;
  title: string;
  description?: string;
  ownerId: string;
  itemIds: string[];
  /** Total item count (may exceed the items loaded for previews). */
  itemCount: number;
  visibility: "private" | "public";
}

export type ActivityAction = "saved" | "recommended" | "added-to-collection" | "created-collection";

export interface Activity {
  id: string;
  actorId: string;
  action: ActivityAction;
  itemId?: string;
  collectionId?: string;
  comment?: string;
  /** ISO 8601 timestamp. */
  at: string;
}

/** A slot on a profile's Taste Board ("All-time favorite film", ...). */
export interface TasteBoardEntry {
  label: string;
  itemId: string;
}
