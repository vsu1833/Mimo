"use server";

import { redirect } from "next/navigation";
import { fieldErrorsFrom, type FieldErrors } from "@/features/auth/schemas";
import { LOGIN_PATH } from "@/features/auth/routes";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";
import { mergeDetails } from "./details";
import { itemTypeMeta, type ItemStatus, type ItemType } from "./item-types";
import { changeItem } from "./item-write";
import { cleanText, itemIdSchema, itemUpdateSchema, type QuickNoteInput } from "./schema";
import { saveNote } from "./save-actions";
import { ITEM_ASSETS_BUCKET } from "./storage";
import { PUBLICATION_MEDIA_BUCKET } from "@/features/publishing/storage";

/**
 * Library Server Actions. Each one re-verifies the session, validates its
 * input, and writes through the user's own Supabase client with an explicit
 * owner filter, so Row Level Security and the app enforce the same rule.
 * After a successful write, `viewerDataChanged()` re-renders the current page with
 * fresh data, replacing any optimistic state on the client.
 */

export type LibraryActionResult = { ok: true } | { ok: false; error: string };

export type ItemFormState =
  | { status: "idle" }
  | { status: "error"; message?: string; fieldErrors?: FieldErrors }
  | { status: "success" };

const NOT_FOUND = "That item no longer exists. It may have been deleted in another window.";

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

function failed(action: string, error: { code?: string; message?: string }) {
  logger.error(`Library: ${action} failed`, { code: error.code });
  return { ok: false as const, error: "Something went wrong on our side. Please try again." };
}

// -----------------------------------------------------------------------------
// Quick Note
// -----------------------------------------------------------------------------

export async function createQuickNote(input: QuickNoteInput): Promise<LibraryActionResult> {
  // Same validation and storage as Save Anything's Note and Quote.
  const result = await saveNote(
    { mode: input.mode, text: input.text, attribution: input.attribution },
    "quick-note",
  );
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

// -----------------------------------------------------------------------------
// Editing
// -----------------------------------------------------------------------------

export async function updateItem(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const user = await requireUser();
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };

  const id = itemIdSchema.safeParse(text("id"));
  if (!id.success) return { status: "error", message: NOT_FOUND };

  const parsed = itemUpdateSchema.safeParse({
    type: text("type"),
    title: text("title"),
    description: text("description"),
    notes: text("notes"),
    status: text("status") || undefined,
    attribution: text("attribution"),
    sourceTitle: text("sourceTitle"),
    summary: formData.has("summary") ? text("summary") : undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }

  // Fields the person left as they were when the form opened. The item may have
  // changed since then (its page was still being read, or it's open in another
  // window), so these keep what's stored now instead of what the form shows.
  const kept = new Set(formData.getAll("kept").filter((v): v is string => typeof v === "string"));
  // Type-specific details (ingredients, address, …), one list entry per line.
  const details: Record<string, string> = {};
  for (const [name, value] of formData.entries()) {
    if (name.startsWith("detail:") && typeof value === "string" && !kept.has(name)) {
      details[name.slice(7)] = cleanText(value);
    }
  }

  const values = parsed.data;
  const supabase = await createClient();
  const result = await changeItem(supabase, user.id, id.data, (current) => {
    if (current.deleted_at) {
      return { refuse: "Restore this item from Trash before editing it." };
    }
    const type = kept.has("type") ? (current.type as ItemType) : values.type;
    const wanted = kept.has("status") ? (current.status as ItemStatus) : values.status;
    // "Dropped" only exists for shows, books and games; anything else falls back.
    const status = wanted === "dropped" && !itemTypeMeta[type].status?.dropped ? "saved" : wanted;
    const title = kept.has("title") ? current.title : values.title;
    const description = kept.has("description") ? current.description : values.description;
    const update: TablesUpdate<"items"> = {
      type,
      title,
      description,
      notes: kept.has("notes") ? current.notes : values.notes,
      status,
    };
    // The date belongs to being finished, as everywhere else.
    if (status !== "completed") update.completed_on = null;

    const metadata = { ...((current.metadata as Record<string, Json>) ?? {}) };
    const locked = new Set(current.locked_fields ?? []);
    // What the person changes is theirs: automatic processing won't touch it again.
    if (type !== current.type) {
      locked.add("type");
      // Seasons don't carry over to pages.
      delete metadata.progress;
    }
    if (title !== current.title) locked.add("title");
    if ((description ?? null) !== (current.description ?? null)) locked.add("description");

    const merged = mergeDetails(type, (metadata.details as Record<string, unknown>) ?? {}, details);
    if (merged.changed) {
      metadata.details = merged.details as Json;
      locked.add("details");
    }

    if (values.summary !== undefined && !kept.has("summary")) {
      const insights = { ...((metadata.insights as Record<string, Json>) ?? {}) };
      const previous = typeof insights.summary === "string" ? insights.summary : null;
      if ((values.summary ?? null) !== previous) {
        if (values.summary) {
          insights.summary = values.summary;
          insights.summary_source = "user";
        } else {
          delete insights.summary;
          delete insights.summary_source;
        }
        metadata.insights = insights;
      }
    }

    // Quote details live in metadata; keep any other extracted fields as they are.
    if (type === "quote") {
      if (!kept.has("attribution")) {
        if (values.attribution) metadata.attribution = values.attribution;
        else delete metadata.attribution;
      }
      if (!kept.has("sourceTitle")) {
        if (values.sourceTitle) metadata.source_title = values.sourceTitle;
        else delete metadata.source_title;
      }
    }
    update.locked_fields = [...locked];
    update.metadata = metadata;
    return { update };
  });
  if (result.status === "gone") return { status: "error", message: NOT_FOUND };
  if (result.status === "refused") return { status: "error", message: result.reason };
  if (result.status === "failed") {
    return { status: "error", message: failed("update", result.error).error };
  }

  viewerDataChanged();
  return { status: "success" };
}

// -----------------------------------------------------------------------------
// Favorite, archive, trash
// -----------------------------------------------------------------------------

async function patchItem(
  action: string,
  id: string,
  patch: TablesUpdate<"items">,
  only?: "trashed" | "not-trashed",
): Promise<LibraryActionResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };

  const supabase = await createClient();
  let query = supabase.from("items").update(patch).eq("id", parsedId.data).eq("user_id", user.id);
  if (only === "trashed") query = query.not("deleted_at", "is", null);
  if (only === "not-trashed") query = query.is("deleted_at", null);

  const { data, error } = await query.select("id");
  if (error) return failed(action, error);
  if (!data?.length) return { ok: false, error: NOT_FOUND };

  viewerDataChanged();
  return { ok: true };
}

