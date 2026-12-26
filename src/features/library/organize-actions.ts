"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { LOGIN_PATH } from "@/features/auth/routes";
import { tidyPicks } from "@/features/guides/picks";
import { toShareThing } from "@/features/guides/share";
import type { NotShown } from "@/features/guides/types";
import { getSessionUser } from "@/features/profile/data";
import { moderationRefusal } from "@/features/safety/types";
import { inBatches } from "@/lib/in-batches";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import {
  checkUploadedCover,
  COVER_EXTENSIONS,
  readCover,
  removeCovers,
  type CoverExtension,
} from "./cover-upload";
import { searchArgs } from "./data";
import { changeItem } from "./item-write";
import {
  collectionDetailsSchema,
  idListSchema,
  idSchema,
  smartRulesSchema,
  tagNameSchema,
  tagNamesSchema,
  visibilitySchema,
  type CollectionKind,
} from "./organize";
import { defaultListParams } from "./query";
import { collectionCoverBucket, collectionCoverFolder, ITEM_ASSETS_BUCKET } from "./storage";
import { assetUrl, ITEM_COLUMNS, toLibraryItem, type ItemTag } from "./types";
import { toVisibility, type Visibility } from "./visibility";

/**
 * Tags and collections. Like every library action, each one re-verifies the
 * session, validates its input and writes through the user's own Supabase
 * client with an explicit owner filter. Row Level Security and composite
 * foreign keys in the database make cross-user links impossible regardless.
 */

export type OrganizeResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const MAX_TAGS_PER_ITEM = 30;

const NOT_FOUND = "That no longer exists. It may have been deleted in another window.";
const GENERIC = "Something went wrong on our side. Please try again.";

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

function failed(action: string, error: { code?: string; message?: string; hint?: string | null }) {
  // Someone whose account moderators have limited can still keep things private.
  const refused = moderationRefusal(error);
  if (refused) return { ok: false as const, error: `${refused} You can still keep it private.` };
  logger.error(`Organize: ${action} failed`, { code: error.code, message: error.message });
  return { ok: false as const, error: GENERIC };
}

function invalid(error: { issues: { message: string }[] }) {
  return {
    ok: false as const,
    error: error.issues[0]?.message ?? "Please check what you entered.",
  };
}

type Db = Awaited<ReturnType<typeof createClient>>;

async function ownsItem(db: Db, userId: string, itemId: string) {
  const { data } = await db
    .from("items")
    .select("id")
    .eq("id", itemId)
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data);
}

const COLLECTION_COLUMNS = "id, name, slug, kind, visibility, rules, cover_path, cover_mime";

async function ownedCollection(db: Db, userId: string, id: string) {
  const { data } = await db
    .from("collections")
    .select(COLLECTION_COLUMNS)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  return data && { ...data, visibility: toVisibility(data.visibility) };
}

type OwnedCollection = NonNullable<Awaited<ReturnType<typeof ownedCollection>>>;

// -----------------------------------------------------------------------------
// Tags
// -----------------------------------------------------------------------------

/** Finds the user's tags by name (ignoring case), creating any that don't exist. */
async function ensureTags(db: Db, userId: string, names: string[]) {
  // In pages: the API returns at most 1,000 rows, however many are asked for.
  const load = async () => {
    const found = new Map<string, ItemTag>();
    for (let from = 0; from < 20_000; from += 1000) {
      const { data, error } = await db
        .from("tags")
        .select("id, name")
        .eq("user_id", userId)
        .order("id")
        .range(from, from + 999);
      if (error) throw error;
      for (const tag of data) found.set(tag.name.toLowerCase(), tag);
      if (data.length < 1000) break;
    }
    return found;
  };
  let existing = await load();
  const missing = names.filter((name) => !existing.has(name.toLowerCase()));
  if (missing.length) {
    const { error } = await db.from("tags").insert(missing.map((name) => ({ name })));
    if (error?.code === "23505") {
      // One was created elsewhere at the same moment, which turned all of them
      // away: add the rest one by one.
      for (const name of missing) {
        const { error: single } = await db.from("tags").insert({ name });
        if (single && single.code !== "23505") throw single;
      }
    } else if (error) throw error;
    existing = await load();
  }
  return names.flatMap((name) => existing.get(name.toLowerCase()) ?? []);
}

