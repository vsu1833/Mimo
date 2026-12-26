"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { fieldErrorsFrom, type FieldErrors } from "@/features/auth/schemas";
import { LOGIN_PATH } from "@/features/auth/routes";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { placeCoordinates } from "@/features/places/location";
import { distance } from "@/features/places/search/query";
import { getExtras } from "@/features/places/search/extras";
import { NO_TAKE, takeSchema, type Take } from "@/features/reviews/schema";
import { addTake, shareItem, takeColumns, type ShareResult } from "@/features/reviews/share";
import { pause } from "@/lib/server/open-data";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { mergeDetails, normalizeDetails, type ItemDetails } from "./details";
import { sniffMime } from "./files";
import { foundCoverFields, saveFoundCover } from "./found-cover";
import { itemTypeMeta, statusesFor, type ItemType } from "./item-types";
import { changeItem, type CurrentItem } from "./item-write";
import { foundNotesSchema, itemIdSchema } from "./schema";
import { ITEM_ASSETS_BUCKET } from "./storage";
import {
  mediaEditSchemas,
  mediaTitleSchema,
  mediaProgressSchema,
  isMediaType,
  placeEditSchema,
  progressSchema,
  RATING_RANGE,
  ratingSchema,
  recipeEditSchema,
  type MediaEditInput,
  type MediaType,
  type MediaProgressInput,
  type PlaceEditInput,
  type ProgressInput,
  type RecipeEditInput,
} from "./tracker-schema";

/**
 * My Library's actions: adding by name, editing details, rating, how far
 * someone is with it and choosing a cover photo. Same rules as the other library actions: the
 * session is checked, input validated, and every write is limited to the
 * signed-in owner (Row Level Security checks again). Whatever the person
 * edits is locked, so re-reading the page later never overwrites it.
 */

export type TrackerResult = { ok: true } | { ok: false; error: string; fieldErrors?: FieldErrors };

const NOT_FOUND = "That item no longer exists. It may have been deleted in another window.";
const COVER_MAX_BYTES = 8 * 1024 * 1024;
const COVER_TYPES = ["image/webp", "image/jpeg", "image/png"] as const;

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

function failed(action: string, error: { code?: string; message?: string }): TrackerResult {
  logger.error(`Trackers: ${action} failed`, { code: error.code });
  return { ok: false, error: "Something went wrong on our side. Please try again." };
}

type Db = Awaited<ReturnType<typeof createClient>>;

const isLive = (item: { type: string; deleted_at: string | null }, type?: ItemType) =>
  !item.deleted_at && (!type || item.type === type);

/** The owner's live (not trashed) item, optionally of a given type. */
async function ownedItem(db: Db, userId: string, id: string, type?: ItemType) {
  const { data, error } = await db
    .from("items")
    .select("id, type, deleted_at")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data && isLive(data, type) ? data : null;
}

/** Applies a change to the item as it is now, and explains when it can't. */
async function change(
  action: string,
  db: Db,
  userId: string,
  id: string,
  decide: (current: CurrentItem) => { update: TablesUpdate<"items"> } | { refuse: TrackerResult },
): Promise<TrackerResult> {
  const result = await changeItem(db, userId, id, decide);
  if (result.status === "gone") return { ok: false, error: NOT_FOUND };
  if (result.status === "refused") return result.reason;
  if (result.status === "failed") return failed(action, result.error);
  viewerDataChanged();
  return { ok: true };
}

const GONE = { refuse: { ok: false as const, error: NOT_FOUND } };

const metadataOf = (item: CurrentItem) => ({ ...((item.metadata as Record<string, Json>) ?? {}) });

/**
 * Fields the person left as they were when the form opened. The item may have
 * changed since (its page was still being read, or it's open in another
 * window), so these keep what's stored now instead of what the form shows.
 */
const keptSchema = z.array(z.string().max(60)).max(60).catch([]);

