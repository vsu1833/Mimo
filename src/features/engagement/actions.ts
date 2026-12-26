"use server";

import { z } from "zod";
import { getViewer } from "@/features/profile/data";
import { isAccountRestricted } from "@/features/safety/data";
import { RESTRICTED_ACCOUNT } from "@/features/safety/types";
import { viewerDataOutdated } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { getEngagementCounts, listComments } from "./data";
import { commentProblem, normalizeComment, type CommentPage, type PublicComment } from "./types";

/**
 * Likes and comments. Every rule is enforced by the database (one like per
 * person, only your own likes and comments, only on published
 * recommendations, owners may remove comments on theirs); these actions
 * validate input, explain failures and return fresh counts.
 */

type Failure = { ok: false; error: string; signIn?: boolean };

const idSchema = z.uuid();
const SIGN_IN: Failure = { ok: false, error: "Sign in to join in.", signIn: true };
const UNAVAILABLE = "This post isn't available anymore.";

/** Explains a refused write: unfinished profile, restricted account, or it's gone. */
async function refusal(viewer: { onboarded: boolean }, action: string): Promise<Failure> {
  if (!viewer.onboarded)
    return { ok: false, error: `Finish setting up your profile to ${action}.` };
  if (await isAccountRestricted()) return { ok: false, error: RESTRICTED_ACCOUNT };
  return { ok: false, error: UNAVAILABLE };
}

export type LikeResult = { ok: true; liked: boolean; likes: number | null } | Failure;

/** Likes (true) or unlikes (false) a recommendation. Idempotent. */
export async function setLiked(publicationId: string, like: boolean): Promise<LikeResult> {
  if (!idSchema.safeParse(publicationId).success || typeof like !== "boolean") {
    return { ok: false, error: UNAVAILABLE };
  }
  const viewer = await getViewer();
  if (!viewer) return SIGN_IN;
  const supabase = await createClient();

  if (like) {
    const { error } = await supabase
      .from("recommendation_likes")
      .insert({ publication_id: publicationId });
    // 23505: already liked, which is what was asked for.
    if (error && error.code !== "23505") {
      if (error.code === "42501" || error.code === "23503") return refusal(viewer, "like this");
      return { ok: false, error: "Couldn't save your like. Please try again." };
    }
  } else {
    const { error } = await supabase
      .from("recommendation_likes")
      .delete()
      .eq("publication_id", publicationId)
      .eq("user_id", viewer.id);
    if (error) return { ok: false, error: "Couldn't remove your like. Please try again." };
  }

  viewerDataOutdated();
  const counts = await getEngagementCounts(publicationId);
  return { ok: true, liked: like, likes: counts?.likes ?? null };
}

export type CommentResult =
  { ok: true; comment: PublicComment; count: number | null; at: number } | Failure;

function bodyProblem(body: unknown): string | null {
  if (typeof body !== "string") return "Write something first.";
  return commentProblem(body);
}

async function commentFailure(
  code: string | undefined,
  viewer: { onboarded: boolean },
): Promise<Failure> {
  if (code === "PT429") {
    return { ok: false, error: "You're commenting too quickly. Give it a minute." };
  }
  if (code === "23514")
    return { ok: false, error: "That comment can't be saved. Check its length." };
  if (code === "42501" || code === "23503") return refusal(viewer, "comment");
  return { ok: false, error: "Couldn't save your comment. Please try again." };
}

/** Adds a comment as the signed-in user. */
export async function addComment(publicationId: string, body: string): Promise<CommentResult> {
  if (!idSchema.safeParse(publicationId).success) return { ok: false, error: UNAVAILABLE };
  const problem = bodyProblem(body);
  if (problem) return { ok: false, error: problem };
  const viewer = await getViewer();
  if (!viewer) return SIGN_IN;
  if (!viewer.onboarded) return refusal(viewer, "comment");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recommendation_comments")
    .insert({ publication_id: publicationId, body: normalizeComment(body) })
    .select("id, body, created_at, edited_at")
    .single();
  if (error || !data) return commentFailure(error?.code, viewer);

  viewerDataOutdated();
  const counts = await getEngagementCounts(publicationId);
  return {
    ok: true,
    comment: {
      id: data.id,
      body: data.body,
      createdAt: data.created_at,
      editedAt: data.edited_at,
      author: {
        username: viewer.username,
        displayName: viewer.displayName,
        avatarUrl: viewer.avatarUrl,
      },
    },
    count: counts?.comments ?? null,
    at: Date.now(),
  };
}

export type EditResult = { ok: true; body: string; editedAt: string | null; at: number } | Failure;

/** Changes the text of one of your own comments. */
export async function editComment(commentId: string, body: string): Promise<EditResult> {
  if (!idSchema.safeParse(commentId).success) {
    return { ok: false, error: "That comment isn't available." };
  }
  const problem = bodyProblem(body);
  if (problem) return { ok: false, error: problem };
  const viewer = await getViewer();
  if (!viewer) return SIGN_IN;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recommendation_comments")
    .update({ body: normalizeComment(body) })
    .eq("id", commentId)
    .eq("user_id", viewer.id)
    .select("body, edited_at");
  if (error) return commentFailure(error.code, viewer);
  const row = data?.[0];
  if (!row) return { ok: false, error: "You can only edit your own comments." };
  return { ok: true, body: row.body, editedAt: row.edited_at, at: Date.now() };
}

export type DeleteResult = { ok: true; count: number | null; at: number } | Failure;

/** Deletes your own comment, or any comment on your own recommendation. */
export async function deleteComment(commentId: string): Promise<DeleteResult> {
  if (!idSchema.safeParse(commentId).success) {
    return { ok: false, error: "That comment isn't available." };
  }
  const viewer = await getViewer();
  if (!viewer) return SIGN_IN;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recommendation_comments")
    .delete()
    .eq("id", commentId)
    .select("publication_id");
  if (error) return { ok: false, error: "Couldn't delete that comment. Please try again." };
  const row = data?.[0];
  if (!row) return { ok: false, error: "You can't delete that comment." };
  viewerDataOutdated();
  const counts = await getEngagementCounts(row.publication_id);
  return { ok: true, count: counts?.comments ?? null, at: Date.now() };
}

/** The next page of comments. */
export async function loadComments(
  publicationId: string,
  after: string | null,
): Promise<({ ok: true } & CommentPage) | Failure> {
  if (!idSchema.safeParse(publicationId).success) return { ok: false, error: UNAVAILABLE };
  try {
    return { ok: true, ...(await listComments(publicationId, after)) };
  } catch {
    return { ok: false, error: "Couldn't load more comments. Please try again." };
  }
}