async function itemTags(db: Db, itemId: string): Promise<ItemTag[]> {
  const { data } = await db.from("item_tags").select("tags(id, name)").eq("item_id", itemId);
  return (data ?? [])
    .flatMap((row) => (row.tags ? [row.tags] : []))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export async function createTag(name: string): Promise<OrganizeResult<{ tag: ItemTag }>> {
  const user = await requireUser();
  const parsed = tagNameSchema.safeParse(name);
  if (!parsed.success) return invalid(parsed.error);
  const db = await createClient();
  const { data, error } = await db.from("tags").insert({ name: parsed.data }).select("id, name");
  if (error?.code === "23505") {
    return { ok: false, error: `You already have a tag called “${parsed.data}”.` };
  }
  if (error || !data?.[0]) return failed("create tag", error ?? {});
  logger.info("Organize: tag created", { user: user.id.slice(0, 8) });
  viewerDataChanged();
  return { ok: true, tag: data[0] };
}

export async function renameTag(id: string, name: string): Promise<OrganizeResult> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(id);
  const parsed = tagNameSchema.safeParse(name);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  if (!parsed.success) return invalid(parsed.error);
  const db = await createClient();
  const { data, error } = await db
    .from("tags")
    .update({ name: parsed.data })
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .select("id");
  if (error?.code === "23505") {
    return { ok: false, error: `You already have a tag called “${parsed.data}”.` };
  }
  if (error) return failed("rename tag", error);
  if (!data?.length) return { ok: false, error: NOT_FOUND };
  viewerDataChanged();
  return { ok: true };
}

/** Deletes a tag. The saves keep everything else; only the tag goes away. */
export async function deleteTag(id: string): Promise<OrganizeResult> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { data, error } = await db
    .from("tags")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .select("id");
  if (error) return failed("delete tag", error);
  if (!data?.length) return { ok: false, error: NOT_FOUND };
  viewerDataChanged();
  return { ok: true };
}

/** Adds tags (by name; new names become tags) to one of the user's items. */
export async function addTagsToItem(
  itemId: string,
  names: string[],
): Promise<OrganizeResult<{ tags: ItemTag[] }>> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(itemId);
  const parsed = tagNamesSchema.safeParse(names);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  if (!parsed.success) return invalid(parsed.error);
  const db = await createClient();
  if (!(await ownsItem(db, user.id, parsedId.data))) return { ok: false, error: NOT_FOUND };

  try {
    const current = await itemTags(db, parsedId.data);
    const tags = await ensureTags(db, user.id, parsed.data);
    const toAdd = tags.filter((tag) => !current.some((existing) => existing.id === tag.id));
    if (current.length + toAdd.length > MAX_TAGS_PER_ITEM) {
      return { ok: false, error: `A save can have up to ${MAX_TAGS_PER_ITEM} tags.` };
    }
    if (toAdd.length) {
      const { error } = await db.from("item_tags").upsert(
        toAdd.map((tag) => ({ item_id: parsedId.data, tag_id: tag.id })),
        { onConflict: "item_id,tag_id", ignoreDuplicates: true },
      );
      if (error) return failed("tag item", error);
    }
  } catch (error) {
    return failed("tag item", error as { code?: string; message?: string });
  }
  viewerDataChanged();
  return { ok: true, tags: await itemTags(db, parsedId.data) };
}

