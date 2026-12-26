import type { Route } from "next";

/** Community opens with Discover, so there's something to read from the first day on. */
export const COMMUNITY_PATH = "/community" satisfies Route;
export const FOLLOWING_PATH = "/community/following" satisfies Route;
export const OWN_POSTS_PATH = "/community/yours" satisfies Route;

/** Pages that had an address of their own before Community was one place. */
export const MOVED_TO_COMMUNITY: Partial<Record<string, string>> = {
  "/feed": FOLLOWING_PATH,
  "/profile/recommendations": OWN_POSTS_PATH,
};
