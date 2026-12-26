import "server-only";
import { after } from "next/server";
import type { LibraryItem } from "@/features/library/types";
import { shorten } from "@/features/lookup/parse";
import { copyItemCover, removeMedia, type Db } from "@/features/publishing/media";
import { publishingFailed } from "@/features/publishing/publish";
import type { PublishInput } from "@/features/publishing/schema";
import {
  buildPublication,
  communityInput,
  itemCoverImage,
  publishSourceFromItem,
} from "@/features/publishing/source";
import { inBatches } from "@/lib/in-batches";
import { logger } from "@/lib/logger";
import { pause } from "@/lib/server/open-data";
import type { Json } from "@/lib/supabase/database.types";

/**
 * "Picks": things from someone's own library that are shown inside a public
 * collection of theirs and nowhere else (`publications.status` is
 * 'in_collection'). They aren't posts: nobody finds, likes or comments on them
 * in Community. The database shows them only while they're in a public
 * collection of their owner's, and never the review, rating or note.
 */

/** Pictures copied at a time, and how long sharing waits for one of them. */
const AT_ONCE = 4;
const COVER_WAIT_MS = 4000;
/** Something that was just prepared is about to go into a collection. */
const SETTLE_MS = 30 * 60 * 1000;

export type Prepared =
  | { ok: true; /** Item id → what stands for it in public. */ ids: Map<string, string> }
  | { ok: false; error: string };

/** How much of what a page says about itself goes with it, like in a link's preview. */
const FOUND_MAX = 300;

/** What a saved page says about itself. Null for anything its owner may have typed. */
function foundWords(item: LibraryItem) {
  if (item.origin !== "link" || item.enrichment.status !== "ready") return null;
  if (item.lockedFields.includes("description")) return null;
  const text = item.description?.replace(/\s+/g, " ").trim();
  return text ? shorten(text, FOUND_MAX) : null;
}

/**
 * What others see of something in a collection: what it is, its picture,
 * where it's from and what it says about itself. What its owner thinks of it
 * isn't part of that.
 */
export function pickInput(item: LibraryItem): PublishInput {
  const input = communityInput(item);
  return {
    ...input,
    caption: null,
    rating: null,
    description:
      item.type === "note"
        ? // Nobody shares a note for its title. It's never ticked beforehand.
          publishSourceFromItem(item).description
        : (input.description ?? foundWords(item)),
  };
}

/** Does something for each, a few at a time. */
async function forEach<T extends object>(list: T[], work: (value: T) => Promise<void>) {
  const waiting = [...list];
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) await work(next);
    }),
  );
}

type Shown = ReturnType<typeof shownOf>;

/** The columns of a pick, from the item as it is now. */
function shownOf(item: LibraryItem) {
  const { type, title, description, source_url, source, details } = buildPublication(
    publishSourceFromItem(item),
    pickInput(item),
  );
  return { type, title, description, source_url, source, details };
}

/** Whether a stored pick says what it would say now. Stored details have their own order. */
export function sameShown(stored: { [Key in keyof Shown]: unknown }, now: Shown) {
  const flat = (value: { [Key in keyof Shown]: unknown }) =>
    JSON.stringify([
      value.type,
      value.title,
      value.description,
      value.source_url,
      value.source,
      Object.entries((value.details ?? {}) as Record<string, unknown>).sort(([a], [b]) =>
        a < b ? -1 : 1,
      ),
    ]);
  return flat(stored) === flat(now);
}

/**
 * Gets things ready to be shown in a public collection. One that's in
 * Community is shown as that post; anything else becomes a pick, or is brought
 * up to date if it is one. Nothing is visible to anyone until it's shown in a
 * collection that's public.
 */
