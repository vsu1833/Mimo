"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LOGIN_PATH } from "@/features/auth/routes";
import { isTopicKey } from "@/features/discovery/filters";
import type { GuideSource } from "@/features/guides/types";
import {
  checkUploadedCover,
  COVER_EXTENSIONS,
  removeCovers,
  type CoverExtension,
} from "@/features/library/cover-upload";
import { getSessionUser } from "@/features/profile/data";
import { moderationRefusal } from "@/features/safety/types";
import { logger } from "@/lib/logger";
import { pageStart } from "@/lib/paging";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { MAP_CATEGORIES } from "./categories";
import {
  getOwnMap,
  listMaps,
  listPlaceSources,
  listProfileMaps,
  listSavedMaps,
  searchPlaces,
  type MapPage,
  type PlacesPage,
} from "./data";
import { MAP_SORTS, type MapFilters, type MapSort } from "./filters";
import {
  mapIdSchema,
  newMapSchema,
  saveMapSchema,
  type NewMapInput,
  type SaveMapInput,
} from "./schema";
import { MAP_COVERS_BUCKET } from "./storage";
import type { Locations, MapStatus, OwnMap, SavedMap } from "./types";

/**
 * Creating, editing, publishing and saving Community Maps. Every action checks
 * the session, validates its input and only touches the signed-in person's
 * rows; the database checks again. Nothing here changes a saved place, a
 * recommendation, or who may see where a place is.
 */

type Failure = { ok: false; error: string };
export type MapResult = { ok: true } | Failure;
export type SaveMapResult = { ok: true; map: OwnMap } | (Failure & { conflict?: boolean });

const GENERIC_ERROR = "Something went wrong on our side. Please try again.";
const NOT_FOUND = "That map no longer exists. It may have been deleted in another window.";

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

function failed(action: string, error: { code?: string; hint?: string | null }): Failure {
  const refused = moderationRefusal(error);
  if (refused) return { ok: false as const, error: refused };
  logger.error(`Maps: ${action} failed`, { code: error.code });
  return { ok: false, error: GENERIC_ERROR };
}

function firstIssue(error: z.ZodError) {
  return error.issues[0]?.message ?? "Check what you entered.";
}

/** Starts a map: a draft, empty, that only its owner can see. */
export async function createMap(input: NewMapInput): Promise<{ ok: true; id: string } | Failure> {
  await requireUser();
  const parsed = newMapSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const db = await createClient();
  const { data, error } = await db.from("community_maps").insert(parsed.data).select("id").single();
  if (error) return failed("creating", error);
  viewerDataChanged();
  return { ok: true, id: data.id };
}

/** Saves the details, groups, places, notes and order together. */
export async function saveMap(id: string, input: SaveMapInput): Promise<SaveMapResult> {
  await requireUser();
  const parsedId = mapIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const parsed = saveMapSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const values = parsed.data;

  const db = await createClient();
  const { error } = await db.rpc("save_map", {
    p_map_id: parsedId.data,
    p_revision: values.revision,
    p_title: values.title,
    p_description: values.description ?? "",
    p_category: values.category,
    p_destination: values.destination ?? "",
    p_groups: values.sections,
    p_entries: values.entries.map((entry) => ({
      id: entry.id,
      publication_id: entry.publicationId,
      group_id: entry.sectionId,
      note: entry.note,
    })),
  });
  if (error) {
    if (error.code === "PT409") {
      return {
        ok: false,
        conflict: true,
        error: "This map was changed in another window. Reload to get the latest version.",
      };
    }
    if (error.code === "P0002") {
      return {
        ok: false,
        error:
          error.hint === "unavailable"
            ? "One of the places you added isn't shared publicly any more. Remove it and save again."
            : NOT_FOUND,
      };
    }
    return failed("saving", error);
  }
  const map = await getOwnMap(parsedId.data);
  if (!map) return { ok: false, error: NOT_FOUND };
  viewerDataChanged();
  return { ok: true, map };
}