/** Shared save for recipe, place and media edits. */
function saveEdit(
  db: Db,
  userId: string,
  id: string,
  allowed: (type: string) => boolean,
  values: { title: string; description: string | null; notes: string | null },
  details: Record<string, unknown>,
  keptFields: unknown,
  nextType?: ItemType,
): Promise<TrackerResult> {
  const kept = new Set(keptSchema.parse(keptFields));
  return change("save", db, userId, id, (current) => {
    if (!isLive(current) || !allowed(current.type)) return GONE;
    const type = nextType && !kept.has("type") ? nextType : (current.type as ItemType);
    const changingType = type !== current.type;
    const metadata = metadataOf(current);
    const locked = new Set(current.locked_fields ?? []);
    const title = kept.has("title") ? current.title : values.title;
    const description = kept.has("description") ? current.description : values.description;
    const update: TablesUpdate<"items"> = {
      title,
      description,
      notes: kept.has("notes") ? current.notes : values.notes,
    };
    if (title !== current.title) locked.add("title");
    if ((description ?? null) !== (current.description ?? null)) locked.add("description");

    if (changingType) {
      // A correction by the person: kept even if the page is read again.
      update.type = type;
      locked.add("type");
      // Seasons don't carry over to pages (and films can't be dropped).
      delete metadata.progress;
      if (current.status === "dropped" && !itemTypeMeta[type].status?.dropped) {
        update.status = "saved";
      }
    }
    const merged = mergeDetails(
      type,
      (metadata.details as Record<string, unknown>) ?? {},
      Object.fromEntries(Object.entries(details).filter(([key]) => !kept.has(key))),
    );
    if (changingType || merged.changed) {
      metadata.details = merged.details as Json;
      locked.add("details");
    }
    update.metadata = metadata;
    update.locked_fields = [...locked];
    return { update };
  });
}

export async function updateRecipe(
  id: string,
  input: RecipeEditInput,
  kept: string[] = [],
): Promise<TrackerResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const parsed = recipeEditSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }

  const db = await createClient();
  const { title, description, notes, ...details } = parsed.data;
  return saveEdit(
    db,
    user.id,
    parsedId.data,
    (type) => type === "recipe",
    { title, description, notes },
    details,
    kept,
  );
}

export async function updatePlace(
  id: string,
  input: PlaceEditInput,
  kept: string[] = [],
): Promise<TrackerResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const parsed = placeEditSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }

  const db = await createClient();
  const { title, description, notes, ...details } = parsed.data;
  return saveEdit(
    db,
    user.id,
    parsedId.data,
    (type) => type === "place",
    { title, description, notes },
    details,
    kept,
  );
}

const foundPlaceSchema = z.object({
  osm: z
    .string()
    .regex(/^[NWR]\d{1,15}$/)
    .nullable(),
  website: z.string().max(300).nullable(),
});

/** Closer than this, two places with one name are the same place. */
const SAME_PLACE_METERS = 150;
/** Usually it has just been read, for the preview; otherwise saving waits this long for it. */
const PHOTO_WAIT_MS = 1000;

/**
 * Adds a place without a link: one found by searching (`found` says where its
 * photo can be read), or whatever the person typed. What they say about it
 * (`take`) is saved with it, and shared only if they asked for that.
 */
export async function createPlace(
  input: PlaceEditInput,
  found: z.input<typeof foundPlaceSchema> | null = null,
  take: Take = NO_TAKE,
): Promise<
  | ({
      ok: true;
      id: string;
      existing: boolean;
      updated?: boolean;
      photoLater?: boolean;
    } & Partial<ShareResult>)
  | { ok: false; error: string; fieldErrors?: FieldErrors }