export async function removeTagFromItem(itemId: string, tagId: string): Promise<OrganizeResult> {
  const user = await requireUser();
  const parsedItem = idSchema.safeParse(itemId);
  const parsedTag = idSchema.safeParse(tagId);
  if (!parsedItem.success || !parsedTag.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { error } = await db
    .from("item_tags")
    .delete()
    .eq("item_id", parsedItem.data)
    .eq("tag_id", parsedTag.data)
    .eq("user_id", user.id);
  if (error) return failed("untag item", error);
  viewerDataChanged();
  return { ok: true };
}

/** Hides an item's AI tag suggestions ("Ignore"). */
export async function dismissTagSuggestions(itemId: string): Promise<OrganizeResult> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(itemId);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const result = await changeItem(db, user.id, parsedId.data, (current) => {
    const metadata = { ...((current.metadata as Record<string, Json>) ?? {}) };
    metadata.insights = {
      ...((metadata.insights as Record<string, Json>) ?? {}),
      suggested_tags_dismissed: true,
    };
    return { update: { metadata } };
  });
  if (result.status === "gone") return { ok: false, error: NOT_FOUND };
  if (result.status === "failed") return failed("dismiss suggestions", result.error);
  viewerDataChanged();
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Collections
// -----------------------------------------------------------------------------

export interface CollectionInput {
  name: string;
  description: string;
  kind: CollectionKind;
  visibility: Visibility;
  /** Smart collections only. */
  rules?: unknown;
  /** Saves to put in a new manual collection straight away. */
  itemIds?: string[];
}

/** Which of these others see in a collection. */
async function seenIn(db: Db, userId: string, collectionId: string, itemIds: string[]) {
  const seen = new Set<string>();
  for (const batch of inBatches(itemIds)) {
    const { data, error } = await db
      .from("guide_entries")
      .select("publications!guide_entries_publication_id_fkey!inner(item_id)")
      .eq("guide_id", collectionId)
      .eq("user_id", userId)
      .in("publications.item_id", batch);
    if (error) {
      // Only used to say what a change did, which has been saved by now.
      logger.error("Organize: reading what others see failed", { code: error.code });
      continue;
    }
    for (const { publications } of data) if (publications.item_id) seen.add(publications.item_id);
  }
  return seen;
}

/** What to ask about after things were put in a collection. Posts show by themselves. */
async function notShown(
  db: Db,
  userId: string,
  { id, name, visibility }: Pick<OwnedCollection, "id" | "name" | "visibility">,
  added: string[],
): Promise<{ ask?: NotShown }> {
  if (visibility !== "public" || !added.length) return {};
  const seen = await seenIn(db, userId, id, added);
  const things: NotShown["things"] = [];
  for (const batch of inBatches(added.filter((itemId) => !seen.has(itemId)))) {
    const { data, error } = await db
      .from("items")
      .select(ITEM_COLUMNS)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .in("id", batch);
    if (error) {
      // They stay private, and the collection's own page says how many others see.
      logger.error("Organize: reading what was added failed", { code: error.code });
      break;
    }
    things.push(...data.map((row) => toShareThing(toLibraryItem(row), false)));
  }
  return things.length ? { ask: { collection: { id, name }, things } } : {};
}

/** What a collection that was just made public needs from its owner. */
export interface Opened {
  /** It holds things they haven't been asked about, which others don't see. */
  decide?: boolean;
}

/**
 * Whether a collection that others can open now holds things its owner hasn't
 * decided about. A smart one shows nothing by itself.
 */
async function toDecide(
  db: Db,
  { id, kind, rules }: Pick<OwnedCollection, "id" | "kind" | "rules">,
): Promise<Opened> {
  const { data } = await db
    .from("own_guides")
    .select("total_count, undecided_count")
    .eq("id", id)
    .maybeSingle();
  if (!data) return {};
  if (kind !== "smart") return Number(data.undecided_count ?? 0) > 0 ? { decide: true } : {};
  if (Number(data.total_count) > 0) return {};
  const matches = await countSmartMatches(rules);
  return matches.ok && matches.count > 0 ? { decide: true } : {};
}

export async function createCollection(input: CollectionInput): Promise<
  OrganizeResult<
    Opened & {
      id: string;
      name: string;
      slug: string;
      visibility: Visibility;
      notAdded?: boolean;
      ask?: NotShown;
    }
  >
> {
  const user = await requireUser();
  const details = collectionDetailsSchema.safeParse(input);
  if (!details.success) return invalid(details.error);
  const { visibility } = details.data;
  const kind = input.kind === "smart" ? "smart" : "manual";
  let rules: Json | null = null;
  if (kind === "smart") {
    const parsed = smartRulesSchema.safeParse(input.rules);
    if (!parsed.success) return invalid(parsed.error);
    rules = parsed.data as Json;
  }
  const itemIds = input.itemIds?.length ? idListSchema.safeParse(input.itemIds) : null;
  if (itemIds && !itemIds.success) return { ok: false, error: NOT_FOUND };

  const db = await createClient();
  const { data, error } = await db
    .from("collections")
    .insert({ ...details.data, kind, rules })
    .select("id, name, slug")
    .single();
  if (error || !data) return failed("create collection", error ?? {});

  let next: Opened & { notAdded?: boolean; ask?: NotShown } = {};
  if (kind === "smart") {
    if (visibility === "public") next = await toDecide(db, { id: data.id, kind, rules });
  } else if (itemIds?.data.length) {
    const { error: linkError } = await db.from("collection_items").upsert(
      itemIds.data.map((item_id) => ({ collection_id: data.id, item_id })),
      { onConflict: "collection_id,item_id", ignoreDuplicates: true },
    );
    if (linkError) {
      logger.error("Organize: adding first saves failed", { code: linkError.code });
      next = { notAdded: true };
    } else {
      next = await notShown(db, user.id, { ...data, visibility }, itemIds.data);
    }
  }
  viewerDataChanged();
  return { ok: true, ...data, visibility, ...next };
}

/**
 * A cover that was only ever for its owner hasn't been checked for anyone else.
 * One that turns out not to be a proper picture stays theirs alone.
 */
async function showCover(db: Db, userId: string, { id, cover_path, cover_mime }: OwnedCollection) {
  if (!cover_path || cover_mime) return;
  const cover = await readCover(db, collectionCoverBucket(cover_path), cover_path);
  if (!cover) return;
  const { error } = await db
    .from("collections")
    .update(cover)
    .eq("id", id)
    .eq("user_id", userId)
    .eq("cover_path", cover_path);
  if (error) logger.error("Organize: showing the cover failed", { code: error.code });
}

export async function updateCollection(
  id: string,
  input: Omit<CollectionInput, "kind" | "itemIds">,
): Promise<OrganizeResult<Opened>> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const details = collectionDetailsSchema.safeParse(input);
  if (!details.success) return invalid(details.error);
  const db = await createClient();
  const current = await ownedCollection(db, user.id, parsedId.data);
  if (!current) return { ok: false, error: NOT_FOUND };

  const update: TablesUpdate<"collections"> = { ...details.data };
  if (current.kind === "smart") {
    const parsed = smartRulesSchema.safeParse(input.rules);
    if (!parsed.success) return invalid(parsed.error);
    update.rules = parsed.data as Json;
  }
  const { error } = await db
    .from("collections")
    .update(update)
    .eq("id", parsedId.data)
    .eq("user_id", user.id);
  if (error) return failed("update collection", error);
  let next: Opened = {};
  if (current.visibility === "private" && details.data.visibility === "public") {
    await showCover(db, user.id, current);
    next = await toDecide(db, { ...current, rules: update.rules ?? current.rules });
  }
  viewerDataChanged();
  return { ok: true, ...next };
}

