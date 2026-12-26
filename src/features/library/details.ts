import type { ItemType } from "./item-types";
import type { LibraryItem } from "./types";

/**
 * Type-specific details shown on an item and editable by its owner, such as a
 * recipe's ingredients or a place's address. Stored in `metadata.details` as
 * strings or lists of strings. Filled from the page's structured data or by
 * AI, and only with information that was actually found; unknown fields stay
 * empty.
 */

export type DetailValue = string | string[];
export type ItemDetails = Record<string, DetailValue>;

export interface DetailField {
  key: string;
  label: string;
  /** `list`: one entry per line (ingredients, steps). */
  kind: "text" | "list";
  /** Numbered list (steps) rather than bullets. */
  ordered?: boolean;
}

const text = (key: string, label: string): DetailField => ({ key, label, kind: "text" });
const list = (key: string, label: string, ordered = false): DetailField => ({
  key,
  label,
  kind: "list",
  ordered,
});

export const DETAIL_FIELDS: Partial<Record<ItemType, DetailField[]>> = {
  recipe: [
    text("servings", "Servings"),
    text("prep_time", "Prep time"),
    text("cook_time", "Cook time"),
    text("total_time", "Total time"),
    text("cuisine", "Cuisine"),
    list("ingredients", "Ingredients"),
    list("instructions", "Instructions", true),
  ],
  place: [
    text("place_category", "Category"),
    text("address", "Address"),
    text("city", "City"),
    text("region", "Region or country"),
    text("latitude", "Latitude"),
    text("longitude", "Longitude"),
    text("website", "Website"),
    text("phone", "Phone"),
    text("hours", "Opening hours"),
  ],
  movie: [
    text("year", "Release year"),
    text("genre", "Genre"),
    text("director", "Director"),
    text("cast", "Cast"),
    text("runtime", "Runtime"),
  ],
  tv_show: [
    text("year", "First aired"),
    text("genre", "Genre"),
    text("creator", "Created by"),
    text("cast", "Cast"),
    text("seasons", "Seasons"),
  ],
  book: [
    text("author", "Author"),
    text("genre", "Genre"),
    text("publisher", "Publisher"),
    text("year", "Published"),
    text("pages", "Pages"),
    text("isbn", "ISBN"),
  ],
  product: [text("brand", "Brand"), text("price", "Price"), text("availability", "Availability")],
  workout: [
    text("duration", "Duration"),
    text("level", "Level"),
    list("exercises", "Exercises"),
    list("steps", "Steps", true),
  ],
  guide: [text("duration", "Time needed"), list("steps", "Steps", true)],
  event: [
    text("start_date", "Starts"),
    text("end_date", "Ends"),
    text("venue", "Venue"),
    text("address", "Address"),
  ],
  article: [text("author", "Author"), text("published", "Published")],
  video: [text("creator", "Creator"), text("duration", "Duration"), text("published", "Published")],
  social_post: [text("author", "Posted by"), text("published", "Posted")],
  game: [
    text("platform", "Platforms"),
    text("genre", "Genre"),
    text("developer", "Developer"),
    text("year", "Released"),
  ],
};

export const DETAIL_LIST_MAX = 60;
export const DETAIL_TEXT_MAX = 300;
export const DETAIL_ITEM_MAX = 500;

export function detailFields(type: ItemType) {
  return DETAIL_FIELDS[type] ?? [];
}

/**
 * Fields whose values must have a specific shape. Anything else is dropped,
 * so a wrong or made-up value is never stored or shown (no invented
 * coordinates, only real web links, only phone-like numbers).
 */
