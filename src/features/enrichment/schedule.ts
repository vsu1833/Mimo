import "server-only";
import { after } from "next/server";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";
import { processItem } from "./pipeline";

type Db = Awaited<ReturnType<typeof createClient>>;

/** How many of those that had to wait are read after something new. */
const CATCH_UP = 3;

/**
 * Runs enrichment after the response has been sent, so saving never waits
 * for it. Must be called from a Server Action or Route Handler (the user's
 * session cookies are read inside the callback). `after` is best-effort: if
 * the server stops mid-way, the item stays "processing" until the claim goes
 * stale, then it's picked up again (see `stillWaiting`).
 */
export function scheduleEnrichment(
  userId: string,
  itemIds: string[],
  options: { force?: boolean } = {},
) {
  if (!itemIds.length) return;
  after(async () => {
    try {
      const db = await createClient();
      for (const id of itemIds) {
        await processItem(db, userId, id, options);
      }
      for (const id of await takeWaiting(db, userId)) {
        await processItem(db, userId, id, { force: true });
      }
    } catch (error) {
      logger.error("Enrichment: background run failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

/**
 * Saves whose notes couldn't be made because the AI service was overloaded or
 * had reached its limit for the day, once there's room again. They're marked as
 * waiting to be read, so none is forgotten if the server stops meanwhile.
 */
export async function takeWaiting(db: Db, userId: string): Promise<string[]> {
  const { data } = await db
    .from("items")
    .select("id")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .in("metadata->enrichment->>ai", ["waiting", "busy"])
    .lte("metadata->enrichment->>ai_from", new Date().toISOString())
    .in("enrichment_status", ["ready", "partial"])
    .order("created_at", { ascending: false })
    .limit(CATCH_UP);
  if (!data?.length) return [];
  const { data: taken } = await db
    .from("items")
    .update({ enrichment_status: "pending" })
    .in(
      "id",
      data.map(({ id }) => id),
    )
    .eq("user_id", userId)
    .in("enrichment_status", ["ready", "partial"])
    .select("id");
  return (taken ?? []).map(({ id }) => id);
}