/**
 * Makes a collection public or private. Private: gone for everyone else at
 * once, with everything in it kept as it is. Public again: others see what they
 * saw before. No private save becomes visible by this: `decide` says that
 * there's something its owner hasn't been asked about.
 */
export async function setCollectionVisibility(
  id: string,
  visibility: Visibility,
): Promise<OrganizeResult<Opened>> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(id);
  const parsed = visibilitySchema.safeParse(visibility);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  if (!parsed.success) return invalid(parsed.error);
  const db = await createClient();
  const current = await ownedCollection(db, user.id, parsedId.data);
  if (!current) return { ok: false, error: NOT_FOUND };
  const { data, error } = await db
    .from("collections")
    .update({ visibility: parsed.data })
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .select("id");
  if (error) return failed("change who sees a collection", error);
  if (!data.length) return { ok: false, error: NOT_FOUND };
  let next: Opened = {};
  if (parsed.data === "public") {
    await showCover(db, user.id, current);
    next = await toDecide(db, current);
  }
  viewerDataChanged();
  return { ok: true, ...next };
}

/** Removes a cover that was uploaded before covers were with their owner's other files. */
async function removeOldCover(db: Db, path: string | null) {
  const bucket = path && collectionCoverBucket(path);
  if (path && bucket && bucket !== ITEM_ASSETS_BUCKET) await db.storage.from(bucket).remove([path]);
}

