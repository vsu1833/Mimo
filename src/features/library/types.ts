import type { Tables } from "@/lib/supabase/database.types";
import {
  ITEM_STATUSES,
  isItemType,
  itemTypeMeta,
  type ItemStatus,
  type ItemType,
} from "./item-types";
import { toVisibility, type Visibility } from "./visibility";

/** Extracted, type-specific details. Only a few keys are read in this stage. */
export type ItemMetadata = Record<string, unknown>;

export type EnrichmentStatus =
  "pending" | "processing" | "ready" | "partial" | "failed" | "skipped";
const ENRICHMENT_STATUSES: EnrichmentStatus[] = [
  "pending",
  "processing",
  "ready",
  "partial",
  "failed",
  "skipped",
];

/** A stored file of an item. Storage paths stay on the server. */
export interface ItemFile {
  id: string;
  kind: "thumbnail" | "image" | "document" | "file";
  mimeType: string;
  byteSize: number | null;
  width: number | null;
  height: number | null;
  fileName: string | null;
}

export const ITEM_ORIGINS = ["link", "file", "written", "library"] as const;
export type ItemOrigin = (typeof ITEM_ORIGINS)[number];

/** One of the owner's tags. */
export interface ItemTag {
  id: string;
  name: string;
}

/** One of the owner's collections, as an item in it needs it. */
export interface ItemCollection {
  id: string;
  name: string;
  visibility: Visibility;
}

/** A saved item as the UI sees it. Owner id and search columns are never sent. */
export interface LibraryItem {
  id: string;
  type: ItemType;
  title: string;
  description: string | null;
  originalUrl: string | null;
  canonicalUrl: string | null;
  source: string | null;
  thumbnailUrl: string | null;
  metadata: ItemMetadata;
  /** For the owner only, always. */
  notes: string | null;
  /** What the owner thinks of it. Theirs alone too, unless they share it with Community. */
  review: string | null;
  /** How it came in: pasted, uploaded, written, or added to the library by its name. */
  origin: ItemOrigin;
  favorite: boolean;
  status: ItemStatus;
  /** The owner's rating, 1 to 10. */
  rating: number | null;
  /** The day it was watched, finished, cooked or visited (YYYY-MM-DD). */
  completedOn: string | null;
  archivedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Uploaded files (an image and its thumbnail, or a PDF). */
  files: ItemFile[];
  /** Background processing state (page details, AI analysis). */
  enrichment: { status: EnrichmentStatus; error: string | null };
  /** Fields the owner set or corrected; automatic processing leaves them alone. */
  lockedFields: string[];
  /** The owner's tags on this item, A–Z. */
  tags: ItemTag[];
  /** The owner's own collections it was put in, A–Z. Smart ones find it by themselves. */
  collections: ItemCollection[];
  /** Its post in Community, if the owner shared it once ("unpublished" when they took it back). */
  publication?: {
    id: string;
    status: "published" | "unpublished";
    /** Whether others see the rating in it, and how far the owner is with it. */
    showsRating: boolean;
    showsExperience: boolean;
  } | null;
  /** What stands for it in the owner's public collections, when it isn't a post. */
  pickId?: string | null;
  /** The owner's public collections in which others see it. Only looked up for its own page. */
  shownIn?: { title: string; slug: string }[];
  /** Client-only: an optimistic item that the server hasn't confirmed yet. */
  pending?: boolean;
}

/** Columns the app reads. `user_id`, `title_sort` and `search_text` stay server-side. */
export const ITEM_COLUMNS =
  "id, type, title, description, original_url, canonical_url, source, thumbnail_url, metadata, notes, review, origin, is_favorite, status, rating, completed_on, archived_at, deleted_at, created_at, updated_at, enrichment_status, enrichment_error, locked_fields, item_assets(id, kind, mime_type, byte_size, width, height, file_name), item_tags(tags(id, name)), collection_items(collections(id, name, visibility)), publications(id, status, shows_rating, shows_experience)";

type AssetRow = Pick<
  Tables<"item_assets">,
  "id" | "kind" | "mime_type" | "byte_size" | "width" | "height" | "file_name"
>;

type ItemRow = Pick<
  Tables<"items">,
  | "id"
  | "type"
  | "title"
  | "description"
  | "original_url"
  | "canonical_url"
  | "source"
  | "thumbnail_url"
  | "metadata"
  | "notes"
  | "review"
  | "origin"
  | "is_favorite"
  | "status"
  | "rating"
  | "completed_on"
  | "archived_at"
  | "deleted_at"
  | "created_at"
  | "updated_at"
  | "enrichment_status"
  | "enrichment_error"
  | "locked_fields"
>;

type TagLinkRow = { tags: ItemTag | null };
type CollectionLinkRow = {
  collections: { id: string; name: string; visibility: string } | null;
};
type PublicationLinkRow = {
  id: string;
  status: string;
  shows_rating: boolean;
  shows_experience: boolean;
};