/** Publish, or unpublish (gone from public view at once; the draft is kept). */
export async function setMapStatus(id: string, status: MapStatus): Promise<MapResult> {
  const user = await requireUser();
  const parsedId = mapIdSchema.safeParse(id);
  if (!parsedId.success || (status !== "published" && status !== "unpublished")) {
    return { ok: false, error: NOT_FOUND };
  }
  const db = await createClient();
  const { data, error } = await db
    .from("community_maps")
    .update({ status })
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .select("id");
  if (error) {
    // Raised by the database with a reason written for the owner.
    if (error.code === "23514" && (error.hint === "profile" || error.hint === "empty")) {
      return { ok: false, error: error.message };
    }
    return failed("changing visibility", error);
  }
  if (!data?.length) return { ok: false, error: NOT_FOUND };
  viewerDataChanged();
  return { ok: true };
}

/** Deletes a map and its groups. The places, saved or shared, all stay. */
export async function deleteMap(id: string): Promise<MapResult> {
  const user = await requireUser();
  const parsedId = mapIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { data, error } = await db
    .from("community_maps")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .select("id");
  if (error) return failed("deleting", error);
  if (!data?.length) return { ok: false, error: NOT_FOUND };
  await removeCovers(db, MAP_COVERS_BUCKET, `${user.id}/${parsedId.data}`);
  viewerDataChanged();
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Cover
// -----------------------------------------------------------------------------

type Db = Awaited<ReturnType<typeof createClient>>;

async function ownsMap(db: Db, userId: string, id: string) {
  const { data } = await db
    .from("community_maps")
    .select("id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data);
}

/** A fresh path in the map's folder for the browser to upload a cover to. */
export async function newMapCoverPath(
  id: string,
  ext: CoverExtension,
): Promise<{ ok: true; path: string } | Failure> {
  const user = await requireUser();
  const parsedId = mapIdSchema.safeParse(id);
  if (!parsedId.success || !COVER_EXTENSIONS.includes(ext)) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  if (!(await ownsMap(db, user.id, parsedId.data))) return { ok: false, error: NOT_FOUND };
  return { ok: true, path: `${user.id}/${parsedId.data}/${randomUUID()}.${ext}` };
}

/** Sets the cover: an upload, the image of one of its places, or automatic. */
export async function setMapCover(
  id: string,
  cover:
    | { kind: "upload"; path: string }
    | { kind: "recommendation"; publicationId: string }
    | { kind: "auto" },
): Promise<SaveMapResult> {
  const user = await requireUser();
  const parsedId = mapIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  if (!(await ownsMap(db, user.id, parsedId.data))) return { ok: false, error: NOT_FOUND };

  const folder = `${user.id}/${parsedId.data}`;
  const values = {
    cover_path: null as string | null,
    cover_mime: null as string | null,
    cover_width: null as number | null,
    cover_height: null as number | null,
    cover_publication_id: null as string | null,
  };
  if (cover?.kind === "upload") {
    const checked = await checkUploadedCover(db, MAP_COVERS_BUCKET, folder, cover.path);
    if (!checked.ok) return checked;
    Object.assign(values, checked.cover);
  } else if (cover?.kind === "recommendation") {
    const publicationId = mapIdSchema.safeParse(cover.publicationId);
    if (!publicationId.success) return { ok: false, error: "That image couldn't be used." };
    values.cover_publication_id = publicationId.data;
  } else if (cover?.kind !== "auto") {
    return { ok: false, error: "That image couldn't be used." };
  }

  const { error } = await db
    .from("community_maps")
    .update(values)
    .eq("id", parsedId.data)
    .eq("user_id", user.id);
  if (error) {
    if (error.code === "22023") {
      return { ok: false, error: "Save your changes first, then choose a cover from them." };
    }
    return failed("changing the cover", error);
  }
  await removeCovers(db, MAP_COVERS_BUCKET, folder, values.cover_path ?? undefined);
  const map = await getOwnMap(parsedId.data);
  if (!map) return { ok: false, error: NOT_FOUND };
  viewerDataChanged();
  return { ok: true, map };
}

// -----------------------------------------------------------------------------
// Saving for later
// -----------------------------------------------------------------------------

/** Saves or unsaves a public map for the signed-in person. */
export async function setMapSaved(
  id: string,
  saved: boolean,
): Promise<{ ok: true; saved: boolean; at: number } | (Failure & { signIn?: boolean })> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Log in to save maps.", signIn: true };
  const parsedId = mapIdSchema.safeParse(id);
  if (!parsedId.success || typeof saved !== "boolean") return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { data, error } = await db.rpc("set_map_saved", {
    p_map_id: parsedId.data,
    p_saved: saved,
  });
  if (error) {
    if (error.code === "P0002") return { ok: false, error: "That map isn't shared any more." };
    return failed("saving for later", error);
  }
  return { ok: true, saved: Boolean(data), at: Date.now() };
}

const offsetSchema = z.number().int().min(0).max(10000);

export async function loadSavedMaps(
  offset: number,
): Promise<{ ok: true; saved: SavedMap[]; hasMore: boolean; nextOffset: number } | Failure> {
  await requireUser();
  const parsed = offsetSchema.safeParse(offset);
  if (!parsed.success) return { ok: false, error: GENERIC_ERROR };
  try {
    return { ok: true, ...(await listSavedMaps(pageStart(parsed.data))) };
  } catch {
    return failed("loading saved maps", {});
  }
}

// -----------------------------------------------------------------------------
// Lists
// -----------------------------------------------------------------------------

const searchSchema = z.object({
  query: z.string().max(200),
  mine: z.boolean(),
  offset: offsetSchema,
});

/** Published places to add to a map. */
export async function findPlaces(input: {
  query: string;
  mine: boolean;
  offset: number;
}): Promise<({ ok: true } & PlacesPage) | Failure> {
  await requireUser();
  const parsed = searchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Try a shorter search." };
  try {
    return {
      ok: true,
      ...(await searchPlaces({ ...parsed.data, offset: pageStart(parsed.data.offset) })),
    };
  } catch {
    return failed("searching places", {});
  }
}

/** The owner's saved places, and whether each can go on a map yet. */
export async function loadPlaceSources(): Promise<
  { ok: true; saves: GuideSource[]; locations: Locations } | Failure
> {
  await requireUser();
  try {
    return { ok: true, ...(await listPlaceSources()) };
  } catch {
    return failed("loading saved places", {});
  }
}

const listSchema = z
  .object({
    sort: z.enum(MAP_SORTS),
    filters: z
      .object({
        category: z.enum(MAP_CATEGORIES).nullable(),
        destination: z.string().refine(isTopicKey).nullable(),
        following: z.boolean(),
      })
      .strict(),
    offset: offsetSchema,
    asOf: z.iso.datetime({ offset: true }),
  })
  .strict();

/** The next page of published maps. Public: works signed out. */
export async function loadMaps(input: {
  sort: MapSort;
  filters: MapFilters;
  offset: number;
  asOf: string;
}): Promise<({ ok: true } & MapPage) | Failure> {
  const parsed = listSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those filters aren't valid." };
  const { sort, filters, offset, asOf } = parsed.data;
  try {
    return { ok: true, ...(await listMaps(sort, filters, { offset: pageStart(offset), asOf })) };
  } catch {
    return failed("loading maps", {});
  }
}

/** The next page of someone's published maps. Public: works signed out. */
export async function loadProfileMaps(input: {
  username: string;
  offset: number;
}): Promise<({ ok: true } & MapPage) | Failure> {
  const parsed = z
    .object({ username: z.string().regex(/^[a-z0-9_]{3,30}$/), offset: offsetSchema })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those maps couldn't be loaded." };
  try {
    const { username, offset } = parsed.data;
    return { ok: true, ...(await listProfileMaps(username, pageStart(offset))) };
  } catch {
    return failed("loading maps", {});
  }
}
