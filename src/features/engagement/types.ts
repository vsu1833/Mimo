import { profileImageUrl } from "@/features/profile/types";
import { encodeCursor } from "@/lib/cursor";
import type { Tables } from "@/lib/supabase/database.types";

/** Longest comment, in characters (also enforced by the database). */
export const COMMENT_MAX = 1000;
/** Comments loaded at a time. */
export const COMMENTS_PAGE = 20;

/** A public comment on a recommendation. Plain text, never HTML. */
export interface PublicComment {
  id: string;
  body: string;
  /** ISO 8601. */
  createdAt: string;
  /** ISO 8601, when the author changed the text. */
  editedAt: string | null;
  author: { username: string; displayName: string; avatarUrl: string | null };
}

export interface CommentPage {
  comments: PublicComment[];
  /** Pass back to load the next page; null when there's no more. */
  next: string | null;
}

export const COMMENT_COLUMNS =
  "id, body, created_at, edited_at, author_username, author_display_name, author_avatar_path";

type CommentRow = Pick<
  Tables<"public_comments">,
  | "id"
  | "body"
  | "created_at"
  | "edited_at"
  | "author_username"
  | "author_display_name"
  | "author_avatar_path"
>;

export function toPublicComment(row: CommentRow): PublicComment | null {
  if (!row.id || !row.body || !row.created_at || !row.author_username) return null;
  return {
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    author: {
      username: row.author_username,
      displayName: row.author_display_name ?? row.author_username,
      avatarUrl: profileImageUrl(row.author_avatar_path),
    },
  };
}

/** "Load more" position after a comment. */
export function commentCursor(comment: Pick<PublicComment, "createdAt" | "id">) {
  return encodeCursor(comment.createdAt, comment.id);
}

/**
 * Cleans comment text the way the database stores it: Windows line breaks
 * become plain ones, control characters (other than line breaks and tabs)
 * are dropped and the ends are trimmed.
 */
export function normalizeComment(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();
}

/** Characters as the database counts them (an emoji is one, not two). */
export function commentLength(text: string) {
  return [...normalizeComment(text)].length;
}

/** A validation message for comment text, or null when it's fine. */
export function commentProblem(text: string) {
  const body = normalizeComment(text);
  if (!body) return "Write something first.";
  if (commentLength(body) > COMMENT_MAX) {
    return `Comments can be up to ${COMMENT_MAX.toLocaleString("en-US")} characters.`;
  }
  return null;
}
