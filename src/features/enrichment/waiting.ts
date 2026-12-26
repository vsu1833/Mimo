import "server-only";
import { createClient } from "@/lib/supabase/server";
import { STALE_AFTER_MS } from "./pipeline";
import { scheduleEnrichment } from "./schedule";

/** A save that has waited longer than this wasn't picked up when it was made. */
const OVERDUE_MS = 15_000;
/** How many of those are picked up at a time. */
const AT_ONCE = 3;

/**
 * Which of the user's saves are waiting to be read, or being read right now,
 * and of which of those there's something new to show already: their page has
 * been read, and only the notes are still being made. Ones that were left behind (made before reading existed, or interrupted when
 * the server stopped) are started again. Claiming a save is atomic, so none is
 * ever read twice at once.
 */
export async function stillWaiting(
  userId: string,
  ids: string[],
): Promise<{ waiting: string[]; read: string[] }> {
  const db = await createClient();
  const { data, error } = await db
    .from("items")
    .select(
      "id, enrichment_status, enrichment_started_at, updated_at, ai:metadata->enrichment->>ai",
    )
    .eq("user_id", userId)
    .in("id", ids)
    .in("enrichment_status", ["pending", "processing"])
    .is("deleted_at", null);
  if (error) throw new Error(error.message);

  const since = (time: string | null) => Date.now() - (time ? Date.parse(time) : 0);
  const overdue = (data ?? []).filter((row) =>
    row.enrichment_status === "pending"
      ? since(row.updated_at) > OVERDUE_MS
      : since(row.enrichment_started_at) > STALE_AFTER_MS,
  );
  scheduleEnrichment(
    userId,
    overdue.slice(0, AT_ONCE).map((row) => row.id),
  );
  const waiting = data ?? [];
  return {
    waiting: waiting.map(({ id }) => id),
    read: waiting
      .filter((row) => row.enrichment_status === "processing" && row.ai === "making")
      .map(({ id }) => id),
  };
}
