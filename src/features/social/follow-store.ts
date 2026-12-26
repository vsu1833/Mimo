import { pagesOutdated } from "@/lib/kept-pages";
import { createToggleStore } from "@/lib/toggle-store";
import { setFollowing } from "./actions";

/**
 * Client-side follow state, shared by every Follow button and follower count
 * on the page, so they agree with each other at once. Rapid clicks settle on
 * the last click (see `createToggleStore`).
 */

export interface FollowEntry {
  following: boolean;
  /** Their follower count, when known. */
  followers: number | null;
  pending: boolean;
}

export type FollowOutcome =
  { ok: true; following: boolean } | { ok: false; error: string; signIn?: boolean };

const store = createToggleStore(async (id, on) => {
  const result = await setFollowing(id, on);
  if (result.ok) pagesOutdated();
  return result.ok ? { ok: true, on: result.following, count: result.followers } : result;
});

/** Forgets local follow state, after something else (blocking) changed follows. */
export const clearFollows = store.clear;

/** Follow state for one person, or undefined until someone acts on it. */
export function useFollowEntry(profileId: string): FollowEntry | undefined {
  const entry = store.useEntry(profileId);
  return entry && { following: entry.on, followers: entry.count, pending: entry.pending };
}

/**
 * Follows (true) or unfollows (false) someone. `known` is what the page
 * rendered. Resolves with the outcome for the click that started the request,
 * and null for clicks that only updated what's wanted.
 */
export async function requestFollow(
  profileId: string,
  follow: boolean,
  known: { following: boolean; followers: number | null },
): Promise<FollowOutcome | null> {
  const outcome = await store.request(profileId, follow, {
    on: known.following,
    count: known.followers,
  });
  if (!outcome || !outcome.ok) return outcome;
  return { ok: true, following: outcome.on };
}