/**
 * Deletes a collection, for its owner and for everyone who could see it. What
 * was in it stays in the library, and posts stay in Community.
 */
export async function deleteCollection(id: string): Promise<OrganizeResult> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const current = await ownedCollection(db, user.id, parsedId.data);
  if (!current) return { ok: false, error: NOT_FOUND };
  const { error } = await db
    .from("collections")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", user.id);
  if (error) return failed("delete collection", error);
  if (current.cover_path) {
    await removeCovers(db, ITEM_ASSETS_BUCKET, collectionCoverFolder(user.id, parsedId.data));
    await removeOldCover(db, current.cover_path);
  }
  after(() => tidyPicks(db, user.id));
  viewerDataChanged();
  return { ok: true };
}

/**
 * Adds saves to, or removes them from, a manual collection. If others can open
 * it, `ask` holds what they don't see there yet, and `gone` says that something
 * was taken out which they did see.
 */
export async function setCollectionMembership(
  collectionId: string,
  itemIds: string[],
  member: boolean,
): Promise<OrganizeResult<{ changed: number; ask?: NotShown; gone?: boolean }>> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(collectionId);
  const parsedItems = idListSchema.safeParse(itemIds);
  if (!parsedId.success || !parsedItems.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const collection = await ownedCollection(db, user.id, parsedId.data);
  if (!collection) return { ok: false, error: NOT_FOUND };
  if (collection.kind !== "manual") {
    return { ok: false, error: "Smart collections fill themselves from their rules." };
  }

  if (member) {
    const { data, error } = await db
      .from("collection_items")
      .upsert(
        parsedItems.data.map((item_id) => ({ collection_id: parsedId.data, item_id })),
        { onConflict: "collection_id,item_id", ignoreDuplicates: true },
      )
      .select("item_id");
    // 23503: an item that isn't the user's (or no longer exists).
    if (error?.code === "23503") return { ok: false, error: NOT_FOUND };
    if (error) return failed("add to collection", error);
    const added = (data ?? []).map((row) => row.item_id);
    const ask = await notShown(db, user.id, collection, added);
    viewerDataChanged();
    return { ok: true, changed: added.length, ...ask };
  }

  const gone =
    collection.visibility === "public" &&
    (await seenIn(db, user.id, collection.id, parsedItems.data)).size > 0;
  // The database takes it out of what others see as well (`leave_public_page`).
  const { data, error } = await db
    .from("collection_items")
    .delete()
    .eq("collection_id", parsedId.data)
    .eq("user_id", user.id)
    .in("item_id", parsedItems.data)
    .select("item_id");
  if (error) return failed("remove from collection", error);
  const changed = data?.length ?? 0;
  if (changed) after(() => tidyPicks(db, user.id));
  viewerDataChanged();
  return { ok: true, changed, ...(changed && gone && { gone }) };
}

/** Moves a save from one manual collection to another. */
export async function moveItemToCollection(
  itemId: string,
  fromId: string,
  toId: string,
): Promise<OrganizeResult<{ ask?: NotShown; gone?: boolean }>> {
  if (fromId === toId) return { ok: true };
  const added = await setCollectionMembership(toId, [itemId], true);
  if (!added.ok) return added;
  const removed = await setCollectionMembership(fromId, [itemId], false);
  if (!removed.ok) return removed;
  return {
    ok: true,
    ...(added.ask && { ask: added.ask }),
    ...(removed.gone && { gone: removed.gone }),
  };
}

/** Saves a new manual order (ids top to bottom). */
export async function reorderCollection(
  collectionId: string,
  itemIds: string[],
): Promise<OrganizeResult> {
  await requireUser();
  const parsedId = idSchema.safeParse(collectionId);
  const parsedItems = z_ids(itemIds);
  if (!parsedId.success || !parsedItems) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { error } = await db.rpc("reorder_collection", {
    p_collection_id: parsedId.data,
    p_item_ids: parsedItems,
  });
  if (error) return failed("reorder collection", error);
  viewerDataChanged();
  return { ok: true };
}