const VALIDATORS: Record<string, (value: string) => string | null> = {
  latitude: (value) => coordinate(value, 90),
  longitude: (value) => coordinate(value, 180),
  website: (value) => {
    // Kept as written, with https:// added when it's missing.
    const href = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    try {
      return new URL(href).hostname.includes(".") ? href : null;
    } catch {
      return null;
    }
  },
  phone: (value) =>
    /^\+?[\d\s().\-/]{5,30}$/.test(value) && /\d{5}/.test(value.replace(/\D/g, "")) ? value : null,
  // Films, shows, books and games: a real year, a whole number of pages or
  // seasons, and an ISBN with the right number of digits.
  year: (value) => {
    const match = value.match(/\b(1\d{3}|20\d\d|2100)\b/);
    return match ? match[1] : null;
  },
  pages: (value) => wholeNumber(value, /^(\d{1,6})(\s*pages?)?$/i, 1, 100000),
  seasons: (value) => wholeNumber(value, /^(\d{1,3})(\s*seasons?)?$/i, 1, 200),
  isbn: (value) => {
    const compact = value.replace(/^isbn(-1[03])?:?\s*/i, "").replace(/[\s-]/g, "");
    return /^(\d{9}[\dX]|\d{13})$/i.test(compact) ? compact.toUpperCase() : null;
  },
};

function wholeNumber(value: string, pattern: RegExp, min: number, max: number) {
  const match = value.replace(/,/g, "").match(pattern);
  const number = match ? Number(match[1]) : NaN;
  return Number.isInteger(number) && number >= min && number <= max ? String(number) : null;
}

