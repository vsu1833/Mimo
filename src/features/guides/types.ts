import { isItemType, type ItemType } from "@/features/library/item-types";
import type { CollectionKind } from "@/features/library/organize";
import { toVisibility, type Visibility } from "@/features/library/visibility";
import { profileImageUrl } from "@/features/profile/types";
import {
  publicMediaUrl,
  toPublicRecommendation,
  type PublicImage,
  type PublicRecommendation,
} from "@/features/publishing/types";
import type { Tables } from "@/lib/supabase/database.types";

/**
 * A collection is one thing, public or private. What others see of it, or
 * would if it were public, is called a "guide" in code: a guide's id is its
 * collection's. The library has its owner's side, with everything in it.
 */

export type GuideSort = "recent" | "popular";

export interface GuideAuthor {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

/** What anyone can see about a public collection, as its card shows it. */
export interface GuideSummary {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  author: GuideAuthor;
  /** ISO 8601. */
  publishedAt: string | null;
  updatedAt: string | null;
  /** The chosen cover, if any. */
  cover: PublicImage | null;
  /** Images of its first recommendations, for guides without a chosen cover. */
  previews: string[];
  /** Things others can see in it right now. */
  count: number;
  /** Likes on the recommendations in it. */
  likes: number;
}

export interface GuideSection {
  id: string;
  title: string;
  description: string | null;
}

export interface GuideEntry {
  id: string;
  sectionId: string | null;
  /** The guide author's own words about it. */
  note: string | null;
  recommendation: PublicRecommendation;
}

/** A public collection with what others see in it, in order. */
export interface PublicGuide extends GuideSummary {
  sections: GuideSection[];
  entries: GuideEntry[];
}

/** The owner's view of what others see, or would see, of a collection. */
export interface OwnGuideSummary extends Omit<GuideSummary, "author" | "likes"> {
  kind: CollectionKind;
  visibility: Visibility;
  /** Goes up with each change; sent back so older copies can't overwrite. */
  revision: number;
  createdAt: string;
  updatedAt: string;
  hasUploadedCover: boolean;
  coverPublicationId: string | null;
  /** Entries whose recommendation isn't public any more. */
  unavailable: number;
}

/** An entry in the editor. `recommendation` is null while it's unavailable. */
export interface OwnGuideEntry extends Omit<GuideEntry, "recommendation"> {
  /** Null once the recommendation was deleted. */
  publicationId: string | null;
  recommendation: PublicRecommendation | null;
  /** The owner's own recommendation's title, known even while unpublished. */
  ownTitle: string | null;
  /** Their library holds what it's about, too. */
  saved?: boolean;
  /** It's the owner's own thing, and in their Trash: back when they restore it. */
  inTrash?: boolean;
}

export interface OwnGuide extends OwnGuideSummary {
  sections: GuideSection[];
  entries: OwnGuideEntry[];
}

/** Something the person wrote or made, rather than found. */
export type OwnWork = "note" | "file";

/** Something in a collection, and what stands for it in public, if anything. */
export interface GuideSource {
  itemId: string;
  title: string;
  type: ItemType;
  /** Its picture, as its owner sees it. */
  image: string | null;
  /** What it is in a few words: "2014 · Christopher Nolan", "github.com". */
  line: string | null;
  own: OwnWork | null;
  /** Its post in Community, or what it looks like inside a public collection. */
  recommendation: PublicRecommendation | null;
  /** Its recommendation's id when the owner has made one but unpublished it. */
  unpublishedId: string | null;
}

/** Something in a collection, while its owner chooses what others see. */
export interface ShareThing {
  itemId: string;
  title: string;
  type: ItemType;
  image: string | null;
  line: string | null;
  own: OwnWork | null;
  /** It's in Community: the collection shows that post, with what it says. */
  posted: boolean;
  /** Others see it in this collection now, or will once it's public. */
  shared: boolean;
}

/**
 * Private things that were just put in a collection others can open. They don't
 * see these there until their owner says so.
 */
export interface NotShown {
  collection: { id: string; name: string };
  things: ShareThing[];
}

/** Everything in a collection, and which of it others see. */
export interface CollectionShare {
  id: string;
  name: string;
  slug: string;
  kind: CollectionKind;
  /** The version of it this is, for noticing changes made elsewhere. */
  revision: number;
  things: ShareThing[];
  /** What else others see in it: posts that were added, or what its conditions don't find anymore. */
  others: {
    entryId: string;
    title: string;
    type: ItemType;
    image: string | null;
    /** Whose post it is, unless it's the owner's. */
    by: string | null;
  }[];
  /** Entries that nobody can see right now. They stay as they are. */
  hidden: string[];
  /** The collection holds more than others can be shown. */
  more: boolean;
}

/** Where everyone finds a public collection. */
export function guidePath(slug: string) {
  return `/collections/${slug}`;
}

/** Where the owner finds their collection, with everything in it. */
export function collectionPath(id: string) {
  return `/library/collections/${id}`;
}

/** Where the owner arranges what others see: sections, notes, order and posts by others. */
export function guideEditorPath(id: string) {
  return `${collectionPath(id)}/arrange`;
}

/** App URL that serves an uploaded cover; the version changes when it does. */
export function guideCoverUrl(id: string, version: string) {
  return `/api/guide-covers/${id}?v=${encodeURIComponent(version)}`;
}

/** The picture that stands for a guide: its cover, else its first image. */
export function guideImage(guide: Pick<GuideSummary, "cover" | "previews">): PublicImage | null {
  if (guide.cover) return guide.cover;
  return guide.previews[0] ? { src: guide.previews[0], width: null, height: null } : null;
}

interface CoverColumns {
  id: string | null;
  cover_version: string | null;
  cover_width: number | null;
  cover_height: number | null;
  cover_media_id: string | null;
}

function coverFrom(row: CoverColumns): PublicImage | null {
  if (row.id && row.cover_version) {
    return {
      src: guideCoverUrl(row.id, row.cover_version),
      width: row.cover_width,
      height: row.cover_height,
    };
  }
  return row.cover_media_id
    ? { src: publicMediaUrl(row.cover_media_id), width: null, height: null }
    : null;
}

const previewsFrom = (ids: string[] | null) => (ids ?? []).map(publicMediaUrl);

/** Maps a row of `public_guides`. Returns null for incomplete rows. */
export function toGuideSummary(row: Tables<"public_guides">): GuideSummary | null {
  if (!row.id || !row.slug || !row.title || !row.author_username) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    author: {
      username: row.author_username,
      displayName: row.author_display_name ?? row.author_username,
      avatarUrl: profileImageUrl(row.author_avatar_path),
    },
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    cover: coverFrom(row),
    previews: previewsFrom(row.preview_ids),
    count: Number(row.entry_count ?? 0),
    likes: Number(row.like_count ?? 0),
  };
}

