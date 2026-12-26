"use server";

import { z } from "zod";
import { getViewerLikes } from "@/features/engagement/data";
import { isItemType } from "@/features/library/item-types";
import { getSessionUser, getViewer } from "@/features/profile/data";
import { interestIds } from "@/features/profile/interests";
import { isAccountRestricted } from "@/features/safety/data";
import { RESTRICTED_ACCOUNT } from "@/features/safety/types";
import { logger } from "@/lib/logger";
import { pageStart } from "@/lib/paging";
import { viewerDataChanged, viewerDataOutdated } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import {
  discoverPeople,
  getProfileCounts,
  listConnections,
  listRecommendationsPage,
  type PeoplePage,
  type RecommendationPage,
} from "./data";
import { CONNECTION_DIRECTIONS, DISCOVER_SORTS, PEOPLE_QUERY_MAX, TASTE_BOARD_MAX } from "./people";

/**
 * Following and the Taste Board. Every action checks the session and
 * validates its input; the database checks again (Row Level Security,
 * constraints, `can_follow`), so a request can only ever change the signed-in
 * user's own follows and board.
 */

export type FollowResult =
  | { ok: true; following: boolean; followers: number }
  | { ok: false; error: string; signIn?: boolean };

export type BoardResult = { ok: true } | { ok: false; error: string };

const GENERIC_ERROR = "Something went wrong on our side. Please try again.";

const profileIdSchema = z.uuid();
const usernameSchema = z.string().regex(/^[a-z0-9_]{3,30}$/);
const offsetSchema = z.number().int().min(0).max(10000);
const querySchema = z.string().max(200).optional();

function failed(action: string, error: { code?: string; message?: string }) {
  logger.error(`Social: ${action} failed`, { code: error.code });
  return { ok: false as const, error: GENERIC_ERROR };
}

/**
 * Follows or unfollows someone. Idempotent: asking for the state you're
 * already in succeeds, so repeated clicks and parallel requests settle on
 * the last request, and the unique pair constraint makes duplicates
 * impossible.
 */
export async function setFollowing(profileId: string, follow: boolean): Promise<FollowResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Sign in to follow people.", signIn: true };
  const id = profileIdSchema.safeParse(profileId);
  if (!id.success || typeof follow !== "boolean") {
    return { ok: false, error: "That profile isn't available." };
  }
  if (id.data === user.id) return { ok: false, error: "You can't follow yourself." };

  const supabase = await createClient();
  if (follow) {
    const { error } = await supabase.from("follows").insert({ followed_id: id.data });
    // 23505: already following (a repeated click or another tab).
    if (error && error.code !== "23505") {
      if (error.code === "PT429") {
        return { ok: false, error: "You're following people too quickly. Try again later." };
      }
      // 42501: Row Level Security said no (profile not public, or not set up yet).
      if (error.code === "42501" || error.code === "23503") {
        const viewer = await getViewer();
        return {
          ok: false,
          error: viewer?.onboarded
            ? (await isAccountRestricted())
              ? RESTRICTED_ACCOUNT
              : "That profile isn't available."
            : "Finish setting up your profile before following people.",
        };
      }
      return failed("following", error);
    }
  } else {
    const { error } = await supabase
      .from("follows")
      .delete()
      .eq("follower_id", user.id)
      .eq("followed_id", id.data);
    if (error) return failed("unfollowing", error);
  }

  viewerDataOutdated();
  // Report the stored state, not the request, so the button shows the truth.
  const [{ data: row, error: readError }, counts] = await Promise.all([
    supabase
      .from("follows")
      .select("id")
      .eq("follower_id", user.id)
      .eq("followed_id", id.data)
      .maybeSingle(),
    getProfileCounts(id.data),
  ]);
  if (readError) return failed("reading follow state", readError);
  return { ok: true, following: Boolean(row), followers: counts.followers };
}

const connectionsInput = z.object({
  username: usernameSchema,
  direction: z.enum(CONNECTION_DIRECTIONS),
  query: querySchema,
  offset: offsetSchema,
});

/** The next page of a followers or following list. */
export async function loadConnections(
  username: string,
  direction: string,
  query: string | undefined,
  offset: number,
): Promise<({ ok: true } & PeoplePage) | { ok: false; error: string }> {
  const input = connectionsInput.safeParse({ username, direction, query, offset });
  if (!input.success) return { ok: false, error: "That list isn't available." };
  try {
    const page = await listConnections(input.data.username, input.data.direction, {
      query: input.data.query,
      offset: pageStart(input.data.offset),
    });
    return { ok: true, ...page };
  } catch (error) {
    return failed("loading a list", error as { code?: string });
  }
}