> {
  const user = await requireUser();
  const parsed = placeEditSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }

  const mine = takeSchema.safeParse(take);
  if (!mine.success) return { ok: false, error: mine.error.issues[0].message };
  if (!statusesFor("place").includes(mine.data.status)) {
    return { ok: false, error: "Choose whether you've been there." };
  }

  const { title, description, notes, ...fields } = parsed.data;
  const details = normalizeDetails("place", fields);
  const typed = Object.keys(details).length > 0;
  const db = await createClient();

  // Finding a place that's already saved leads to it, not to a second copy.
  const spot = placeCoordinates(details);
  if (found && spot) {
    const { data: saved } = await db
      .from("items")
      .select("id, metadata")
      .eq("user_id", user.id)
      .eq("type", "place")
      .eq("title", title)
      .is("deleted_at", null)
      .is("archived_at", null)
      .limit(20);
    const same = saved?.find((item) => {
      const { details: known } = (item.metadata ?? {}) as { details?: ItemDetails };
      const at = known && placeCoordinates(known);
      return at && distance(at, spot) < SAME_PLACE_METERS;
    });
    if (same) {
      const added = await addTake(db, user.id, same.id, "place", mine.data);
      if (!added.ok) return added;
      if (added.updated) viewerDataChanged();
      const shared = mine.data.share ? await shareItem(db, user.id, same.id) : null;
      return { ok: true, id: same.id, existing: true, updated: added.updated, ...shared };
    }
  }

  // Which photo it is gets worked out here again, not taken from the browser.
  const source = foundPlaceSchema.nullable().safeParse(found);
  const extras = source.success && source.data ? getExtras(source.data).catch(() => null) : null;
  const known = await Promise.race([
    Promise.resolve(extras).then((read) => ({ photo: read?.photo ?? null })),
    pause(PHOTO_WAIT_MS).then(() => null),
  ]);
  const cover = known?.photo && foundCoverFields(known.photo);

  // Private by default, like every save; Row Level Security sets the owner.
  const { data, error } = await db
    .from("items")
    .insert({
      type: "place",
      origin: "library",
      ...takeColumns(mine.data),
      title,
      description,
      notes,
      source: null,
      thumbnail_url: cover?.thumbnail_url,
      metadata: { ...(typed && { details }), ...(cover && { thumbnail: cover.thumbnail }) },
      locked_fields: typed ? ["type", "details"] : ["type"],
    })
    .select("id")
    .single();
  if (error) {
    failed("place create", error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
  const copyPhoto = async (db: Db) => {
    const photo = (await extras)?.photo;
    if (photo) await saveFoundCover(db, user.id, data.id, photo);
  };
  viewerDataChanged();
  if (!mine.data.share) {
    if (extras) after(async () => copyPhoto(await createClient()));
    return { ok: true, id: data.id, existing: false, photoLater: !known };
  }
  // The post shows the same photo, so that's copied meanwhile.
  const copying = extras && (known?.photo || !known) ? copyPhoto(db) : undefined;
  return {
    ok: true,
    id: data.id,
    existing: false,
    photoLater: !known,
    ...(await shareItem(db, user.id, data.id, copying)),
  };
}

/** Sets (or, with null, clears) a place's map location; nothing else changes. */
export async function setPlaceLocation(
  id: string,
  location: { lat: number; lng: number } | null,
): Promise<TrackerResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  if (
    location !== null &&
    !(
      typeof location?.lat === "number" &&
      typeof location?.lng === "number" &&
      Number.isFinite(location.lat) &&
      Number.isFinite(location.lng) &&
      Math.abs(location.lat) <= 90 &&
      Math.abs(location.lng) <= 180
    )
  ) {
    return { ok: false, error: "That isn't a location on the map." };
  }

  const db = await createClient();
  return change("location", db, user.id, parsedId.data, (current) => {
    if (!isLive(current, "place")) return GONE;
    const metadata = metadataOf(current);
    const details = { ...((metadata.details as Record<string, Json>) ?? {}) };
    if (location) {
      // About 1 m precision is plenty for a pin.
      details.latitude = String(Math.round(location.lat * 1e5) / 1e5);
      details.longitude = String(Math.round(location.lng * 1e5) / 1e5);
    } else {
      delete details.latitude;
      delete details.longitude;
    }
    metadata.details = details;
    const locked = new Set(current.locked_fields ?? []);
    locked.add("details");
    return { update: { metadata, locked_fields: [...locked] } };
  });
}

async function patch(
  action: string,
  id: string,
  update: TablesUpdate<"items">,
): Promise<TrackerResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { data, error } = await db
    .from("items")
    .update(update)
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .select("id");
  if (error) return failed(action, error);
  if (!data?.length) return { ok: false, error: NOT_FOUND };
  viewerDataChanged();
  return { ok: true };
}

/** 1 to 10, or null to clear. */
export async function setRating(id: string, rating: number | null): Promise<TrackerResult> {
  const parsed = ratingSchema.safeParse(rating);
  if (!parsed.success) return { ok: false, error: RATING_RANGE };
  return patch("rating", id, { rating: parsed.data });
}

