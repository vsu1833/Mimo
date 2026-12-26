import "server-only";
import { getViewerLikes } from "@/features/engagement/data";
import { ITEM_STATUSES, isItemType, type ItemStatus } from "@/features/library/item-types";
import type { ItemType } from "@/features/library/item-types";
import type { ItemDetails } from "@/features/library/details";
import { getSessionUser } from "@/features/profile/data";
import { PUBLIC_COLUMNS } from "@/features/publishing/data";
import { toPublicRecommendation, type PublicRecommendation } from "@/features/publishing/types";
import { encodeCursor, parseCursor, parseTimestamp } from "@/lib/cursor";
import { inBatches } from "@/lib/in-batches";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { NO_CONTEXT, type OwnCopy, type PostPage, type PostsContext } from "./types";

/**
 * Community's posts, as the reader sees them. Everything comes from the public
 * views and functions (published posts, allow-listed columns, nobody the
 * reader blocked or was blocked by), read with their own session. Nothing here
 * can reach what somebody keeps to themselves.
 */

export const POSTS_PAGE = 12;
/** Most new posts shown at once by "Show new". */
const NEWER_MAX = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Parameters<typeof toPublicRecommendation>[0];

const EMPTY = (): PostPage => ({ ...NO_CONTEXT, posts: [], next: null, at: Date.now() });

/** Which of these authors the reader follows, and the id that takes to change it. */
async function getAuthors(userId: string, usernames: string[]): Promise<PostsContext["authors"]> {
  const db = await createClient();
  const { data: people, error } = await db
    .from("public_profiles")
    .select("id, username")
    .in("username", [...new Set(usernames)]);
  if (error) throw new Error(`Couldn't load who wrote these: ${error.message}`);
  const known = people.flatMap(({ id, username }) => (id && username ? [{ id, username }] : []));
  if (!known.length) return {};
  const { data: follows, error: followError } = await db
    .from("follows")
    .select("followed_id")
    .eq("follower_id", userId)
    .in(
      "followed_id",
      known.map(({ id }) => id),
    );
  if (followError) throw new Error(`Couldn't load who you follow: ${followError.message}`);
  const followed = new Set(follows.map((row) => row.followed_id));
  return Object.fromEntries(
    known.map(({ id, username }) => [username, { id, following: followed.has(id) }]),
  );
}

/** What the reader has in their own library already of what these posts are about. */
export async function getOwnCopies(ids: string[]): Promise<Record<string, OwnCopy>> {
  const wanted = ids.filter((id) => UUID.test(id));
  if (!wanted.length || !(await getSessionUser())) return {};
  const db = await createClient();
  const parts = await Promise.all(
    inBatches(wanted).map((batch) => db.rpc("own_copies", { p_ids: batch })),
  );
  const failed = parts.find((part) => part.error)?.error;
  if (failed) throw new Error(`Couldn't check your library: ${failed.message}`);
  return Object.fromEntries(
    parts
      .flatMap((part) => part.data ?? [])
      .flatMap((row) =>
        isItemType(row.item_type)
          ? [
              [
                row.publication_id,
                {
                  id: row.item_id,
                  type: row.item_type,
                  status: (ITEM_STATUSES as readonly string[]).includes(row.item_status)
                    ? (row.item_status as ItemStatus)
                    : "saved",
                },
              ],
            ]
          : [],
      ),
  );
}

/** What the reader likes, has and follows among these posts. */
export async function getPostsContext(posts: PublicRecommendation[]): Promise<PostsContext> {
  const user = await getSessionUser();
  if (!user || !posts.length) return NO_CONTEXT;
  const ids = posts.map(({ id }) => id);
  const [likedIds, copies, authors] = await Promise.all([
    getViewerLikes(ids),
    getOwnCopies(ids),
    getAuthors(
      user.id,
      posts.map(({ author }) => author.username),
    ),
  ]);
  return { likedIds, copies, authors };
}

type ContextOf = (posts: PublicRecommendation[]) => Promise<PostsContext>;

/** For where nothing about the reader is shown beside the posts. */
export const withoutContext: ContextOf = async () => NO_CONTEXT;

/** One row more than `size` was asked for, which tells whether there's more. */
async function toPage(
  rows: Row[],
  size: number,
  position: (last: Row) => string | null,
  contextOf: ContextOf = getPostsContext,
): Promise<PostPage> {
  const shown = rows.slice(0, size);
  const posts = shown.flatMap((row) => toPublicRecommendation(row) ?? []);
  const last = shown.at(-1);
  return {
    ...(await contextOf(posts)),
    posts,
    next: rows.length > size && last ? position(last) : null,
    at: Date.now(),
  };
}

// ----- Discover ----------------------------------------------------------------

/**
 * Where the next page of Discover starts: after how many, and as of when it was
 * ranked. Later pages use the same moment, so what's liked or posted in the
 * meantime can't shuffle a post onto two pages.
 */