const discoverInput = z.object({
  query: z
    .string()
    .max(PEOPLE_QUERY_MAX * 2)
    .optional(),
  interest: z.enum(interestIds).nullable().optional(),
  sort: z.enum(DISCOVER_SORTS),
  offset: offsetSchema,
});

/** The next page of people in Explore, which anyone can browse. */
export async function loadPeople(
  options: { query?: string; interest?: string | null; sort: string },
  offset: number,
): Promise<({ ok: true } & PeoplePage) | { ok: false; error: string }> {
  const input = discoverInput.safeParse({ ...options, offset });
  if (!input.success) return { ok: false, error: "Those filters aren't valid." };
  try {
    return {
      ok: true,
      ...(await discoverPeople({ ...input.data, offset: pageStart(input.data.offset) })),
    };
  } catch (error) {
    return failed("loading people", error as { code?: string });
  }
}

const recommendationsInput = z.object({
  username: usernameSchema,
  type: z
    .string()
    .nullable()
    .refine((value) => value === null || isItemType(value)),
  offset: offsetSchema,
});

/** A page of someone's published recommendations, optionally one type. */
export async function loadProfileRecommendations(
  username: string,
  type: string | null,
  offset: number,
): Promise<({ ok: true; likedIds: string[] } & RecommendationPage) | { ok: false; error: string }> {
  const input = recommendationsInput.safeParse({ username, type, offset });
  if (!input.success) return { ok: false, error: "Those filters aren't valid." };
  const kind = input.data.type;
  try {
    const page = await listRecommendationsPage(input.data.username, {
      type: kind && isItemType(kind) ? kind : null,
      offset: pageStart(input.data.offset),
    });
    const likedIds = await getViewerLikes(page.recommendations.map((rec) => rec.id));
    return { ok: true, likedIds, ...page };
  } catch (error) {
    return failed("loading recommendations", error as { code?: string });
  }
}

// -----------------------------------------------------------------------------
// Taste Board
// -----------------------------------------------------------------------------

const boardSchema = z.array(profileIdSchema).max(TASTE_BOARD_MAX);

function boardError(error: { code?: string; message?: string }) {
  if (error.code === "22023" || error.code === "P0002") {
    return {
      ok: false as const,
      error:
        error.code === "P0002"
          ? "Only your own shared posts can go on your Taste Board. Refresh and try again."
          : (error.message ?? GENERIC_ERROR),
    };
  }
  return failed("saving the Taste Board", error);
}

/** Replaces the signed-in user's Taste Board, in this order. */
export async function saveTasteBoard(ids: string[]): Promise<BoardResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Sign in to edit your Taste Board." };
  const input = boardSchema.safeParse(ids);
  if (!input.success) {
    return { ok: false, error: `Pick up to ${TASTE_BOARD_MAX} posts.` };
  }
  if (new Set(input.data).size !== input.data.length) {
    return { ok: false, error: "Each post can appear only once." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_taste_board", { p_ids: input.data });
  if (error) return boardError(error);
  viewerDataChanged();
  return { ok: true };
}

/** Adds one of the user's published recommendations to their board, or takes it off. */
export async function setFeatured(publicationId: string, featured: boolean): Promise<BoardResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Sign in to edit your Taste Board." };
  const id = profileIdSchema.safeParse(publicationId);
  if (!id.success || typeof featured !== "boolean") {
    return { ok: false, error: "That post no longer exists." };
  }
  const supabase = await createClient();
  if (featured) {
    const { count, error: countError } = await supabase
      .from("publications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .not("featured_position", "is", null)
      .neq("id", id.data);
    if (countError) return failed("reading the Taste Board", countError);
    if ((count ?? 0) >= TASTE_BOARD_MAX) {
      return {
        ok: false,
        error: `Your Taste Board is full (${TASTE_BOARD_MAX}). Remove something first.`,
      };
    }
  }
  const { error } = await supabase.rpc("feature_recommendation", {
    p_id: id.data,
    p_featured: featured,
  });
  if (error) return boardError(error);
  viewerDataChanged();
  return { ok: true };
}
