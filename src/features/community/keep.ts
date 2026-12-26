import "server-only";
import { scheduleEnrichment } from "@/features/enrichment/schedule";
import { storePreviewBytes } from "@/features/enrichment/preview";
import { captureLink, savedBefore } from "@/features/library/capture";
import { normalizeDetails, type ItemDetails } from "@/features/library/details";
import type { LibraryType } from "@/features/library/item-types";
import { canonicalizeUrl } from "@/features/library/links";
import { placeCoordinates } from "@/features/places/location";
import { getSharedLocation } from "@/features/publishing/data";
import { PUBLICATION_MEDIA_BUCKET } from "@/features/publishing/storage";
import { publicMediaId, type PublicRecommendation } from "@/features/publishing/types";
import { logger } from "@/lib/logger";
import type { Json } from "@/lib/supabase/database.types";
import type { createClient } from "@/lib/supabase/server";
import { keepAs, type OwnCopy } from "./types";

type Db = Awaited<ReturnType<typeof createClient>>;
type Post = PublicRecommendation;

/**
 * Puts what a post is about in the reader's own account, for them alone. It
 * takes only what the post shows everyone, and leaves its author's: what they
 * think of it, and pictures they made themselves. What the post doesn't say
 * (where a place is, how a dish is made) is looked up afterwards, as if the
 * reader had searched for it.
 *
 * Null when this kind of post can't be kept. Throws what the database says.
 */
export async function keepPost(db: Db, userId: string, post: Post): Promise<OwnCopy | null> {
  switch (keepAs(post)) {
    case "shelf":
      return addToShelf(db, userId, post, post.type as LibraryType);
    case "link": {
      const url = post.sourceUrl!;
      const before = await savedBefore(db, userId, url);
      if (before) return { id: before.id, type: before.type, status: "saved" };
      const id = await captureLink(db, userId, {
        url,
        type: post.type,
        title: post.title,
        description: post.description,
        locked_fields: [],
      });
      return { id, type: post.type, status: "saved" };
    }
    case "quote": {
      const { attribution, source_title } = post.details;
      const { data, error } = await db
        .from("items")
        .insert({
          type: "quote",
          origin: "written",
          title: post.title,
          description: post.description ?? post.title,
          metadata: {
            ...(typeof attribution === "string" && { attribution }),
            ...(typeof source_title === "string" && { source_title }),
          },
        })
        .select("id")
        .single();
      if (error) throw error;
      return { id: data.id, type: "quote", status: "saved" };
    }
    default:
      return null;
  }
}

async function addToShelf(db: Db, userId: string, post: Post, type: LibraryType): Promise<OwnCopy> {
  const details = normalizeDetails(type, post.details);
  if (type === "place") {
    // Only when its author shares where it is.
    const spot = await getSharedLocation(post.id);
    if (spot) Object.assign(details, { latitude: String(spot.lat), longitude: String(spot.lng) });
  }
  const complete = isComplete(type, details);
  const { data, error } = await db
    .from("items")
    .insert({
      type,
      origin: "library",
      title: post.title,
      description: post.description,
      original_url: post.sourceUrl,
      canonical_url: post.sourceUrl && canonicalizeUrl(post.sourceUrl),
      source: post.source,
      metadata: { details },
      // Reading its page mustn't replace what the post says. Without a page it's
      // looked up by its name, which only ever adds what's missing.
      locked_fields: complete && post.sourceUrl ? ["type", "title", "details"] : ["type", "title"],
    })
    .select("id")
    .single();
  if (error) throw error;
  const pictured = await copyPicture(db, userId, data.id, post);
  if (complete && pictured) {
    await setProgress(db, userId, data.id, "ready");
  } else {
    await setProgress(db, userId, data.id, "pending");
    scheduleEnrichment(userId, [data.id]);
  }
  return { id: data.id, type, status: "saved" };
}

/** Whether there's nothing left worth looking up, besides a picture. */
function isComplete(type: LibraryType, details: ItemDetails) {
  if (type === "recipe") return Boolean(details.ingredients?.length);
  // Without a town there's no telling which place of that name it is.
  if (type === "place") return Boolean(placeCoordinates(details) || !details.city);
  return true;
}

async function setProgress(db: Db, userId: string, id: string, status: "ready" | "pending") {
  const { error } = await db
    .from("items")
    .update({
      enrichment_status: status,
      ...(status === "ready" && { enriched_at: new Date().toISOString() }),
    })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) logger.warn("Community: marking a kept item failed", { code: error.code });
}

/**
 * The poster or cover, if it came from a source that lets it be shown with its
 * name. Without that it's a picture the author made, which stays theirs.
 */
async function copyPicture(db: Db, userId: string, itemId: string, post: Post): Promise<boolean> {
  const { cover } = post;
  const mediaId = cover?.credit ? publicMediaId(cover.src) : null;
  if (!cover?.credit || !mediaId) return false;
  try {
    const { data: files } = await db.rpc("publication_media_file", { p_media_id: mediaId });
    const file = files?.[0];
    if (!file) return false;
    const { data: blob } = await db.storage
      .from(PUBLICATION_MEDIA_BUCKET)
      .download(file.storage_path);
    if (!blob) return false;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const size = await storePreviewBytes(db, userId, itemId, bytes);
    if (!size) return false;
    const { data: item } = await db
      .from("items")
      .select("metadata")
      .eq("id", itemId)
      .eq("user_id", userId)
      .single();
    const metadata = {
      ...(item?.metadata as Record<string, Json>),
      thumbnail: { ...size, credit: cover.credit.text, credit_url: cover.credit.url },
    };
    await db.from("items").update({ metadata }).eq("id", itemId).eq("user_id", userId);
    return true;
  } catch (error) {
    // It's kept all the same, only without its picture.
    logger.info("Community: a picture wasn't copied", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return false;
  }
}
