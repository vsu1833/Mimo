"use server";

import { redirect } from "next/navigation";
import { LOGIN_PATH } from "@/features/auth/routes";
import { isItemType } from "@/features/library/item-types";
import { getSessionUser, getViewer } from "@/features/profile/data";
import { getShown } from "@/features/publishing/data";
import { logger } from "@/lib/logger";
import { viewerDataOutdated } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnCopies, listDiscover, listFollowing, listNewer } from "./data";
import { keepPost } from "./keep";
import type { OwnCopy, PostPage } from "./types";

type Failure = { ok: false; error: string };

/** Which list: Discover, maybe of one kind of thing, or the people someone follows. */
export type PostList = { list: "discover"; type: string | null } | { list: "following" };

/** The next page of posts. */
export async function loadPosts(
  which: PostList,
  after: string | null,
): Promise<({ ok: true } & PostPage) | Failure> {
  try {
    const page =
      which?.list === "following"
        ? await listFollowing(after)
        : await listDiscover(isItemType(which?.type) ? which.type : null, after);
    return { ok: true, ...page };
  } catch (error) {
    logger.error("Community: loading posts failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return { ok: false, error: "Couldn't load more. Please try again." };
  }
}

/** The posts by people someone follows since `since`, newest first. */
export async function loadNewer(since: string): Promise<({ ok: true } & PostPage) | Failure> {
  try {
    return { ok: true, ...(await listNewer(since)) };
  } catch {
    return { ok: false, error: "Couldn't load new posts. Please try again." };
  }
}

/**
 * Adds what a post is about to the reader's own library or saves, unless it's
 * there already; either way they learn where it is. Private, like all of it.
 * Works for what's in somebody's public collection, too.
 */
export async function keepFromPost(
  postId: string,
): Promise<{ ok: true; copy: OwnCopy; existing: boolean; at: number } | Failure> {
  const user = await getSessionUser();
  if (!user) redirect(LOGIN_PATH);
  try {
    const [post, viewer] = await Promise.all([getShown(postId), getViewer()]);
    if (!post) return { ok: false, error: "That isn't shared anymore." };
    if (post.author.username === viewer?.username) {
      return { ok: false, error: "This is yours already." };
    }
    const { [post.id]: have } = await getOwnCopies([post.id]);
    if (have) return { ok: true, copy: have, existing: true, at: Date.now() };
    const copy = await keepPost(await createClient(), user.id, post);
    if (!copy) return { ok: false, error: "This can't be saved from here." };
    // The button says so already: the list it's in stays as it is.
    viewerDataOutdated();
    return { ok: true, copy, existing: false, at: Date.now() };
  } catch (error) {
    logger.error("Community: keeping from a post failed", {
      code: (error as { code?: string }).code,
      message: error instanceof Error ? error.message : undefined,
    });
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}
