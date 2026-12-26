import "server-only";
import { after } from "next/server";
import { normalizeDetails } from "@/features/library/details";
import { isMediaType } from "@/features/library/tracker-schema";
import { logger } from "@/lib/logger";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { aboutKey } from "./address";
import { readAbout } from "./read";
import { checkAbout, readKnownAbout } from "./stored";
import type { About } from "./types";

type Db = Awaited<ReturnType<typeof createClient>>;

/**
 * What's publicly known about one of someone's films, shows, books or games:
 * what was kept with it, or else what the sources say, which is kept from then
 * on. Null when it isn't theirs or isn't something of this kind. Throws when a
 * source fails.
 */
export async function aboutItem(
  db: Db,
  userId: string,
  itemId: string,
  { again = false } = {},
): Promise<About | null> {
  const [{ data: item }, { data: notes }] = await Promise.all([
    db
      .from("items")
      .select("type, title, canonical_url, original_url, metadata")
      .eq("id", itemId)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .maybeSingle(),
    db.from("item_notes").select("about").eq("item_id", itemId).eq("user_id", userId).maybeSingle(),
  ]);
  if (!item || !isMediaType(item.type)) return null;
  const { details } = (item.metadata ?? {}) as { details?: Record<string, unknown> };
  const work = {
    type: item.type,
    title: item.title,
    url: item.canonical_url ?? item.original_url,
    details: normalizeDetails(item.type, details ?? {}),
  };
  const key = aboutKey(work);
  const known = readKnownAbout(notes?.about);
  if (!again && known?.key === key && !known.old) return known.about;

  const about = checkAbout(await readAbout(work, again));
  const values = { about: { key, at: new Date().toISOString(), about } as unknown as Json };
  const { data: kept, error } = await db
    .from("item_notes")
    .update(values)
    .eq("item_id", itemId)
    .select("item_id");
  const saved = kept?.length
    ? null
    : await db.from("item_notes").insert({ item_id: itemId, ...values });
  // Two pages asked at once, and the other one kept it.
  const problem = error ?? (saved?.error?.code === "23505" ? null : saved?.error);
  if (problem) logger.warn("About: keeping it failed", { code: problem.code });
  return about;
}

/**
 * The same once the answer has been sent, for something that was just saved or
 * is to be read again. A problem is only noted.
 */
export function keepAboutLater(userId: string, itemId: string, { again = false } = {}) {
  after(async () => {
    try {
      await aboutItem(await createClient(), userId, itemId, { again });
    } catch (error) {
      logger.info("About: not found out yet", {
        message: error instanceof Error ? error.message : "unknown",
      });
    }
  });
}