function z_ids(ids: string[]) {
  const parsed = idListSchema.safeParse(ids);
  return parsed.success && new Set(parsed.data).size === parsed.data.length ? parsed.data : null;
}

export type CoverChoice =
  /** The first picture in it. */
  | { kind: "auto" }
  | { kind: "item"; itemId: string }
  /** Something others see in it, which may be someone else's post. */
  | { kind: "recommendation"; publicationId: string }
  /** An image the browser uploaded to the collection's own folder. */
  | { kind: "upload"; path: string };

const BAD_IMAGE = { ok: false as const, error: "That image couldn't be used." };

/** Sets the one cover a collection has, for its owner and for others. */
export async function setCollectionCover(
  collectionId: string,
  choice: CoverChoice,
): Promise<OrganizeResult> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(collectionId);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const current = await ownedCollection(db, user.id, parsedId.data);
  if (!current) return { ok: false, error: NOT_FOUND };

  const folder = collectionCoverFolder(user.id, parsedId.data);
  const update = {
    cover_item_id: null as string | null,
    cover_publication_id: null as string | null,
    cover_path: null as string | null,
    cover_mime: null as string | null,
    cover_width: null as number | null,
    cover_height: null as number | null,
  };
  if (choice?.kind === "item") {
    const itemId = idSchema.safeParse(choice.itemId);
    if (!itemId.success || !(await ownsItem(db, user.id, itemId.data))) {
      return { ok: false, error: NOT_FOUND };
    }
    update.cover_item_id = itemId.data;
  } else if (choice?.kind === "recommendation") {
    const publicationId = idSchema.safeParse(choice.publicationId);
    if (!publicationId.success) return BAD_IMAGE;
    update.cover_publication_id = publicationId.data;
    // Their own: it's the cover in their library too.
    const { data: own } = await db
      .from("publications")
      .select("item_id")
      .eq("id", publicationId.data)
      .eq("user_id", user.id)
      .maybeSingle();
    update.cover_item_id = own?.item_id ?? null;
  } else if (choice?.kind === "upload") {
    const checked = await checkUploadedCover(db, ITEM_ASSETS_BUCKET, folder, choice.path);
    if (!checked.ok) return checked;
    Object.assign(update, checked.cover);
  } else if (choice?.kind !== "auto") return BAD_IMAGE;

  const { error } = await db
    .from("collections")
    .update(update)
    .eq("id", parsedId.data)
    .eq("user_id", user.id);
  if (error) {
    // Not in use after all, so it would only take up space.
    if (update.cover_path) await db.storage.from(ITEM_ASSETS_BUCKET).remove([update.cover_path]);
    return error.code === "22023"
      ? { ok: false, error: "Save your changes first, then choose a cover from them." }
      : failed("set cover", error);
  }
  // Earlier uploads aren't needed any more.
  if (current.cover_path || update.cover_path) {
    await removeCovers(db, ITEM_ASSETS_BUCKET, folder, update.cover_path ?? undefined);
    await removeOldCover(db, current.cover_path);
  }
  viewerDataChanged();
  return { ok: true };
}

/** A fresh, unguessable name for a new cover upload in the collection's folder. */
export async function newCoverPath(
  collectionId: string,
  ext: CoverExtension,
): Promise<OrganizeResult<{ path: string }>> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(collectionId);
  if (!parsedId.success || !COVER_EXTENSIONS.includes(ext)) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  if (!(await ownedCollection(db, user.id, parsedId.data))) return { ok: false, error: NOT_FOUND };
  return {
    ok: true,
    path: `${collectionCoverFolder(user.id, parsedId.data)}/cover-${randomUUID()}.${ext}`,
  };
}

