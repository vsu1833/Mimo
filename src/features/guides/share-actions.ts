"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { LOGIN_PATH } from "@/features/auth/routes";
import { ITEM_COLUMNS, toLibraryItem, type LibraryItem } from "@/features/library/types";
import { getSessionUser } from "@/features/profile/data";
import { getShown } from "@/features/publishing/data";
import type { Db } from "@/features/publishing/media";
import type { PublicRecommendation } from "@/features/publishing/types";
import { moderationRefusal } from "@/features/safety/types";
import { inBatches } from "@/lib/in-batches";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { saveGuide } from "./actions";
import { getCollectionShare, getOwnGuide } from "./data";
import { preparePicks, tidyPicks } from "./picks";
import {
  chooseShownSchema,
  GUIDE_ENTRIES_MAX,
  guideIdSchema,
  type ChooseShownInput,
} from "./schema";
import { SHARE_BATCH, shareEntries } from "./share";
import type { CollectionShare } from "./types";

/**
 * What others see in a public collection. A private save in one stays private
 * until its owner says otherwise here, and is then visible in that collection
 * and nowhere else. Posts show by themselves (the database sees to that).
 */

type Failure = { ok: false; error: string };

const GENERIC_ERROR = "Something went wrong on our side. Please try again.";
const GONE = "That collection no longer exists. It may have been deleted in another window.";
const CHANGED =
  "This collection was changed in another window. Close this and open it again to see it as it is now.";

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

function failed(action: string, error: unknown): Failure {
  const { code, message, hint } = error as { code?: string; message?: string; hint?: string };
  const refused = moderationRefusal({ code, hint });
  if (refused) return { ok: false, error: refused };
  logger.error(`What others see: ${action} failed`, { code, message });
  return { ok: false, error: GENERIC_ERROR };
}

/** The person's own things, not in Trash, in the order asked for. */
async function ownItems(db: Db, userId: string, ids: string[]): Promise<LibraryItem[]> {
  const found = new Map<string, LibraryItem>();
  for (const batch of inBatches(ids)) {
    const { data, error } = await db
      .from("items")
      .select(ITEM_COLUMNS)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .in("id", batch);
    if (error) throw error;
    for (const row of data) found.set(row.id, toLibraryItem(row));
  }
  return ids.flatMap((id) => found.get(id) ?? []);
}

/** Everything in a collection, and what of it others see now. */
export async function loadCollectionShare(
  collectionId: string,
): Promise<{ ok: true; share: CollectionShare } | Failure> {
  await requireUser();
  if (!guideIdSchema.safeParse(collectionId).success) return { ok: false, error: GONE };
  try {
    const share = await getCollectionShare(collectionId);
    return share ? { ok: true, share } : { ok: false, error: GONE };
  } catch (error) {
    return failed("loading", error);
  }
}

/** Gets a few things ready, so showing many of them can say how far it is. */
export async function prepareThings(itemIds: string[]): Promise<{ ok: true } | Failure> {
  const user = await requireUser();
  const parsed = z.array(z.uuid()).min(1).max(SHARE_BATCH).safeParse(itemIds);
  if (!parsed.success) return { ok: false, error: GENERIC_ERROR };
  try {
    const db = await createClient();
    const prepared = await preparePicks(db, user.id, await ownItems(db, user.id, parsed.data));
    return prepared.ok ? { ok: true } : prepared;
  } catch (error) {
    return failed("preparing", error);
  }
}

/** One thing from someone's library, for the editor to put among what others see. */
export async function pickThing(
  itemId: string,
): Promise<{ ok: true; recommendation: PublicRecommendation } | Failure> {
  const user = await requireUser();
  if (!guideIdSchema.safeParse(itemId).success) return { ok: false, error: GENERIC_ERROR };
  try {
    const db = await createClient();
    const items = await ownItems(db, user.id, [itemId]);
    if (!items.length) return { ok: false, error: "It isn't in your library anymore." };
    const prepared = await preparePicks(db, user.id, items);
    if (!prepared.ok) return prepared;
    const recommendation = await getShown(prepared.ids.get(itemId) ?? "");
    return recommendation ? { ok: true, recommendation } : { ok: false, error: GENERIC_ERROR };
  } catch (error) {
    return failed("adding", error);
  }
}

/** Makes others see exactly what was chosen of a collection, and nothing else in it. */
export async function chooseShown(
  input: ChooseShownInput,
): Promise<{ ok: true; seen: number } | (Failure & { conflict?: boolean })> {
  const user = await requireUser();
  const parsed = chooseShownSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC_ERROR };
  }
  const { collectionId, revision, itemIds, entryIds } = parsed.data;
  try {
    const db = await createClient();
    const guide = await getOwnGuide(collectionId);
    if (!guide) return { ok: false, error: GONE };
    if (guide.revision !== revision) return { ok: false, conflict: true, error: CHANGED };
    // Most are ready by now (`prepareThings`), which makes this a quick look.
    const prepared = await preparePicks(db, user.id, await ownItems(db, user.id, itemIds));
    if (!prepared.ok) return prepared;
    const saved = await saveGuide(guide.id, {
      revision,
      title: guide.title,
      description: guide.description,
      sections: guide.sections.map((section) => ({ ...section })),
      entries: shareEntries(
        guide.entries,
        itemIds.flatMap((id) => prepared.ids.get(id) ?? []),
        entryIds,
        randomUUID,
      ),
    });
    if (!saved.ok) return saved.conflict ? { ok: false, conflict: true, error: CHANGED } : saved;
    return { ok: true, seen: saved.guide.count };
  } catch (error) {
    return failed("saving", error);
  }
}

const answerSchema = z.object({
  collectionId: z.uuid(),
  show: z.array(z.uuid()).max(GUIDE_ENTRIES_MAX),
  keep: z.array(z.uuid()).max(GUIDE_ENTRIES_MAX),
});

/**
 * The owner's answer about things they just put in a public collection: which
 * others may see there, and which they keep to themselves.
 */
export async function answerShown(
  collectionId: string,
  show: string[],
  keep: string[],
): Promise<{ ok: true; shown: number } | Failure> {
  const user = await requireUser();
  const parsed = answerSchema.safeParse({ collectionId, show, keep });
  if (!parsed.success) return { ok: false, error: GENERIC_ERROR };
  try {
    const db = await createClient();
    const wanted = parsed.data.show;
    const prepared = await preparePicks(db, user.id, await ownItems(db, user.id, wanted));
    if (!prepared.ok) return prepared;
    const { data, error } = await db.rpc("show_in_collection", {
      p_collection_id: parsed.data.collectionId,
      p_item_ids: wanted,
      p_keep_ids: parsed.data.keep,
    });
    if (error) return error.code === "P0002" ? { ok: false, error: GONE } : failed("saving", error);
    after(() => tidyPicks(db, user.id));
    viewerDataChanged();
    return { ok: true, shown: data };
  } catch (error) {
    return failed("saving", error);
  }
}
