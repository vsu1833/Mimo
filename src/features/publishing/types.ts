import type { Route } from "next";
import { isItemType, type Experience, type ItemType } from "@/features/library/item-types";
import { profileImageUrl } from "@/features/profile/types";
import type { Tables } from "@/lib/supabase/database.types";
import type { PublicDetails } from "./public-details";

export type PublicationStatus = "published" | "unpublished";

/** An approved image of a recommendation. */
export interface PublicImage {
  src: string;
  width: number | null;
  height: number | null;
  /** Whose picture it is, when it isn't the author's own. */
  credit?: { text: string; url: string | null } | null;
}

/** What anyone can see about a published recommendation. */
export interface PublicRecommendation {
  id: string;
  type: ItemType;
  title: string;
  /** What its author thinks of it: their review. */
  caption: string | null;
  description: string | null;
  /** 1 to 10. */
  rating: number | null;
  /** How far they got with it: watched, reading, dropped… */
  experience: Experience | null;
  sourceUrl: string | null;
  source: string | null;
  details: PublicDetails;
  /** ISO 8601. */
  publishedAt: string | null;
  cover: PublicImage | null;
  author: { username: string; displayName: string; avatarUrl: string | null };
  /** Place on the author's Taste Board (1 = first), or null. */
  featuredPosition: number | null;
  /** How many people like it. */
  likes: number;
  /** How many public comments it has. */
  comments: number;
  /**
   * Only shown inside a public collection of its owner's: there's no post to
   * open, like or comment on, and nothing here says what they think of it.
   */
  onlyHere?: boolean;
}

/** The owner's view of one of their recommendations. */
export interface OwnPublication extends Omit<
  PublicRecommendation,
  "author" | "likes" | "comments"
> {
  status: PublicationStatus;
  /**
   * The saved item it came from; null once that item is deleted. While it's
   * there, the review, the rating and how far they are with it are the item's.
   */
  itemId: string | null;
  /** Whether others see the rating, and how far they are with it. */
  showsRating: boolean;
  showsExperience: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The public page of a post. */
export function recommendationPath(id: string) {
  return `/p/${id}` as Route;
}

/** App URL that serves an approved recommendation image (never a storage path). */
export function publicMediaUrl(id: string) {
  return `/api/public-media/${id}`;
}

/** Which approved picture that is, or null for any other address. */
export const publicMediaId = (src: string) =>
  /^\/api\/public-media\/([^/]+)$/.exec(src)?.[1] ?? null;

function asDetails(value: unknown): PublicDetails {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: PublicDetails = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") out[key] = entry;
    else if (Array.isArray(entry)) {
      const list = entry.filter((part): part is string => typeof part === "string");
      if (list.length) out[key] = list;
    }
  }
  return out;
}

const EXPERIENCES: readonly string[] = [
  "in_progress",
  "completed",
  "dropped",
] satisfies Experience[];

const asExperience = (value: string | null | undefined) =>
  value && EXPERIENCES.includes(value) ? (value as Experience) : null;

function pictureCredit(text: string | null, url: string | null) {
  return text ? { text, url: url && /^https?:\/\//.test(url) ? url : null } : null;
}

/** Every column may be null: other views join these in and can miss. */
type ViewRow = {
  [Column in keyof Tables<"public_recommendations">]:
    Tables<"public_recommendations">[Column] | null;
} & { only_here?: boolean | null };

/** Maps a row of the public view. Returns null for incomplete rows. */
export function toPublicRecommendation(row: ViewRow): PublicRecommendation | null {
  if (!row.id || !row.title || !row.author_username || !row.type) return null;
  return {
    id: row.id,
    type: isItemType(row.type) ? row.type : "website",
    title: row.title,
    caption: row.caption,
    description: row.description,
    rating: row.rating,
    experience: asExperience(row.experience),
    sourceUrl: row.source_url,
    source: row.source,
    details: asDetails(row.details),
    publishedAt: row.published_at,
    cover: row.cover_id
      ? {
          src: publicMediaUrl(row.cover_id),
          width: row.cover_width,
          height: row.cover_height,
          credit: pictureCredit(row.cover_credit, row.cover_credit_url),
        }
      : null,
    author: {
      username: row.author_username,
      displayName: row.author_display_name ?? row.author_username,
      avatarUrl: profileImageUrl(row.author_avatar_path),
    },
    featuredPosition: row.featured_position,
    likes: Number(row.like_count ?? 0),
    comments: Number(row.comment_count ?? 0),
    ...(row.only_here && { onlyHere: true }),
  };
}

/** Columns the owner reads. `user_id` stays server-side. */
export const PUBLICATION_COLUMNS =
  "id, item_id, type, title, caption, description, rating, experience, shows_rating, shows_experience, source_url, source, details, status, published_at, featured_position, created_at, updated_at, publication_media(id, width, height, credit, credit_url, created_at)";

type PublicationRow = Pick<
  Tables<"publications">,
  | "id"
  | "item_id"
  | "type"
  | "title"
  | "caption"
  | "description"
  | "rating"
  | "experience"
  | "shows_rating"
  | "shows_experience"
  | "source_url"
  | "source"
  | "details"
  | "status"
  | "published_at"
  | "featured_position"
  | "created_at"
  | "updated_at"
> & {
  publication_media?: Pick<
    Tables<"publication_media">,
    "id" | "width" | "height" | "credit" | "credit_url" | "created_at"
  >[];
};

export function toOwnPublication(row: PublicationRow): OwnPublication {
  const media = [...(row.publication_media ?? [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  )[0];
  return {
    id: row.id,
    itemId: row.item_id,
    type: isItemType(row.type) ? row.type : "website",
    title: row.title,
    caption: row.caption,
    description: row.description,
    rating: row.rating,
    experience: asExperience(row.experience),
    showsRating: row.shows_rating,
    showsExperience: row.shows_experience,
    sourceUrl: row.source_url,
    source: row.source,
    details: asDetails(row.details),
    status: row.status === "published" ? "published" : "unpublished",
    publishedAt: row.published_at,
    featuredPosition: row.featured_position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    cover: media
      ? {
          src: publicMediaUrl(media.id),
          width: media.width,
          height: media.height,
          credit: pictureCredit(media.credit, media.credit_url),
        }
      : null,
  };
}
