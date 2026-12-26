import "server-only";
import { z } from "zod";
import type { createClient } from "@/lib/supabase/server";
import { linkIn } from "@/features/save/handed-over";
import { captureLink, savedBefore } from "./capture";
import { itemHref } from "./item-href";
import { canonicalizeUrl, describeLink } from "./links";
import { deriveTitle, linkSaveSchema, quickNoteSchema, TITLE_MAX } from "./schema";

/**
 * Saving in one go, without the Save window: what the browser extension does.
 * A link gets the title its tab had; reading its page improves on that later,
 * like for any other save. What's there already isn't saved again.
 */

/** Without halves of emojis, which pages cut off and the database refuses. */
const whole = (text: string) => text.replace(/\p{Surrogate}/gu, "");

const wordsSchema = z.object({
  text: z.string().transform(whole).pipe(quickNoteSchema.shape.text),
});
const linkSchema = z.object({ url: linkSaveSchema.shape.url, title: z.string().optional() });

export type InstantSave = z.output<typeof wordsSchema> | z.output<typeof linkSchema>;

/** What's asked to be saved, or in words for the person why it can't be. */
export function readInstantSave(input: unknown): { what: InstantSave } | { error: string } {
  const given = z.looseObject({}).safeParse(input).data ?? {};
  const parsed = ("text" in given ? wordsSchema : linkSchema).safeParse(given);
  if (parsed.success) return { what: parsed.data };
  const [issue] = parsed.error.issues;
  return { error: issue.code === "invalid_type" ? "There's nothing to save." : issue.message };
}

export interface InstantlySaved {
  /** Its page in the app. */
  href: string;
  /** It was there already; nothing was added. */
  existing: boolean;
  archived: boolean;
}

type Db = Awaited<ReturnType<typeof createClient>>;

/** Everyone's latest save that isn't finished yet. */
const underWay = new Map<string, Promise<InstantlySaved>>();

/**
 * One after the other for each person. Someone who presses again because the
 * answer is slow in coming asks twice at the same moment, and neither would
 * find the other. (Only on this server: with several, two of them could.)
 * Throws what the database says.
 */
export async function saveInstantly(
  db: Db,
  userId: string,
  what: InstantSave,
): Promise<InstantlySaved> {
  const before = underWay.get(userId);
  const saving = (async () => {
    // Whether that one worked is for whoever asked for it.
    await before?.catch(() => null);
    return saveOne(db, userId, what);
  })();
  underWay.set(userId, saving);
  try {
    return await saving;
  } finally {
    if (underWay.get(userId) === saving) underWay.delete(userId);
  }
}

async function saveOne(db: Db, userId: string, what: InstantSave): Promise<InstantlySaved> {
  if ("text" in what) return saveWords(db, userId, what.text);

  const before = await savedBefore(db, userId, what.url);
  if (before) {
    const { type, id, archived } = before;
    return { href: itemHref(type, id), existing: true, archived };
  }
  const guess = describeLink(canonicalizeUrl(what.url));
  const type = guess.suggestedType;
  const title = titleOf(what.title) || guess.suggestedTitle;
  const id = await captureLink(db, userId, { url: what.url, type, title });
  return { href: itemHref(type, id), existing: false, archived: false };
}

/** What a tab is called, unless that's only its address. */
function titleOf(said: string | undefined) {
  const parsed = linkSaveSchema.shape.title.safeParse(
    whole(said?.trim().slice(0, TITLE_MAX) ?? ""),
  );
  return parsed.success && !linkIn(parsed.data) ? parsed.data : null;
}

async function saveWords(db: Db, userId: string, text: string): Promise<InstantlySaved> {
  const title = deriveTitle(text);
  // Found by its title: the words themselves can be too long to ask for.
  const { data: alike, error: notFound } = await db
    .from("items")
    .select("id, description, archived_at")
    .eq("user_id", userId)
    .eq("type", "note")
    .eq("title", title)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(20);
  if (notFound) throw notFound;
  const before = alike.find(({ description }) => description === text);
  if (before) {
    const archived = Boolean(before.archived_at);
    return { href: itemHref("note", before.id), existing: true, archived };
  }

  const { data, error } = await db
    .from("items")
    .insert({ type: "note", origin: "written", title, description: text, metadata: {} })
    .select("id")
    .single();
  if (error) throw error;
  return { href: itemHref("note", data.id), existing: false, archived: false };
}
