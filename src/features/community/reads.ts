import "server-only";
import { getViewerLikes } from "@/features/engagement/data";
import type { ItemType } from "@/features/library/item-types";
import { keepForViewer } from "@/lib/server/viewer-cache";
import {
  countFollowing,
  listDiscover,
  listFollowing,
  listPostsAbout,
  withoutContext,
  type Subject,
} from "./data";

/**
 * The first page of each of Community's lists, kept for the reader for a
 * moment (see `keepForViewer`), so coming back from a post is immediate.
 */

export async function readDiscover(type: ItemType | null) {
  "use cache: private";
  keepForViewer("others");
  return listDiscover(type);
}

export async function readFollowing() {
  "use cache: private";
  keepForViewer("others");
  const [page, following] = await Promise.all([listFollowing(), countFollowing()]);
  return { page, following };
}

/** How many posts Home has room for, from how many it's a row, and at most by one person. */
const HOME_POSTS = 8;
const HOME_ENOUGH = 4;
const HOME_EACH = 3;
const LATELY_MS = 30 * 24 * 60 * 60 * 1000;

/** A few for Home: from the people someone follows if there's enough new, or from everyone. */
export async function readForHome() {
  "use cache: private";
  keepForViewer("others");
  const followed = await listFollowing(null, withoutContext);
  const since = Date.now() - LATELY_MS;
  const by = new Map<string, number>();
  const lately = followed.posts.filter(({ publishedAt, author: { username } }) => {
    if (!(Date.parse(publishedAt ?? "") > since)) return false;
    by.set(username, (by.get(username) ?? 0) + 1);
    return by.get(username)! <= HOME_EACH;
  });
  const following = lately.length >= HOME_ENOUGH;
  const all = following ? lately : (await listDiscover(null, null, withoutContext)).posts;
  const posts = all.slice(0, HOME_POSTS);
  return { posts, likedIds: await getViewerLikes(posts.map(({ id }) => id)), following };
}

export async function readPostsAbout(
  subject: Subject,
  options: { except?: string | null; limit?: number },
) {
  "use cache: private";
  keepForViewer("others");
  return listPostsAbout(subject, options);
}
