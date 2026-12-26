import { createCountStore, createToggleStore } from "@/lib/toggle-store";
import { setLiked } from "./actions";
import type { PublicComment } from "./types";

/** Like state per recommendation, shared by every Like button on the page. */
export const likeStore = createToggleStore(async (id, on) => {
  const result = await setLiked(id, on);
  return result.ok ? { ok: true, on: result.liked, count: result.likes } : result;
});

/** Comment counts per recommendation, so cards agree with the page. */
export const commentCounts = createCountStore();

/** Comments written, changed or removed (null) here, and when, by the server's clock. */
const ownChanges = new Map<
  string,
  { publicationId: string; comment: PublicComment | null; at: number }
>();

export function commentChanged(
  publicationId: string,
  id: string,
  comment: PublicComment | null,
  at: number,
) {
  ownChanges.set(id, { publicationId, comment, at });
}

/**
 * The comments of a page that was read at `at`, with what was changed here
 * since. A page that's opened again may be the one from before.
 */
export function withOwnChanges(publicationId: string, comments: PublicComment[], at: number) {
  let list = comments;
  for (const [id, change] of ownChanges) {
    if (change.publicationId !== publicationId || change.at < at) continue;
    const { comment } = change;
    if (!comment) list = list.filter((one) => one.id !== id);
    else if (list.some((one) => one.id === id)) {
      list = list.map((one) => (one.id === id ? comment : one));
    } else list = [...list, comment];
  }
  return list;
}
