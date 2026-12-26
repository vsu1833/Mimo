import {
  isLibraryType,
  itemTypeMeta,
  statusLabel,
  type ItemStatus,
  type ItemType,
} from "@/features/library/item-types";
import type { PublicRecommendation } from "@/features/publishing/types";

/** What the reader has of the thing a post is about: their own item, private as ever. */
export interface OwnCopy {
  id: string;
  type: ItemType;
  status: ItemStatus;
}

/** What the reader has to do with the posts on a page. */
export interface PostsContext {
  likedIds: string[];
  /** By post. */
  copies: Record<string, OwnCopy>;
  /** By username. */
  authors: Record<string, { id: string; following: boolean }>;
}

export interface PostPage extends PostsContext {
  posts: PublicRecommendation[];
  /** Pass back to load the next page; null when there's no more. */
  next: string | null;
  /** When it was read (ms), so "2 hr ago" is the same on the server and in the browser. */
  at: number;
}

export const NO_CONTEXT: PostsContext = { likedIds: [], copies: {}, authors: {} };

/**
 * What somebody else's post can become in the reader's own account: something
 * on a shelf, a saved link, or a quote. A person's own picture, file or note
 * can't: that's theirs.
 */
export function keepAs(
  post: Pick<PublicRecommendation, "type" | "sourceUrl">,
): "shelf" | "link" | "quote" | null {
  if (isLibraryType(post.type)) return "shelf";
  if (post.type === "quote") return "quote";
  return post.sourceUrl ? "link" : null;
}

/** What the button to do that says: "Want to watch", or "Save". */
export const keepLabel = (type: ItemType) =>
  (isLibraryType(type) && statusLabel(type, "saved")) || "Save";

/** What it says once they have it: "On your list", "Watched", "Saved". */
export const keptLabel = ({ type, status }: Pick<OwnCopy, "type" | "status">) =>
  isLibraryType(type)
    ? status === "saved"
      ? "On your list"
      : (statusLabel(type, status) ?? "In your library")
    : "Saved";

/** Where it can be found from then on, for the message that says so. */
export const keptPlace = (type: ItemType) =>
  isLibraryType(type) ? itemTypeMeta[type].plural : "Saved";