/** What someone writes about a save for themselves; empty text takes it away. */
export async function setNotes(id: string, notes: string): Promise<TrackerResult> {
  const parsed = foundNotesSchema.safeParse(notes);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "That note can't be saved." };
  }
  return patch("notes", id, { notes: parsed.data });
}

/**
 * Want to watch / watched (films), want to try / cooked (recipes), want to
 * visit / visited (places); want to, in the middle of it, finished and dropped
 * (shows, books, games). The date is kept only while it's marked done.
 */
export async function setProgress(id: string, input: ProgressInput): Promise<TrackerResult> {
  const parsed = progressSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Choose a status." };
  }
  const { status, completedOn } = parsed.data;
  if (status === "dropped") {
    // Only types that can be dropped (shows, books, games).
    const user = await requireUser();
    const parsedId = itemIdSchema.safeParse(id);
    if (!parsedId.success) return { ok: false, error: NOT_FOUND };
    const db = await createClient();
    const current = await ownedItem(db, user.id, parsedId.data).catch(() => null);
    if (!current) return { ok: false, error: NOT_FOUND };
    if (!itemTypeMeta[current.type as ItemType]?.status?.dropped) {
      return { ok: false, error: "This kind of save can't be marked as dropped." };
    }
  }
  const update: TablesUpdate<"items"> = { status };
  if (status !== "completed") update.completed_on = null;
  else if (completedOn !== undefined) update.completed_on = completedOn;
  return patch("progress", id, update);
}

// -----------------------------------------------------------------------------
// Films, TV shows, books and games
// -----------------------------------------------------------------------------

/** Adds a film, show, book or game by hand (just a title; details come next). */
export async function createMediaItem(
  type: MediaType | "recipe",
  title: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireUser();
  if (type !== "recipe" && !isMediaType(type))
    return { ok: false, error: "Choose what you're adding." };
  const parsed = mediaTitleSchema.safeParse(title);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Add a title." };
  }
  const db = await createClient();
  // Private by default, like every save; Row Level Security sets the owner.
  const { data, error } = await db
    .from("items")
    .insert({
      type,
      origin: "library",
      title: parsed.data,
      source: null,
      metadata: {},
      locked_fields: ["type"],
    })
    .select("id")
    .single();
  if (error) {
    failed("media create", error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
  viewerDataChanged();
  return { ok: true, id: data.id };
}

/** Edit a film, show, book or game's details. Edited details are locked. */
export async function updateMedia(
  id: string,
  input: MediaEditInput,
  kept: string[] = [],
): Promise<TrackerResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const type = input?.type;
  if (!isMediaType(type)) return { ok: false, error: NOT_FOUND };
  const parsed = mediaEditSchemas[type].safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }

  const db = await createClient();
  // Films, shows, books and games can be switched between each other here.
  const { title, description, notes, ...rest } = parsed.data;
  const details: Record<string, unknown> = { ...rest };
  if ("platforms" in rest) {
    delete details.platforms;
    details.platform = rest.platforms.join(", ");
  }
  return saveEdit(
    db,
    user.id,
    parsedId.data,
    isMediaType,
    { title, description, notes },
    details,
    kept,
    type,
  );
}

/**
 * Season and episode (shows) or page / percentage (books). Starting to track
 * progress on something you only wanted to watch or read marks it as started.
 */
export async function setMediaProgress(
  id: string,
  input: MediaProgressInput,
): Promise<TrackerResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const parsed = mediaProgressSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check your progress.",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }

  const db = await createClient();
  const { season, episode, page, percent } = parsed.data;
  const refuse = (error: string, fieldErrors?: FieldErrors) => ({
    refuse: { ok: false as const, error, fieldErrors },
  });
  return change("media progress", db, user.id, parsedId.data, (current) => {
    if (!isLive(current)) return GONE;
    const type = current.type as ItemType;
    const metadata = metadataOf(current);
    const details = normalizeDetails(type, (metadata.details as Record<string, unknown>) ?? {});

    const progress: Record<string, number> = {};
    if (type === "tv_show") {
      if (page != null || percent != null) return GONE;
      const seasons = Number(details.seasons);
      if (season != null && seasons && season > seasons) {
        const message = `This show has ${seasons} season${seasons === 1 ? "" : "s"}.`;
        return refuse(message, { season: message });
      }
      if (season != null) progress.season = season;
      if (episode != null) progress.episode = episode;
    } else if (type === "book") {
      if (season != null || episode != null) return GONE;
      const pages = Number(details.pages);
      if (page != null && pages && page > pages) {
        const message = `This book has ${pages} pages.`;
        return refuse(message, { page: message });
      }
      if (page != null) progress.page = page;
      if (percent != null) progress.percent = percent;
    } else {
      return refuse("Progress is tracked for TV shows and books.");
    }

    const started = Object.keys(progress).length > 0;
    if (started) metadata.progress = progress;
    else delete metadata.progress;
    const update: TablesUpdate<"items"> = { metadata };
    if (current.status === "saved" && started) update.status = "in_progress";
    return { update };
  });
}