function coordinate(value: string, limit: number) {
  if (!/^-?\d{1,3}(\.\d+)?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? String(number) : null;
}

/** Keeps only known fields for a type, trimmed and within size limits. */
export function normalizeDetails(type: ItemType, details: Record<string, unknown>): ItemDetails {
  const result: ItemDetails = {};
  for (const field of detailFields(type)) {
    const value = details[field.key];
    if (field.kind === "list") {
      const entries = (
        Array.isArray(value) ? value : typeof value === "string" ? value.split("\n") : []
      )
        .map((entry) => (typeof entry === "string" ? entry.replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .map((entry) => entry.slice(0, DETAIL_ITEM_MAX))
        .slice(0, DETAIL_LIST_MAX);
      if (entries.length) result[field.key] = entries;
    } else {
      const entry =
        typeof value === "number" && Number.isFinite(value)
          ? String(value)
          : typeof value === "string"
            ? value.replace(/\s+/g, " ").trim()
            : Array.isArray(value)
              ? value.filter((v) => typeof v === "string").join(", ")
              : "";
      const valid = entry && VALIDATORS[field.key] ? VALIDATORS[field.key](entry) : entry;
      if (valid) result[field.key] = valid.slice(0, DETAIL_TEXT_MAX);
    }
  }
  return result;
}

/** The item's details for its current type (other types' fields are ignored). */
export function itemDetails(item: LibraryItem): ItemDetails {
  const raw = item.metadata.details;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return normalizeDetails(item.type, raw as Record<string, unknown>);
}

export interface ItemInsights {
  summary: string | null;
  keyPoints: string[];
  keywords: string[];
  suggestedTags: string[];
  /** The person chose "Ignore" for the suggested tags. */
  suggestedTagsDismissed: boolean;
  suggestedType: ItemType | null;
  confidence: number | null;
  /** "ai" when written by a model, "page" when taken from the page itself. */
  summarySource: "ai" | "page" | "user" | null;
}

function strings(value: unknown, max: number) {
  return Array.isArray(value)
    ? value
        .filter((entry): entry is string => typeof entry === "string" && !!entry.trim())
        .slice(0, max)
    : [];
}

/** AI and page insights stored in `metadata.insights`. */
export function itemInsights(item: LibraryItem): ItemInsights {
  const raw = (item.metadata.insights ?? {}) as Record<string, unknown>;
  return {
    summary: typeof raw.summary === "string" && raw.summary.trim() ? raw.summary.trim() : null,
    keyPoints: strings(raw.key_points, 8),
    keywords: strings(raw.keywords, 12),
    suggestedTags: strings(raw.suggested_tags, 8),
    suggestedTagsDismissed: raw.suggested_tags_dismissed === true,
    suggestedType: typeof raw.suggested_type === "string" ? (raw.suggested_type as ItemType) : null,
    confidence: typeof raw.confidence === "number" ? raw.confidence : null,
    summarySource:
      raw.summary_source === "ai" || raw.summary_source === "page" || raw.summary_source === "user"
        ? raw.summary_source
        : null,
  };
}

export interface LinkInfoMeta {
  siteName: string | null;
  author: string | null;
  publishedAt: string | null;
  faviconUrl: string | null;
  imageUrl: string | null;
  embedProvider: string | null;
  startSeconds: number | null;
  transcript: {
    status: "saved" | "not_retrieved" | "unavailable" | "not_checked";
    note?: string;
  } | null;
  /** What the page itself says it's about. */
  topics: string[];
  /** How long it takes to read, in minutes. */
  minutes: number | null;
  /** How long a video is. */
  seconds: number | null;
  /** A project on GitHub. */
  repository: {
    homepage: string | null;
    language: string | null;
    license: string | null;
    updatedAt: string | null;
    archived: boolean;
  } | null;
  /** A research paper. */
  paper: {
    authors: string[];
    journal: string | null;
    doi: string | null;
    pdfUrl: string | null;
  } | null;
}

/** What came of reading it and making notes, in `metadata.enrichment`. */
export function readingOf(item: LibraryItem) {
  const raw = (item.metadata.enrichment ?? {}) as Record<string, unknown>;
  return {
    ai: typeof raw.ai === "string" ? raw.ai : null,
    /** When the AI service may take more again, for notes that had to wait. */
    aiFrom: typeof raw.ai_from === "string" ? raw.ai_from : null,
    /** Plain words on what couldn't be read. */
    notes: strings(raw.notes, 5),
  };
}

/** Details read from a saved link's page, in `metadata.link`. */
export function itemLinkInfo(item: LibraryItem): LinkInfoMeta {
  const raw = (item.metadata.link ?? {}) as Record<string, unknown>;
  const str = (key: string, from = raw) =>
    typeof from[key] === "string" && from[key] ? (from[key] as string) : null;
  const part = (key: string) =>
    raw[key] && typeof raw[key] === "object" ? (raw[key] as Record<string, unknown>) : null;
  const count = (key: string) =>
    typeof raw[key] === "number" && raw[key] > 0 ? (raw[key] as number) : null;
  const [repository, paper] = [part("repository"), part("paper")];
  const transcript = raw.transcript as LinkInfoMeta["transcript"] | undefined;
  return {
    siteName: str("site_name"),
    author: str("author"),
    publishedAt: str("published_at"),
    faviconUrl: str("favicon_url"),
    imageUrl: str("image_url"),
    embedProvider: str("embed_provider"),
    startSeconds: typeof raw.start_seconds === "number" ? raw.start_seconds : null,
    transcript: transcript && typeof transcript === "object" ? transcript : null,
    topics: strings(raw.topics, 10),
    minutes: count("minutes"),
    seconds: count("seconds"),
    repository: repository && {
      homepage: str("homepage", repository),
      language: str("language", repository),
      license: str("license", repository),
      updatedAt: str("updatedAt", repository),
      archived: repository.archived === true,
    },
    paper: paper && {
      authors: strings(paper.authors, 30),
      journal: str("journal", paper),
      doi: str("doi", paper),
      pdfUrl: str("pdfUrl", paper),
    },
  };
}

/**
 * Applies an edit to stored details. `changes` holds only what the person
 * changed (an empty value clears it); everything else keeps what's stored
 * now, including fields of other types in case the type changes back.
 */
export function mergeDetails(
  type: ItemType,
  stored: Record<string, unknown>,
  changes: Record<string, unknown>,
) {
  const before = normalizeDetails(type, stored);
  const after = normalizeDetails(type, { ...before, ...changes });
  const own = new Set(detailFields(type).map((field) => field.key));
  const others = Object.entries(stored).filter(([key]) => !own.has(key)) as [string, DetailValue][];
  return {
    changed: JSON.stringify(before) !== JSON.stringify(after),
    details: { ...Object.fromEntries(others), ...after } as ItemDetails,
  };
}
