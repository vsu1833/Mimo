import "server-only";
import { cacheLife, cacheTag, revalidateTag, updateTag } from "next/cache";

/**
 * Pages someone has opened, or is about to, are kept for a few minutes so that
 * going back and forth doesn't wait for the server again. They're kept in the
 * memory of that person's own browser and nowhere else: the functions that
 * read them say `"use cache: private"`, which never stores anything on the
 * server. (Next's development server does keep a copy for each person. It's
 * dropped by the functions below, but not by a change made in the database
 * itself: the next request still gets that copy, the one after it what's new.)
 */
const TAG = "viewer-data";

const KEEP_SECONDS = {
  /** Their own things, which only they change. */
  own: 240,
  /** What other people publish. */
  others: 90,
  /** What they're saying right now. Less than this, and a page can't be got ready for a click. */
  talk: 30,
} as const;

/**
 * At the top of a `"use cache: private"` function: how long a page may show
 * this again. Such a function isn't there before its own line, so what wraps
 * it (React's `cache`, say) goes below it.
 */
export function keepForViewer(whose: keyof typeof KEEP_SECONDS = "own") {
  cacheTag(TAG);
  cacheLife({ stale: KEEP_SECONDS[whose] });
}

/**
 * After a Server Action changed something: shows the page as it is now, and
 * forgets every other page that was kept.
 */
export function viewerDataChanged() {
  updateTag(TAG);
}

/**
 * After a like, a follow or a comment, which every button and count already
 * shows: pages opened from now on are read again, but this one isn't, so
 * nothing on it moves. Pages this browser has already don't hear of it:
 * `pagesOutdated` in `kept-pages.ts` is for those.
 */
export function viewerDataOutdated() {
  revalidateTag(TAG, { expire: 1 });
}
