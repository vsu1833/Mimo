import "server-only";
import { scheduleEnrichment } from "@/features/enrichment/schedule";
import type { TablesInsert } from "@/lib/supabase/database.types";
import type { createClient } from "@/lib/supabase/server";
import type { ItemType } from "./item-types";
import { canonicalizeUrl, describeLink } from "./links";

/**
 * How a link gets into someone's saves, wherever it comes from: pasted into
 * the app, kept from a post, or handed over by another app. There's one way,
 * so each of them gets the same checks, the same reading of the page
 * afterwards and the same privacy.
 */

type Db = Awaited<ReturnType<typeof createClient>>;

/** Something that was saved before. */
export interface SavedBefore {
  id: string;
  type: ItemType;
  title: string;
  createdAt: string;
  archived: boolean;
}

/** Their own save of this link, if there is one. Throws what the database says. */
export async function savedBefore(db: Db, userId: string, url: string) {
  const { data, error } = await db
    .from("items")
    .select("id, type, title, created_at, archived_at")
    .eq("user_id", userId)
    .eq("canonical_url", canonicalizeUrl(url))
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data
    ? ({
        id: data.id,
        type: data.type as ItemType,
        title: data.title,
        createdAt: data.created_at,
        archived: Boolean(data.archived_at),
      } satisfies SavedBefore)
    : null;
}

/**
 * Saves a link, for its owner only. Its page is read after the answer has been
 * sent: what's known by now is enough to save it.
 */
export async function captureLink(
  db: Db,
  userId: string,
  link: Pick<TablesInsert<"items">, "title" | "description" | "notes" | "locked_fields"> & {
    url: string;
    type: ItemType;
  },
) {
  const { url, ...fields } = link;
  const canonical = canonicalizeUrl(url);
  const { data, error } = await db
    .from("items")
    .insert({
      ...fields,
      origin: "link",
      original_url: url,
      canonical_url: canonical,
      source: describeLink(canonical).source,
      metadata: {},
    })
    .select("id")
    .single();
  if (error) throw error;
  scheduleEnrichment(userId, [data.id]);
  return data.id;
}
