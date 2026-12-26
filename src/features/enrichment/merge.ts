import type { ItemDetails } from "@/features/library/details";
import type { ItemType } from "@/features/library/item-types";
import { canonicalizeUrl } from "@/features/library/links";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";

/** What processing found out. Anything left out leaves the item as it is. */
export interface EnrichmentResults {
  type?: ItemType;
  title?: string;
  description?: string | null;
  details?: {
    values: ItemDetails;
    /** Read without AI this time: only add to details found earlier. */
    partial: boolean;
  };
  link?: Record<string, Json>;
  /** Where something that was only known by its name was found. */
  page?: { url: string; source: string };
  document?: Record<string, Json>;
  insights?: {
    values: Record<string, Json>;
    /** Whether an analysis was made, rather than skipped or failed. */
    analyzed: boolean;
  };
  enrichment?: Json;
  /** Size of a preview image that was just stored. */
  thumbnail?: Json;
}

export interface ItemContent {
  type: string;
  title: string;
  description: string | null;
  original_url: string | null;
  metadata: Json;
  locked_fields: string[] | null;
}

export function asObject(value: unknown): Record<string, Json> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, Json>) }
    : {};
}

/**
 * Puts results on an item as it is *now*. Reading a page and analyzing it
 * takes a while, and the person may have edited, rated or tracked the item
 * meanwhile: `started` is what processing began with, and whatever is
 * different or locked since then is theirs and stays.
 */
export function mergeResults(
  current: ItemContent,
  started: ItemContent,
  results: EnrichmentResults,
): TablesUpdate<"items"> {
  const locked = new Set(current.locked_fields ?? []);
  const metadata = asObject(current.metadata);
  const update: TablesUpdate<"items"> = {};
  const untouched = (field: "type" | "title" | "description") =>
    !locked.has(field) && current[field] === started[field];

  if (results.type && results.type !== current.type && untouched("type")) {
    update.type = results.type;
  }
  if (results.title && untouched("title")) update.title = results.title;
  if (results.description !== undefined && untouched("description")) {
    update.description = results.description;
  }

  if (results.details && !locked.has("details")) {
    const { values, partial } = results.details;
    metadata.details = {
      ...(partial && !update.type ? asObject(metadata.details) : {}),
      ...values,
    } as Json;
  }

  if (results.page && !current.original_url) {
    update.original_url = results.page.url;
    update.canonical_url = canonicalizeUrl(results.page.url);
    update.source = results.page.source;
  }
  if (results.link) metadata.link = results.link;
  if (results.document) metadata.document = results.document;
  if (results.enrichment !== undefined) metadata.enrichment = results.enrichment;
  if (results.thumbnail !== undefined && !locked.has("cover")) {
    metadata.thumbnail = results.thumbnail;
  }

  if (results.insights) {
    const { values, analyzed } = results.insights;
    const previous = asObject(metadata.insights);
    // An attempt without a new analysis doesn't erase the last one.
    const insights = analyzed || !previous.generated_at ? { ...values } : { ...previous };
    // A summary the person wrote is theirs.
    if (previous.summary_source === "user" && typeof previous.summary === "string") {
      insights.summary = previous.summary;
      insights.summary_source = "user";
    }
    if (
      previous.suggested_tags_dismissed === true &&
      asObject(asObject(started.metadata).insights).suggested_tags_dismissed !== true
    ) {
      insights.suggested_tags_dismissed = true;
    }
    metadata.insights = insights;
  }

  update.metadata = metadata;
  return update;
}