// -----------------------------------------------------------------------------
// Cover photo
// -----------------------------------------------------------------------------

const coverName = /^cover-[a-f0-9-]{36}\.(webp|jpg|png)$/;

/** A fresh path in the item's own folder for the browser to upload a cover to. */
export async function newItemCoverPath(
  id: string,
  ext: "webp" | "jpg" | "png",
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success || !["webp", "jpg", "png"].includes(ext)) {
    return { ok: false, error: NOT_FOUND };
  }
  const db = await createClient();
  const current = await ownedItem(db, user.id, parsedId.data).catch(() => null);
  if (!current) return { ok: false, error: NOT_FOUND };
  return { ok: true, path: `${user.id}/${current.id}/cover-${randomUUID()}.${ext}` };
}

/**
 * Uses an uploaded image as the item's cover. The file is checked (type,
 * size, and that it sits in this item's own folder) before it replaces the
 * previous preview; automatic processing never replaces a cover.
 */
export async function setItemCover(
  id: string,
  path: string,
  size: { width: number; height: number } | null,
): Promise<TrackerResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const bucket = db.storage.from(ITEM_ASSETS_BUCKET);

  const current = await ownedItem(db, user.id, parsedId.data).catch(() => null);
  if (!current) return { ok: false, error: NOT_FOUND };
  const folder = `${user.id}/${current.id}/`;
  const name = typeof path === "string" && path.startsWith(folder) ? path.slice(folder.length) : "";
  if (!coverName.test(name)) return { ok: false, error: "That image couldn't be used." };

  const { data: file, error: downloadError } = await bucket.download(path);
  const bytes = file ? new Uint8Array(await file.arrayBuffer()) : null;
  const mime = bytes ? sniffMime(bytes.subarray(0, 32)) : null;
  if (
    downloadError ||
    !bytes ||
    bytes.length > COVER_MAX_BYTES ||
    !mime ||
    !(COVER_TYPES as readonly string[]).includes(mime)
  ) {
    await bucket.remove([path]);
    return { ok: false, error: "Cover photos must be a JPEG, PNG or WebP image under 8 MB." };
  }

  const width = size && Number.isInteger(size.width) && size.width > 0 ? size.width : null;
  const height = size && Number.isInteger(size.height) && size.height > 0 ? size.height : null;

  const { data: previous } = await db
    .from("item_assets")
    .select("id, storage_path")
    .eq("item_id", current.id)
    .eq("user_id", user.id)
    .eq("kind", "thumbnail");

  const { error: insertError } = await db.from("item_assets").insert({
    item_id: current.id,
    kind: "thumbnail",
    storage_path: path,
    mime_type: mime,
    byte_size: bytes.length,
    width: width && width <= 20000 ? width : null,
    height: height && height <= 20000 ? height : null,
  });
  if (insertError) {
    await bucket.remove([path]);
    return failed("cover", insertError);
  }

  if (previous?.length) {
    await db
      .from("item_assets")
      .delete()
      .in(
        "id",
        previous.map((asset) => asset.id),
      )
      .eq("user_id", user.id);
    await bucket.remove(previous.map((asset) => asset.storage_path));
  }

  // Locked either way, so automatic processing never puts another one there.
  return change("cover", db, user.id, current.id, (item) => {
    const metadata = metadataOf(item);
    if (width && height) metadata.thumbnail = { width, height };
    else delete metadata.thumbnail;
    return {
      update: { metadata, locked_fields: [...new Set([...(item.locked_fields ?? []), "cover"])] },
    };
  });
}
