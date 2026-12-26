"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { LOGIN_PATH } from "@/features/auth/routes";
import { setCollectionCover, type CoverChoice } from "@/features/library/organize-actions";
import { getSessionUser } from "@/features/profile/data";
import type { PublicRecommendation } from "@/features/publishing/types";
import { moderationRefusal } from "@/features/safety/types";
import { logger } from "@/lib/logger";
import { pageStart } from "@/lib/paging";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import {
  getOwnGuide,
  listPublicGuides,
  searchRecommendations,
  type GuideFilter,
  type GuidePage,
} from "./data";
import { tidyPicks } from "./picks";
import { guideIdSchema, saveGuideSchema, type SaveGuideInput } from "./schema";
import type { OwnGuide } from "./types";

/**
 * Arranging what others see in a collection. Every action checks the session,
 * validates its input and only touches the signed-in owner's rows; the
 * database checks again (Row Level Security, constraints and `save_guide`).
 * Making a collection, and who can see it, is up to the library
 * (`organize-actions`); showing a private save in one is up to
 * `share-actions`.
 */

export type SaveGuideResult =
  { ok: true; guide: OwnGuide } | { ok: false; error: string; conflict?: boolean };

const GENERIC_ERROR = "Something went wrong on our side. Please try again.";
const NOT_FOUND = "That collection no longer exists. It may have been deleted in another window.";

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

function failed(action: string, error: { code?: string; hint?: string | null }) {
  const refused = moderationRefusal(error);
  if (refused) return { ok: false as const, error: refused };
  logger.error(`Guides: ${action} failed`, { code: error.code });
  return { ok: false as const, error: GENERIC_ERROR };
}

function firstIssue(error: z.ZodError) {
  return error.issues[0]?.message ?? "Check what you entered.";
}

/** Saves the title, description, sections, entries, notes and order together. */
export async function saveGuide(id: string, input: SaveGuideInput): Promise<SaveGuideResult> {
  const user = await requireUser();
  const parsedId = guideIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const parsed = saveGuideSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const values = parsed.data;

  const db = await createClient();
  const { error } = await db.rpc("save_guide", {
    p_guide_id: parsedId.data,
    p_revision: values.revision,
    p_title: values.title,
    p_description: values.description ?? "",
    p_sections: values.sections,
    p_entries: values.entries.map((entry) => ({
      id: entry.id,
      publication_id: entry.publicationId,
      section_id: entry.sectionId,
      note: entry.note,
    })),
  });
  if (error) {
    if (error.code === "PT409") {
      return {
        ok: false,
        conflict: true,
        error: "This collection was changed in another window. Reload to get the latest version.",
      };
    }
    if (error.code === "P0002") {
      return {
        ok: false,
        error:
          error.hint === "unavailable"
            ? "One of the posts you added isn't in Community any more. Remove it and save again."
            : NOT_FOUND,
      };
    }
    return failed("saving", error);
  }
  const guide = await getOwnGuide(parsedId.data);
  if (!guide) return { ok: false, error: NOT_FOUND };
  after(() => tidyPicks(db, user.id));
  viewerDataChanged();
  return { ok: true, guide };
}

/** Sets the collection's cover, and gives back what others see of it now. */
export async function setGuideCover(id: string, cover: CoverChoice): Promise<SaveGuideResult> {
  const result = await setCollectionCover(id, cover);
  if (!result.ok) return result;
  const guide = await getOwnGuide(id);
  return guide ? { ok: true, guide } : { ok: false, error: NOT_FOUND };
}

// -----------------------------------------------------------------------------
// Lists
// -----------------------------------------------------------------------------

const searchSchema = z.object({
  query: z.string().max(200),
  mine: z.boolean(),
  offset: z.number().int().min(0).max(10000),
});

/** Posts to put in a collection. */
export async function findRecommendations(input: {
  query: string;
  mine: boolean;
  offset: number;
}): Promise<
  | { ok: true; recommendations: PublicRecommendation[]; hasMore: boolean }
  | { ok: false; error: string }
> {
  await requireUser();
  const parsed = searchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Try a shorter search." };
  try {
    return {
      ok: true,
      ...(await searchRecommendations({ ...parsed.data, offset: pageStart(parsed.data.offset) })),
    };
  } catch {
    return failed("searching recommendations", {});
  }
}

const listSchema = z.object({
  username: z
    .string()
    .regex(/^[a-z0-9_]{3,30}$/)
    .nullable(),
  sort: z.enum(["recent", "popular"]),
  offset: z.number().int().min(0).max(10000),
});

/** The next page of public collections. Works signed out. */
export async function loadPublicGuides(
  input: Required<Pick<GuideFilter, "sort" | "offset">> & { username: string | null },
): Promise<({ ok: true } & GuidePage) | { ok: false; error: string }> {
  const parsed = listSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those collections couldn't be loaded." };
  try {
    return {
      ok: true,
      ...(await listPublicGuides({ ...parsed.data, offset: pageStart(parsed.data.offset) })),
    };
  } catch {
    return failed("loading collections", {});
  }
}
