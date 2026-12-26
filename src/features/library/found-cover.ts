import "server-only";
import { after } from "next/server";
import { storeFoundPicture } from "@/features/enrichment/preview";
import { logger } from "@/lib/logger";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { changeItem } from "./item-write";

type Db = Awaited<ReturnType<typeof createClient>>;

interface FoundImage {
  url: string;
  credit: string;
  link: string | null;
}

/** How the picture is recorded on a new item: where it is now, and whose it is. */
export const foundCoverFields = ({ url, credit, link }: FoundImage) => ({
  thumbnail_url: url,
  thumbnail: { credit, credit_url: link } satisfies Json,
});

/**
 * Gives something added from search its own copy of its picture, once the
 * answer has been sent: saving doesn't wait for it. Until then, and if it
 * can't be copied, the item shows the picture where it was found.
 */
export function saveFoundCoverLater(userId: string, itemId: string, image: FoundImage) {
  after(async () => saveFoundCover(await createClient(), userId, itemId, image));
}

/** The same at once, for a post that's waiting for it. A problem is only noted. */
export async function saveFoundCover(db: Db, userId: string, itemId: string, image: FoundImage) {
  try {
    const size = await storeFoundPicture(db, userId, itemId, image.url);
    if (!size) return;
    // Kept with the picture, so choosing another one drops its credit too.
    const thumbnail = { ...size, credit: image.credit, credit_url: image.link };
    await changeItem(db, userId, itemId, (item) => ({
      update: {
        metadata: { ...(item.metadata as Record<string, Json>), thumbnail: thumbnail as Json },
        thumbnail_url: null,
      },
    }));
  } catch (error) {
    logger.info("Found cover skipped", {
      message: error instanceof Error ? error.message : "unknown",
    });
  }
}