/** What's at the other end of some links, A–Z. */
function byName<T extends { name: string }>(rows: T[]) {
  return rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export function toLibraryItem(
  row: ItemRow & {
    item_assets?: AssetRow[] | null;
    item_tags?: TagLinkRow[] | null;
    collection_items?: CollectionLinkRow[] | null;
    publications?: PublicationLinkRow[] | PublicationLinkRow | null;
  },
): LibraryItem {
  const shownRow = Array.isArray(row.publications)
    ? (row.publications[0] ?? null)
    : (row.publications ?? null);
  // Being in a public collection isn't having been shared with Community.
  const publicationRow = shownRow?.status === "in_collection" ? null : shownRow;
  const metadata =
    row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as ItemMetadata)
      : {};
  return {
    id: row.id,
    type: isItemType(row.type) ? row.type : "website",
    title: row.title,
    description: row.description,
    originalUrl: row.original_url,
    canonicalUrl: row.canonical_url,
    source: row.source,
    thumbnailUrl: row.thumbnail_url,
    metadata,
    notes: row.notes,
    review: row.review,
    origin: (ITEM_ORIGINS as readonly string[]).includes(row.origin ?? "")
      ? (row.origin as ItemOrigin)
      : "link",
    favorite: row.is_favorite,
    status: (ITEM_STATUSES as readonly string[]).includes(row.status)
      ? (row.status as ItemStatus)
      : "saved",
    rating: row.rating ?? null,
    completedOn: row.completed_on ?? null,
    archivedAt: row.archived_at,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    enrichment: {
      status: ENRICHMENT_STATUSES.includes(row.enrichment_status as EnrichmentStatus)
        ? (row.enrichment_status as EnrichmentStatus)
        : "ready",
      error: row.enrichment_error,
    },
    lockedFields: row.locked_fields ?? [],
    tags: byName(
      (row.item_tags ?? []).flatMap(({ tags: tag }) => (tag ? { id: tag.id, name: tag.name } : [])),
    ),
    collections: byName(
      (row.collection_items ?? []).flatMap(({ collections: held }) =>
        held ? { id: held.id, name: held.name, visibility: toVisibility(held.visibility) } : [],
      ),
    ),
    publication: publicationRow
      ? {
          id: publicationRow.id,
          status: publicationRow.status === "published" ? "published" : "unpublished",
          showsRating: publicationRow.shows_rating,
          showsExperience: publicationRow.shows_experience,
        }
      : null,
    pickId: shownRow && !publicationRow ? shownRow.id : null,
    files: (row.item_assets ?? []).map((asset) => ({
      id: asset.id,
      kind: (["thumbnail", "image", "document", "file"] as const).includes(
        asset.kind as ItemFile["kind"],
      )
        ? (asset.kind as ItemFile["kind"])
        : "file",
      mimeType: asset.mime_type,
      byteSize: asset.byte_size,
      width: asset.width,
      height: asset.height,
      fileName: asset.file_name,
    })),
  };
}

/** App URL that serves one of the user's own files after checking ownership. */
export function assetUrl(fileId: string, options: { download?: boolean } = {}) {
  return `/api/library/assets/${fileId}${options.download ? "?download=1" : ""}`;
}

/** The uploaded original (image or PDF), if the item has one. */
export function originalFile(item: LibraryItem) {
  return item.files.find((file) => file.kind === "image" || file.kind === "document") ?? null;
}

/** Image to show on cards: an uploaded thumbnail, else a saved thumbnail link. */
export function itemImage(item: LibraryItem) {
  const thumb = item.files.find((file) => file.kind === "thumbnail");
  return thumb ? assetUrl(thumb.id) : item.thumbnailUrl;
}

function metaString(item: LibraryItem, key: string) {
  const value = item.metadata[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Who said a quote, from metadata. */
export function quoteAttribution(item: LibraryItem) {
  return metaString(item, "attribution");
}

/** The book, film or talk a quote comes from, from metadata. */
export function quoteSourceTitle(item: LibraryItem) {
  return metaString(item, "source_title");
}

/** Who made the cover photo, when it came with a place found by searching. */
export function thumbnailCredit(item: LibraryItem) {
  const { credit, credit_url: url } = (item.metadata.thumbnail ?? {}) as Record<string, unknown>;
  if (typeof credit !== "string" || !credit) return null;
  return { text: credit, url: typeof url === "string" && /^https?:\/\//.test(url) ? url : null };
}

/** Intrinsic thumbnail size when extraction recorded it, for zero-shift masonry. */
export function thumbnailSize(item: LibraryItem) {
  const thumb = item.metadata.thumbnail;
  if (!thumb || typeof thumb !== "object") return null;
  const { width, height } = thumb as { width?: unknown; height?: unknown };
  return typeof width === "number" && typeof height === "number" && width > 0 && height > 0
    ? { width, height }
    : null;
}

/** Host name of the item's link, without "www.". */
export function itemHost(item: LibraryItem) {
  const url = item.canonicalUrl ?? item.originalUrl;
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Short "where it's from" label: the source, the link's host or the type. */
export function itemSourceLabel(item: LibraryItem) {
  if (item.type === "quote") return quoteAttribution(item) ?? "Quote";
  if (item.type === "note") return "Personal note";
  if (!item.source && !itemHost(item) && originalFile(item)) return "Uploaded by you";
  return item.source ?? itemHost(item) ?? itemTypeMeta[item.type].label;
}

/**
 * Quick notes take their title from their first line. When the title is just
 * the start of the text, cards show the text alone instead of repeating it.
 */
export function titleRepeatsText(item: LibraryItem) {
  const text = item.description?.trim();
  return Boolean(text && text.startsWith(item.title.trim()));
}