/** How many saves smart rules match right now (for the rule builder's preview). */
export async function countSmartMatches(
  rules: unknown,
): Promise<OrganizeResult<{ count: number }>> {
  await requireUser();
  const parsed = smartRulesSchema.safeParse(rules);
  if (!parsed.success) return invalid(parsed.error);
  const db = await createClient();
  const { empty, args } = searchArgs(
    { state: "active" },
    defaultListParams,
    {
      rules: parsed.data,
    },
    { limit: 1, offset: 0 },
  );
  if (empty) return { ok: true, count: 0 };
  const { data, error } = await db.rpc("search_library", args);
  if (error) return failed("count smart matches", error);
  return { ok: true, count: Number(data?.[0]?.total ?? 0) };
}

export interface PickerItem {
  id: string;
  title: string;
  type: string;
  image: string | null;
  member: boolean;
}

/** Saves to choose from when adding to a collection (searchable, first 40). */
export async function searchSavesForCollection(
  collectionId: string,
  q: string,
): Promise<OrganizeResult<{ items: PickerItem[] }>> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(collectionId);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { args } = searchArgs(
    { state: "kept" },
    { ...defaultListParams, q: String(q ?? "").slice(0, 200) },
    {},
    { limit: 40, offset: 0 },
  );
  const [{ data: found, error }, { data: links }] = await Promise.all([
    db.rpc("search_library", args),
    db
      .from("collection_items")
      .select("item_id")
      .eq("collection_id", parsedId.data)
      .eq("user_id", user.id),
  ]);
  if (error) return failed("search saves", error);
  const ids = (found ?? []).map((row) => row.id);
  if (!ids.length) return { ok: true, items: [] };
  const { data: rows } = await db
    .from("items")
    .select("id, title, type, thumbnail_url, item_assets(id, kind)")
    .eq("user_id", user.id)
    .in("id", ids);
  const members = new Set((links ?? []).map((link) => link.item_id));
  const byId = new Map((rows ?? []).map((row) => [row.id, row]));
  return {
    ok: true,
    items: ids.flatMap((id) => {
      const row = byId.get(id);
      if (!row) return [];
      const thumb = row.item_assets?.find((asset) => asset.kind === "thumbnail");
      return [
        {
          id: row.id,
          title: row.title,
          type: row.type,
          image: thumb ? assetUrl(thumb.id) : row.thumbnail_url,
          member: members.has(row.id),
        },
      ];
    }),
  };
}

export interface CoverCandidate {
  id: string;
  title: string;
  image: string;
}

/** Saves in a collection that have an image, to choose a cover from. */
export async function getCoverCandidates(
  collectionId: string,
): Promise<OrganizeResult<{ items: CoverCandidate[] }>> {
  const user = await requireUser();
  const parsedId = idSchema.safeParse(collectionId);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { data: collection } = await db
    .from("collections")
    .select("id, kind, rules")
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!collection) return { ok: false, error: NOT_FOUND };
  const rules = collection.kind === "smart" ? smartRulesSchema.safeParse(collection.rules) : null;
  const { empty, args } = searchArgs(
    { state: rules ? "active" : "kept" },
    { ...defaultListParams, sort: "manual" },
    rules
      ? rules.success
        ? { rules: rules.data }
        : { rules: {} }
      : { collectionId: parsedId.data },
    { limit: 60, offset: 0 },
  );
  if (empty || (rules && !rules.success)) return { ok: true, items: [] };
  const { data: found, error } = await db.rpc("search_library", args);
  if (error) return failed("cover candidates", error);
  const ids = (found ?? []).map((row) => row.id);
  if (!ids.length) return { ok: true, items: [] };
  const { data: rows } = await db
    .from("items")
    .select("id, title, thumbnail_url, item_assets(id, kind)")
    .eq("user_id", user.id)
    .in("id", ids);
  const byId = new Map((rows ?? []).map((row) => [row.id, row]));
  return {
    ok: true,
    items: ids
      .flatMap((id) => {
        const row = byId.get(id);
        if (!row) return [];
        const thumb = row.item_assets?.find((asset) => asset.kind === "thumbnail");
        const image = thumb ? assetUrl(thumb.id) : row.thumbnail_url;
        return image ? [{ id: row.id, title: row.title, image }] : [];
      })
      .slice(0, 24),
  };
}