export function toGuideSection(
  row: Pick<Tables<"public_guide_sections">, "id" | "title" | "description">,
): GuideSection | null {
  return row.id && row.title
    ? { id: row.id, title: row.title, description: row.description }
    : null;
}

export function toGuideEntry(row: Tables<"public_guide_entries">): GuideEntry | null {
  const recommendation = toPublicRecommendation(row);
  if (!row.entry_id || !recommendation) return null;
  return { id: row.entry_id, sectionId: row.section_id, note: row.note, recommendation };
}

export function toOwnGuideSummary(row: Tables<"own_guides">): OwnGuideSummary {
  const available = Number(row.entry_count ?? 0);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    kind: row.kind === "smart" ? "smart" : "manual",
    visibility: toVisibility(row.visibility),
    revision: row.revision,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    cover: coverFrom(row),
    hasUploadedCover: Boolean(row.cover_version),
    coverPublicationId: row.cover_publication_id,
    previews: previewsFrom(row.preview_ids),
    count: available,
    unavailable: Number(row.total_count ?? 0) - available,
  };
}

export function toOwnGuideEntry(row: Tables<"own_guide_entries">): OwnGuideEntry {
  const recommendation = toPublicRecommendation(row);
  return {
    id: row.entry_id,
    sectionId: row.section_id,
    note: row.note,
    publicationId: row.publication_id,
    recommendation,
    ownTitle: row.own_title,
    ...(row.own_item_id && { saved: true }),
    ...(row.in_trash && { inTrash: true }),
  };
}

export function toGuideSource(
  item: {
    id: string;
    title: string;
    type: string;
    publication?: { id: string; status: "published" | "unpublished" } | null;
  },
  recommendation: PublicRecommendation | null,
  looks: Partial<Pick<GuideSource, "image" | "line" | "own">> = {},
): GuideSource {
  return {
    itemId: item.id,
    title: item.title,
    type: isItemType(item.type) ? item.type : "website",
    image: null,
    line: null,
    own: null,
    ...looks,
    recommendation,
    unpublishedId: item.publication?.status === "unpublished" ? item.publication.id : null,
  };
}