export async function preparePicks(
  db: Db,
  userId: string,
  items: LibraryItem[],
  again = false,
): Promise<Prepared> {
  const ids = new Map<string, string>();
  const withoutPicture: { id: string; item: LibraryItem }[] = [];
  const fresh: LibraryItem[] = [];
  const outdated: { id: string; shown: Shown }[] = [];
  try {
    for (const batch of inBatches(items)) {
      const { data: known, error } = await db
        .from("publications")
        .select(
          "id, item_id, status, type, title, description, source_url, source, details, publication_media(id)",
        )
        .eq("user_id", userId)
        .in(
          "item_id",
          batch.map((item) => item.id),
        );
      if (error) return publishingFailed("preparing picks", error);
      const byItem = new Map(known.map((row) => [row.item_id, row]));
      for (const item of batch) {
        const row = byItem.get(item.id);
        if (!row) {
          fresh.push(item);
          continue;
        }
        ids.set(item.id, row.id);
        if (row.status === "published") continue;
        const shown = shownOf(item);
        if (row.status !== "in_collection" || !sameShown(row, shown)) {
          outdated.push({ id: row.id, shown });
        }
        if (!row.publication_media.length) withoutPicture.push({ id: row.id, item });
      }
    }

    let problem: { code?: string; hint?: string | null } | null = null;
    await forEach(outdated, async ({ id, shown }) => {
      const { error } = await db
        .from("publications")
        .update({
          ...shown,
          details: shown.details as { [key: string]: Json },
          status: "in_collection",
        })
        .eq("id", id)
        .eq("user_id", userId);
      if (error) problem = error;
    });
    if (problem) return publishingFailed("updating picks", problem);

    if (fresh.length) {
      const { data: made, error } = await db
        .from("publications")
        .insert(
          fresh.map((item) => {
            const shown = shownOf(item);
            return {
              ...shown,
              details: shown.details as { [key: string]: Json },
              item_id: item.id,
              status: "in_collection",
            };
          }),
        )
        .select("id, item_id");
      if (error) {
        // Shared in another window a moment ago: look again.
        if (error.code === "23505" && !again) return preparePicks(db, userId, items, true);
        return publishingFailed("preparing picks", error);
      }
      const byId = new Map(fresh.map((item) => [item.id, item]));
      for (const row of made) {
        const item = byId.get(row.item_id ?? "");
        if (!item) continue;
        ids.set(item.id, row.id);
        withoutPicture.push({ id: row.id, item });
      }
    }

    await forEach(
      withoutPicture.filter(({ item }) => itemCoverImage(item)),
      async ({ id, item }) => {
        const copying = copyItemCover(db, userId, id, item).catch((error: unknown) => {
          // It's shown without one.
          logger.warn("Collections: copying a picture failed", {
            code: (error as { code?: string }).code,
          });
        });
        const first = await Promise.race([copying, pause(COVER_WAIT_MS).then(() => "later")]);
        if (first === "later") after(() => copying);
      },
    );
    return { ok: true, ids };
  } catch (error) {
    return publishingFailed("preparing picks", error as { code?: string });
  }
}

/**
 * Lets go of picks that are in no collection any more: their public copies are
 * deleted. One that was a post before goes back to being one that isn't
 * shared, with the likes and comments it had.
 */
export async function tidyPicks(db: Db, userId: string) {
  try {
    const { data, error } = await db
      .from("publications")
      .select("id, published_at, guide_entries!guide_entries_publication_id_fkey(id)")
      .eq("user_id", userId)
      .eq("status", "in_collection")
      .lt("updated_at", new Date(Date.now() - SETTLE_MS).toISOString())
      .is("guide_entries", null)
      .limit(100);
    if (error) throw error;
    for (const { id, published_at } of data) {
      if (published_at) {
        await db
          .from("publications")
          .update({ status: "unpublished" })
          .eq("id", id)
          .eq("user_id", userId);
        continue;
      }
      await removeMedia(db, userId, id);
      await db.from("publications").delete().eq("id", id).eq("user_id", userId);
    }
  } catch (error) {
    // They can't be seen by anyone; the next time gets them.
    logger.warn("Collections: tidying picks failed", { code: (error as { code?: string }).code });
  }
}
