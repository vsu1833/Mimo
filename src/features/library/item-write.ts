import "server-only";
import type { Tables, TablesUpdate } from "@/lib/supabase/database.types";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

const COLUMNS =
  "id, type, title, description, original_url, notes, status, completed_on, metadata, locked_fields, deleted_at, updated_at, enrichment_status, enrichment_attempts";

export type CurrentItem = Pick<
  Tables<"items">,
  | "id"
  | "type"
  | "title"
  | "description"
  | "original_url"
  | "notes"
  | "status"
  | "completed_on"
  | "metadata"
  | "locked_fields"
  | "deleted_at"
  | "updated_at"
  | "enrichment_status"
  | "enrichment_attempts"
>;

export type ItemWrite<R> =
  | { status: "saved"; before: CurrentItem }
  /** Not theirs, or it no longer exists. */
  | { status: "gone" }
  | { status: "refused"; reason: R }
  | { status: "failed"; error: { code?: string; message?: string } };

const ATTEMPTS = 6;

/**
 * Changes an item based on what it says right now. An item is written from
 * several places at once (edits in two windows, background processing,
 * progress), and much of it is one JSON column, so writing back something
 * read a moment earlier would undo whatever happened in between. Here the
 * write only goes through if nothing did; otherwise `decide` is asked again
 * with the newer version.
 */
export async function changeItem<R = never>(
  db: Db,
  userId: string,
  id: string,
  decide: (current: CurrentItem) => { update: TablesUpdate<"items"> } | { refuse: R },
): Promise<ItemWrite<R>> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const { data: current, error: readError } = await db
      .from("items")
      .select(COLUMNS)
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (readError) return { status: "failed", error: readError };
    if (!current) return { status: "gone" };

    const decision = decide(current);
    if ("refuse" in decision) return { status: "refused", reason: decision.refuse };

    const { data, error } = await db
      .from("items")
      .update(decision.update)
      .eq("id", id)
      .eq("user_id", userId)
      // Every write moves this on, so it says whether anything has changed.
      .eq("updated_at", current.updated_at)
      .select("id");
    if (error) return { status: "failed", error };
    if (data.length) return { status: "saved", before: current };
  }
  return { status: "failed", error: { code: "busy", message: "Kept changing while saving" } };
}
