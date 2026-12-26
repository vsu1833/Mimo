"use server";

import { redirect } from "next/navigation";
import { LOGIN_PATH } from "@/features/auth/routes";
import { normalizeDetails } from "@/features/library/details";
import {
  foundCoverFields,
  saveFoundCover,
  saveFoundCoverLater,
} from "@/features/library/found-cover";
import { canonicalizeUrl } from "@/features/library/links";
import { statusesFor } from "@/features/library/item-types";
import { foundNotesSchema, TITLE_MAX } from "@/features/library/schema";
import { isMediaType } from "@/features/library/tracker-schema";
import { getSessionUser } from "@/features/profile/data";
import { NO_TAKE, takeSchema, type Take } from "@/features/reviews/schema";
import { addTake, shareItem, takeColumns, type ShareResult } from "@/features/reviews/share";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { keepAboutLater } from "./about/keep";
import { checkFound, lookupRefSchema, lookupTypeSchema } from "./found";
import { readItem } from "./lookup";
import type { FoundDetails, LookupType } from "./types";

const SERVER_ERROR = "Something went wrong on our side. Please try again.";

export type SaveFoundResult =
  | ({
      ok: true;
      id: string;
      /** It was in the library already; `updated` if what was said about it was added there. */
      existing: boolean;
      updated?: boolean;
    } & Partial<ShareResult>)
  | { ok: false; error: string };

/**
 * Adds a search result to the library, with the details the browser read when
 * it was chosen; without them (or if they don't hold up) they are read from the
 * source here. It keeps the link to its page there, which is also how the
 * source is credited. What the person says about it (`take`) is saved with it,
 * and shared with Community only if they asked for that.
 */
export async function saveFoundItem(
  type: LookupType,
  ref: string,
  {
    read = null,
    notes = "",
    take = NO_TAKE,
  }: { read?: FoundDetails | null; notes?: string; take?: Take } = {},
): Promise<SaveFoundResult> {
  const user = await getSessionUser();
  if (!user) redirect(LOGIN_PATH);
  const parsedType = lookupTypeSchema.safeParse(type);
  const parsedRef = lookupRefSchema.safeParse(ref);
  if (!parsedType.success || !parsedRef.success) {
    return { ok: false, error: "Choose a result first." };
  }
  const note = foundNotesSchema.safeParse(notes);
  if (!note.success) return { ok: false, error: note.error.issues[0].message };
  const mine = takeSchema.safeParse(take);
  if (!mine.success) return { ok: false, error: mine.error.issues[0].message };
  if (!statusesFor(parsedType.data).includes(mine.data.status)) {
    return { ok: false, error: "Choose where you are with it." };
  }

  const found =
    checkFound(parsedType.data, read) ??
    (await readItem(parsedType.data, parsedRef.data).catch((error: unknown) => {
      logger.warn("Lookup: reading for a save failed", {
        type: parsedType.data,
        message: error instanceof Error ? error.message : "unknown",
      });
      return null;
    }));
  if (!found) return { ok: false, error: "Its details didn't load. Please try again." };

  const db = await createClient();
  const canonical = canonicalizeUrl(found.url);
  // Finding something that's already saved leads to it, not to a second copy.
  const { data: saved, error: lookupError } = await db
    .from("items")
    .select("id")
    .eq("user_id", user.id)
    .eq("type", parsedType.data)
    .eq("canonical_url", canonical)
    .is("deleted_at", null)
    .is("archived_at", null)
    .limit(1)
    .maybeSingle();
  if (lookupError) {
    logger.error("Lookup: duplicate check failed", { code: lookupError.code });
    return { ok: false, error: SERVER_ERROR };
  }
  if (saved) {
    const added = await addTake(db, user.id, saved.id, parsedType.data, mine.data);
    if (!added.ok) return added;
    if (added.updated) viewerDataChanged();
    const shared = mine.data.share ? await shareItem(db, user.id, saved.id) : null;
    return { ok: true, id: saved.id, existing: true, updated: added.updated, ...shared };
  }

  const details = normalizeDetails(parsedType.data, found.details);
  const image = found.imageUrl
    ? { url: found.imageUrl, credit: found.source, link: found.url }
    : null;
  const fields = image && foundCoverFields(image);
  // Private by default, like every save; Row Level Security sets the owner.
  const { data, error } = await db
    .from("items")
    .insert({
      type: parsedType.data,
      // Added by its name, not captured from the web: it lives in My Library alone.
      origin: "library",
      ...takeColumns(mine.data),
      title: found.title.slice(0, TITLE_MAX),
      description: found.description,
      original_url: found.url,
      canonical_url: canonical,
      source: found.source,
      notes: note.data,
      thumbnail_url: fields?.thumbnail_url,
      metadata: { details, ...(fields && { thumbnail: fields.thumbnail }) },
      // Already complete, so later processing won't replace any of it.
      locked_fields: ["type", "title", "details"],
    })
    .select("id")
    .single();
  if (error) {
    logger.error("Lookup: saving failed", { code: error.code, message: error.message });
    return { ok: false, error: SERVER_ERROR };
  }

  // Its page has been read already: there is nothing left to process.
  const { error: statusError } = await db
    .from("items")
    .update({ enrichment_status: "ready", enriched_at: new Date().toISOString() })
    .eq("id", data.id)
    .eq("user_id", user.id);
  if (statusError) logger.warn("Lookup: marking as ready failed", { code: statusError.code });

  viewerDataChanged();
  // So that its page has its cast and trailers when it's opened.
  if (isMediaType(parsedType.data)) keepAboutLater(user.id, data.id);
  if (!mine.data.share) {
    if (image) saveFoundCoverLater(user.id, data.id, image);
    return { ok: true, id: data.id, existing: false };
  }
  // The post shows the same copy of its picture, so that's made meanwhile.
  const cover = image ? saveFoundCover(db, user.id, data.id, image) : undefined;
  return {
    ok: true,
    id: data.id,
    existing: false,
    ...(await shareItem(db, user.id, data.id, cover)),
  };
}
