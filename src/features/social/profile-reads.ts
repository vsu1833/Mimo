import "server-only";
import { cache } from "react";
import { getViewerLikes } from "@/features/engagement/data";
import { countPublicGuides, listPublicGuides } from "@/features/guides/data";
import { countProfileMaps, listProfileMaps } from "@/features/maps/data";
import { getPublicProfile, getViewer, requireViewer } from "@/features/profile/data";
import type { Profile } from "@/features/profile/types";
import { listOwnPublications } from "@/features/publishing/data";
import { keepForViewer } from "@/lib/server/viewer-cache";
import {
  getFollowStatus,
  getProfileCounts,
  getRecommendationTypeCounts,
  getTasteBoard,
  listConnections,
  listRecommendationsPage,
} from "./data";
import type { ConnectionDirection } from "./people";

/** What a profile reads, kept for the viewer for a moment (see `keepForViewer`). */

/** Everything a person shows to everyone. */
async function getShown(username: string) {
  const [board, types, page, guides, guideCount, maps, mapCount] = await Promise.all([
    getTasteBoard(username),
    getRecommendationTypeCounts(username),
    listRecommendationsPage(username),
    listPublicGuides({ username }),
    countPublicGuides(username),
    listProfileMaps(username),
    countProfileMaps(username),
  ]);
  const likedIds = await getViewerLikes(page.recommendations.map((rec) => rec.id));
  return { board, types, page, likedIds, guides, guideCount, maps, mapCount };
}

async function readProfile(username: string) {
  "use cache: private";
  keepForViewer("others");
  const [profile, viewer, shown] = await Promise.all([
    getPublicProfile(username),
    getViewer(),
    getShown(username),
  ]);
  if (!profile) return null;
  const [counts, status] = await Promise.all([
    getProfileCounts(profile.id),
    getFollowStatus(profile.id),
  ]);
  return {
    profile,
    counts,
    status,
    signedIn: Boolean(viewer),
    isOwner: viewer?.id === profile.id,
    ...shown,
  };
}

/**
 * Someone's public profile, or null when there's none the viewer may see.
 * Asked for once, though its title needs it too.
 */
export const readPublicProfile = cache(readProfile);

/**
 * The signed-in person's own profile, with what they could put on their Taste
 * Board.
 */
export async function readOwnProfile() {
  "use cache: private";
  keepForViewer("others");
  const viewer = await requireViewer();
  const [shown, publications, counts] = await Promise.all([
    getShown(viewer.username),
    listOwnPublications(),
    getProfileCounts(viewer.id),
  ]);
  const published = publications.filter((publication) => publication.status === "published");
  return {
    viewer,
    counts,
    ...shown,
    options: published.map(({ id, title, type, cover }) => ({ id, title, type, cover })),
    boardIds: published
      .filter((publication) => publication.featuredPosition !== null)
      .sort((a, b) => (a.featuredPosition ?? 0) - (b.featuredPosition ?? 0))
      .map((publication) => publication.id),
  };
}

/** Who follows someone or whom they follow, and what the viewer has to do with them. */
export async function readConnections(
  profile: Pick<Profile, "id" | "username">,
  direction: ConnectionDirection,
  query: string,
) {
  "use cache: private";
  keepForViewer("others");
  const [viewer, counts, page, status] = await Promise.all([
    getViewer(),
    getProfileCounts(profile.id),
    listConnections(profile.username, direction, { query }),
    getFollowStatus(profile.id),
  ]);
  return { viewerId: viewer?.id ?? null, counts, page, status };
}
