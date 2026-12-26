"use server";

import { redirect } from "next/navigation";
import { LOGIN_PATH } from "@/features/auth/routes";
import type { LibraryActionResult } from "@/features/library/actions";
import { isItemType } from "@/features/library/item-types";
import { changeItem } from "@/features/library/item-write";
import { cleanText, itemIdSchema } from "@/features/library/schema";
import { keepAboutLater } from "@/features/lookup/about/keep";
import { getSessionUser } from "@/features/profile/data";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { aiSetup } from "./ai/provider";
import { asObject } from "./merge";
import { OWN_TEXT_MAX, OWN_TEXT_MIN, ownTextKind } from "./own-text";
import { scheduleEnrichment } from "./schedule";

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

const GONE = { ok: false, error: "That item couldn't be found." } as const;
const FAILED = { ok: false, error: "Something went wrong. Please try again." } as const;

type Db = Awaited<ReturnType<typeof createClient>>;

/** Has a save read once more in the background. */
async function readAgain(db: Db, userId: string, id: string): Promise<LibraryActionResult> {
  const { data, error } = await db
    .from("items")
    .update({ enrichment_status: "pending", enrichment_error: null })
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .neq("enrichment_status", "processing")
    .select("id");
  if (error) return FAILED;
  if (!data?.length) return { ok: false, error: "This item is already being processed." };
  scheduleEnrichment(userId, [id], { force: true });
  return { ok: true };
}

/** Re-reads an item's link or file and analyzes it again. */
export async function retryEnrichment(id: string): Promise<LibraryActionResult> {
  const user = await requireUser();
  const parsed = itemIdSchema.safeParse(id);
  if (!parsed.success) return GONE;
  const result = await readAgain(await createClient(), user.id, parsed.data);
  if (result.ok) {
    // Its cast, trailers and the like come from elsewhere, and only films and such have them.
    keepAboutLater(user.id, parsed.data, { again: true });
    viewerDataChanged();
  }
  return result;
}

/**
 * Adds words to a link that its page doesn't show us: a video's transcript, a
 * post's caption. They're kept beside it, and notes are made from them.
 */
export async function addOwnText(id: string, text: string): Promise<LibraryActionResult> {
  const user = await requireUser();
  const parsed = itemIdSchema.safeParse(id);
  if (!parsed.success || typeof text !== "string") return GONE;
  const content = cleanText(text).trim();
  if (content.length < OWN_TEXT_MIN) {
    return { ok: false, error: "That's too short to go by. Paste all of it." };
  }
  if (content.length > OWN_TEXT_MAX) {
    return { ok: false, error: "That's too long. Up to 100,000 characters can be added." };
  }
  const db = await createClient();
  const { data: item, error } = await db
    .from("items")
    .select("type, original_url, canonical_url")
    .eq("id", parsed.data)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return FAILED;
  const url = item?.canonical_url ?? item?.original_url;
  if (!item || !url) return GONE;

  const values = {
    kind: ownTextKind(url, item.type),
    content,
    source_url: null,
    by_hand: true,
  };
  const updated = await db
    .from("item_extracts")
    .update(values)
    .eq("item_id", parsed.data)
    .select("item_id");
  if (updated.error) return FAILED;
  if (!updated.data.length) {
    const added = await db.from("item_extracts").insert({ item_id: parsed.data, ...values });
    if (added.error) return FAILED;
  }
  // The text is kept, whether or not notes can be made of it right now.
  if (aiSetup().seesOwn) await readAgain(db, user.id, parsed.data);
  viewerDataChanged();
  return { ok: true };
}

/** Takes it away again, with the notes that were made from it. */
export async function removeOwnText(id: string): Promise<LibraryActionResult> {
  const user = await requireUser();
  const parsed = itemIdSchema.safeParse(id);
  if (!parsed.success) return GONE;
  const db = await createClient();
  const { data, error } = await db
    .from("item_extracts")
    .delete()
    .eq("item_id", parsed.data)
    .eq("by_hand", true)
    .select("item_id");
  if (error) return FAILED;
  if (!data.length) return GONE;
  await db.from("item_notes").update({ ai: null }).eq("item_id", parsed.data);
  await changeItem(db, user.id, parsed.data, (current) => {
    const metadata = asObject(current.metadata);
    const insights = asObject(metadata.insights);
    metadata.insights =
      insights.summary_source === "user"
        ? { summary: insights.summary, summary_source: "user" }
        : {};
    return { update: { metadata } };
  });
  // What the page itself shows takes its place.
  await readAgain(db, user.id, parsed.data);
  viewerDataChanged();
  return { ok: true };
}

/** Shows the page with what was found in the background since it was opened. */
export async function showProcessed() {
  await requireUser();
  viewerDataChanged();
}

/** Accepts a suggested type (e.g. a screenshot that's a recipe). The choice is locked. */
export async function applySuggestedType(id: string, type: string): Promise<LibraryActionResult> {
  const user = await requireUser();
  const parsedId = itemIdSchema.safeParse(id);
  if (!parsedId.success || !isItemType(type))
    return { ok: false, error: "That change isn't possible." };
  const db = await createClient();
  const result = await changeItem(db, user.id, parsedId.data, (current) =>
    current.deleted_at
      ? { refuse: "gone" as const }
      : {
          update: {
            type,
            locked_fields: [...new Set([...(current.locked_fields ?? []), "type"])],
          },
        },
  );
  if (result.status === "failed") {
    return { ok: false, error: "Something went wrong. Please try again." };
  }
  if (result.status !== "saved") return { ok: false, error: "That item no longer exists." };
  viewerDataChanged();
  return { ok: true };
}