export async function setFavorite(id: string, favorite: boolean) {
  return patchItem("favorite", id, { is_favorite: favorite === true }, "not-trashed");
}

export async function setArchived(id: string, archived: boolean) {
  return patchItem(
    "archive",
    id,
    { archived_at: archived === true ? new Date().toISOString() : null },
    "not-trashed",
  );
}

export async function moveToTrash(id: string) {
  return patchItem("trash", id, { deleted_at: new Date().toISOString() }, "not-trashed");
}

export async function restoreFromTrash(id: string) {
  return patchItem("restore", id, { deleted_at: null }, "trashed");
}

// -----------------------------------------------------------------------------
// Permanent deletion (only from Trash)
// -----------------------------------------------------------------------------

type Db = Awaited<ReturnType<typeof createClient>>;

/** Items per request, so neither the address nor the answer gets too long. */
const DELETE_BATCH = 100;

/**
 * Deletes items that are (still) in Trash, then the files of exactly those.
 * In that order: an item restored in another window at the same moment keeps
 * its files, and if a file can't be removed the item is gone regardless.
 * Pictures of what was only in a public collection go too (the database deletes
 * the rest of it); a post in Community stays, as it says when deleting.
 */
async function deleteTrashed(db: Db, userId: string, ids: string[]) {
  const [{ data: assets, error: readError }, { data: picks, error: picksError }] =
    await Promise.all([
      db
        .from("item_assets")
        .select("item_id, storage_path")
        .eq("user_id", userId)
        .in("item_id", ids),
      db
        .from("publications")
        .select("item_id, publication_media(storage_path)")
        .eq("user_id", userId)
        .eq("status", "in_collection")
        .is("published_at", null)
        .in("item_id", ids),
    ]);
  if (readError || picksError) return { error: readError ?? picksError, deleted: 0 };
  const { data: deleted, error } = await db
    .from("items")
    .delete()
    .in("id", ids)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id");
  if (error) return { error, deleted: 0 };

  const gone = new Set(deleted.map((item) => item.id));
  const remove = async (bucket: string, paths: string[]) => {
    if (!paths.length) return;
    const { error: fileError } = await db.storage.from(bucket).remove(paths);
    if (fileError) {
      logger.error("Library: removing files failed", {
        files: paths.length,
        message: fileError.message,
      });
    }
  };
  await Promise.all([
    remove(
      ITEM_ASSETS_BUCKET,
      assets.flatMap((asset) => (gone.has(asset.item_id) ? asset.storage_path : [])),
    ),
    remove(
      PUBLICATION_MEDIA_BUCKET,
      picks.flatMap((pick) =>
        gone.has(pick.item_id ?? "")
          ? pick.publication_media.map((media) => media.storage_path)
          : [],
      ),
    ),
  ]);
  return { error: null, deleted: gone.size };
}

export async function deleteForever(id: string): Promise<LibraryActionResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };

  const { error, deleted } = await deleteTrashed(await createClient(), user.id, [parsedId.data]);
  if (error) return failed("delete", error);
  if (!deleted) return { ok: false, error: NOT_FOUND };

  viewerDataChanged();
  return { ok: true };
}

export async function emptyTrash(): Promise<LibraryActionResult> {
  const user = await requireUser();
  const supabase = await createClient();
  // What's in Trash now; anything moved there while this runs stays.
  const before = new Date().toISOString();

  for (;;) {
    const { data: trashed, error: readError } = await supabase
      .from("items")
      .select("id")
      .eq("user_id", user.id)
      .lte("deleted_at", before)
      .order("deleted_at")
      .limit(DELETE_BATCH);
    if (readError) return failed("empty trash", readError);
    if (!trashed.length) break;
    const { error, deleted } = await deleteTrashed(
      supabase,
      user.id,
      trashed.map((item) => item.id),
    );
    if (error) return failed("empty trash", error);
    // Everything in this batch was restored meanwhile.
    if (!deleted) break;
  }

  viewerDataChanged();
  return { ok: true };
}
