import type { GuideAuthor, GuideEntry, GuideSection, OwnGuideEntry } from "@/features/guides/types";
import { toCoordinates, type Coordinates } from "@/features/places/location";
import { profileImageUrl } from "@/features/profile/types";
import {
  publicMediaUrl,
  toPublicRecommendation,
  type PublicImage,
  type PublicRecommendation,
} from "@/features/publishing/types";
import type { Tables } from "@/lib/supabase/database.types";
import { isMapCategory, type MapCategory } from "./categories";

/**
 * Community Maps: published places, curated and arranged by someone. Their
 * contents work like a public collection's (groups are its sections), so the
 * editor shares its draft operations; what a map adds is where things are.
 */

export type MapStatus = "published" | "unpublished";

/** Where places are, by recommendation id. Only what their owners share. */
export type Locations = Record<string, Coordinates>;

/** What anyone can see about a published map, as its card shows it. */
export interface MapSummary {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  category: MapCategory;
  /** The general area, as its author wrote it. */
  destination: string | null;
  author: GuideAuthor;
  /** ISO 8601. */
  publishedAt: string | null;
  updatedAt: string | null;
  /** The chosen cover, if any. */
  cover: PublicImage | null;
  /** Images of its first places, for maps without a chosen cover. */
  previews: string[];
  /** Places that are available right now. */
  count: number;
  /** How many of those have a shared location. */
  pinned: number;
  /** Other people who saved it. */
  saves: number;
}

export interface MapContents {
  sections: GuideSection[];
  entries: GuideEntry[];
  locations: Locations;
}

/** A published map with its places, in order. */
export interface PublicMap extends MapSummary, MapContents {}

/** The owner's view of one of their maps, for the list. */
export interface OwnMapSummary extends Omit<MapSummary, "author" | "saves"> {
  status: MapStatus;
  /** Goes up with each save; sent back so older copies can't overwrite. */
  revision: number;
  createdAt: string;
  updatedAt: string;
  hasUploadedCover: boolean;
  coverPublicationId: string | null;
  /** Places that aren't shared publicly any more. */
  unavailable: number;
}

export interface OwnMap extends OwnMapSummary {
  sections: GuideSection[];
  entries: OwnGuideEntry[];
  locations: Locations;
}

/** A map someone saved. `map` is null while it isn't published. */
export interface SavedMap {
  id: string;
  map: MapSummary | null;
}

/** The public page of a map. */
export function mapPath(slug: string) {
  return `/maps/${slug}`;
}

/** Where the owner edits a map. */
export function mapEditorPath(id: string) {
  return `/profile/maps/${id}`;
}

/** App URL that serves an uploaded cover; the version changes when it does. */
export function mapCoverUrl(id: string, version: string) {
  return `/api/map-covers/${id}?v=${encodeURIComponent(version)}`;
}

/** The picture that stands for a map: its cover, else its first image. */
export function mapImage(map: Pick<MapSummary, "cover" | "previews">): PublicImage | null {
  if (map.cover) return map.cover;
  return map.previews[0] ? { src: map.previews[0], width: null, height: null } : null;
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
      src: mapCoverUrl(row.id, row.cover_version),
      width: row.cover_width,
      height: row.cover_height,
    };
  }
  return row.cover_media_id
    ? { src: publicMediaUrl(row.cover_media_id), width: null, height: null }
    : null;
}

const previewsFrom = (ids: string[] | null) => (ids ?? []).map(publicMediaUrl);
const categoryFrom = (value: string | null): MapCategory =>
  isMapCategory(value) ? value : "other";

/** Maps a row of `public_maps`. Returns null for incomplete rows. */
export function toMapSummary(row: Tables<"public_maps">): MapSummary | null {
  if (!row.id || !row.slug || !row.title || !row.author_username) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    category: categoryFrom(row.category),
    destination: row.destination,
    author: {
      username: row.author_username,
      displayName: row.author_display_name ?? row.author_username,
      avatarUrl: profileImageUrl(row.author_avatar_path),
    },
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    cover: coverFrom(row),
    previews: previewsFrom(row.preview_ids),
    count: Number(row.place_count ?? 0),
    pinned: Number(row.pinned_count ?? 0),
    saves: Number(row.save_count ?? 0),
  };
}

type PlaceRow = Parameters<typeof toPublicRecommendation>[0] & {
  latitude: number | null;
  longitude: number | null;
};

/** Published places and where the ones with a shared location are. */
export function toPlaces(rows: readonly PlaceRow[]): {
  places: PublicRecommendation[];
  locations: Locations;
} {
  const locations: Locations = {};
  const places = rows.flatMap((row) => {
    const place = toPublicRecommendation(row);
    if (!place) return [];
    const spot = toCoordinates(row.latitude, row.longitude);
    if (spot) locations[place.id] = spot;
    return [place];
  });
  return { places, locations };
}

export function toMapEntry(row: Tables<"public_map_entries">): GuideEntry | null {
  const recommendation = toPublicRecommendation(row);
  if (!row.entry_id || !recommendation) return null;
  return { id: row.entry_id, sectionId: row.group_id, note: row.note, recommendation };
}

export function toOwnMapSummary(row: Tables<"own_maps">): OwnMapSummary {
  const available = Number(row.place_count ?? 0);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    category: categoryFrom(row.category),
    destination: row.destination,
    status: row.status === "published" ? "published" : "unpublished",
    revision: row.revision,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    cover: coverFrom(row),
    hasUploadedCover: Boolean(row.cover_version),
    coverPublicationId: row.cover_publication_id,
    previews: previewsFrom(row.preview_ids),
    count: available,
    pinned: Number(row.pinned_count ?? 0),
    unavailable: Number(row.total_count ?? 0) - available,
  };
}

export function toOwnMapEntry(row: Tables<"own_map_entries">): OwnGuideEntry {
  return {
    id: row.entry_id,
    sectionId: row.group_id,
    note: row.note,
    publicationId: row.publication_id,
    recommendation: toPublicRecommendation(row),
    ownTitle: row.own_title,
  };
}