const POSITION = /^(\d{1,4})\|(.+)$/;

export function parsePosition(value: string | null | undefined) {
  const [, offset, at] = POSITION.exec(value ?? "") ?? [];
  const asOf = parseTimestamp(at);
  return offset && asOf ? { offset: Number(offset), asOf } : null;
}

/**
 * Posts from everyone, best first: new ones, about what the reader is into and
 * has in their library, with something to say (`rank_recommendations`,
 * 'community'). It takes no follows to have something to read here.
 */
export async function listDiscover(
  type: ItemType | null = null,
  after?: string | null,
  contextOf?: ContextOf,
): Promise<PostPage> {
  if (!(await getSessionUser())) return EMPTY();
  const position = parsePosition(after);
  const offset = position?.offset ?? 0;
  const db = await createClient();
  const asOf = position?.asOf ?? new Date().toISOString();
  const { data, error } = await db
    .rpc("discover_recommendations", {
      p_sort: "community",
      p_types: type ? [type] : undefined,
      // The first page goes by the database's own clock, so nothing just
      // posted is missed if this server's runs behind.
      p_as_of: position?.asOf,
      p_limit: POSTS_PAGE + 1,
      p_offset: offset,
    })
    .select(PUBLIC_COLUMNS);
  if (error) throw new Error(`Couldn't load Community: ${error.message}`);
  return toPage(data, POSTS_PAGE, () => `${offset + POSTS_PAGE}|${asOf}`, contextOf);
}

// ----- Following ---------------------------------------------------------------

const cursorOf = (row: Row) =>
  row.published_at && row.id ? encodeCursor(row.published_at, row.id) : null;

/** What the people someone follows have posted, newest first. */
export async function listFollowing(
  before?: string | null,
  contextOf?: ContextOf,
): Promise<PostPage> {
  if (!(await getSessionUser())) return EMPTY();
  const db = await createClient();
  const cursor = parseCursor(before);
  const { data, error } = await db
    .rpc("following_posts", {
      p_before_at: cursor?.at,
      p_before_id: cursor?.id,
      p_limit: POSTS_PAGE + 1,
    })
    .select(PUBLIC_COLUMNS);
  if (error) throw new Error(`Couldn't load posts from people you follow: ${error.message}`);
  return toPage(data, POSTS_PAGE, cursorOf, contextOf);
}

/**
 * Posts by people someone follows since `since` (the newest one shown). When
 * there are more than fit at once, `next` continues below them: the older ones
 * in between haven't been shown, so the list has to start over from here.
 */
export async function listNewer(since: string): Promise<PostPage> {
  const after = parseTimestamp(since);
  if (!after || !(await getSessionUser())) return EMPTY();
  const db = await createClient();
  const { data, error } = await db
    .rpc("following_posts", { p_since: after, p_limit: NEWER_MAX + 1 })
    .select(PUBLIC_COLUMNS);
  if (error) throw new Error(`Couldn't load new posts: ${error.message}`);
  return toPage(data, NEWER_MAX, cursorOf);
}

/** How many of those there are. */
export async function countNewer(since: string): Promise<number> {
  const after = parseTimestamp(since);
  if (!after || !(await getSessionUser())) return 0;
  const db = await createClient();
  const { count, error } = await db
    .from("following_recommendations")
    .select("id", { count: "exact", head: true })
    .gt("published_at", after);
  if (error) throw new Error(`Couldn't check for new posts: ${error.message}`);
  return count ?? 0;
}

/** How many people someone follows, to tell why there's nothing to show. */
export async function countFollowing(): Promise<number> {
  const user = await getSessionUser();
  if (!user) return 0;
  const db = await createClient();
  const { count, error } = await db
    .from("follows")
    .select("id", { count: "exact", head: true })
    .eq("follower_id", user.id);
  if (error) throw new Error(`Couldn't load who you follow: ${error.message}`);
  return count ?? 0;
}

// ----- The same film, book or place -------------------------------------------

/** What a post or an item is about, as far as that takes to recognise it elsewhere. */
export interface Subject {
  type: ItemType;
  title: string;
  details: ItemDetails;
  url: string | null;
}

/** What others say about one film, show, book, game, place or recipe. */
export async function listPostsAbout(
  { type, title, details, url }: Subject,
  { except = null, limit = 6 }: { except?: string | null; limit?: number } = {},
): Promise<{ posts: PublicRecommendation[]; more: boolean }> {
  const db = await createClient();
  const { data, error } = await db
    .rpc("posts_about", {
      p_type: type,
      p_title: title,
      p_details: details as Json,
      p_url: url ?? undefined,
      p_except: except ?? undefined,
      p_limit: limit + 1,
    })
    .select(PUBLIC_COLUMNS);
  if (error) throw new Error(`Couldn't load what others say: ${error.message}`);
  return {
    posts: data.slice(0, limit).flatMap((row) => toPublicRecommendation(row) ?? []),
    more: data.length > limit,
  };
}
