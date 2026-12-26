import "server-only";
import { cache } from "react";
import { getViewerLikes } from "@/features/engagement/data";
import { getPublicProfile, getViewer } from "@/features/profile/data";
import { getFollowStatus } from "@/features/social/data";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { getOwnCopies } from "@/features/community/data";
import {
  getOwnPost,
  getPublicRecommendation,
  getSharedLocation,
  listOwnPublications,
} from "./data";

/** Everything someone has shared, for their own page of it. */
export async function readOwnPublications() {
  "use cache: private";
  keepForViewer("others");
  return listOwnPublications();
}

async function readPost(id: string) {
  "use cache: private";
  keepForViewer("others");
  const [recommendation, viewer, liked, copies] = await Promise.all([
    getPublicRecommendation(id),
    getViewer(),
    getViewerLikes([id]),
    getOwnCopies([id]),
  ]);
  if (!recommendation) return null;
  const [author, location] = await Promise.all([
    getPublicProfile(recommendation.author.username),
    recommendation.type === "place" ? getSharedLocation(id) : null,
  ]);
  const isOwner = Boolean(author) && viewer?.id === author?.id;
  const [status, own] = await Promise.all([
    author ? getFollowStatus(author.id) : null,
    isOwner ? getOwnPost(id) : null,
  ]);
  return {
    recommendation,
    viewer,
    authorId: author?.id ?? null,
    isOwner,
    /** What its owner needs to manage it; null for everyone else. */
    own,
    /** What the viewer has of the same thing in their own library. */
    copy: copies[id] ?? null,
    at: Date.now(),
    following: status?.isFollowing ?? false,
    liked: liked.includes(id),
    location,
  };
}

/**
 * A post's page as the viewer sees it, kept for them for a moment (see
 * `keepForViewer`). Asked for once, though its title needs it too. What people
 * say about it is read by itself (`readComments`).
 */
export const readRecommendation = cache(readPost);
