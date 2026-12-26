"use server";

import { z } from "zod";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import {
  REPORT_DETAILS_MAX,
  reportProblem,
  reportReasonIds,
  REVIEW_MESSAGE_MAX,
  TARGET_TYPES,
  type Preferences,
} from "./types";

/**
 * Blocking, reporting, review requests and preferences. The database makes
 * every decision (who may do what, limits, duplicates); these validate input
 * and explain what happened.
 */

export type SafetyResult = { ok: true } | { ok: false; error: string };

const GENERIC_ERROR = "Something went wrong on our side. Please try again.";

function failed(action: string, error: { code?: string }): { ok: false; error: string } {
  logger.error(`Safety: ${action} failed`, { code: error.code });
  return { ok: false, error: GENERIC_ERROR };
}

const usernameSchema = z.string().regex(/^[a-z0-9_]{3,30}$/);

/** Blocks or unblocks someone. Asking for the current state is fine. */
export async function setBlocked(username: string, blocked: boolean): Promise<SafetyResult> {
  if (!(await getSessionUser())) return { ok: false, error: "Sign in to block people." };
  const name = usernameSchema.safeParse(username);
  if (!name.success || typeof blocked !== "boolean") {
    return { ok: false, error: "That profile isn't available." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_user_blocked", {
    p_username: name.data,
    p_blocked: blocked,
  });
  if (error) {
    // Written for the person by the database.
    if (error.code === "P0002" || error.code === "22023")
      return { ok: false, error: error.message };
    return failed("blocking", error);
  }
  viewerDataChanged();
  return { ok: true };
}

const reportSchema = z.object({
  type: z.enum(TARGET_TYPES),
  id: z.uuid(),
  reason: z.enum(reportReasonIds),
  details: z.string().trim().max(REPORT_DETAILS_MAX),
});

export type ReportResult = { ok: true; duplicate: boolean } | { ok: false; error: string };

export async function submitReport(input: {
  type: string;
  id: string;
  reason: string;
  details: string;
}): Promise<ReportResult> {
  if (!(await getSessionUser())) return { ok: false, error: "Sign in to report something." };
  const parsed = reportSchema.safeParse(input);
  const problem = parsed.success
    ? reportProblem(parsed.data.reason, parsed.data.details)
    : "Check the reason and details, then try again.";
  if (!parsed.success || problem) return { ok: false, error: problem ?? GENERIC_ERROR };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_report", {
    p_type: parsed.data.type,
    p_id: parsed.data.id,
    p_reason: parsed.data.reason,
    p_details: parsed.data.details || undefined,
  });
  if (error) {
    if (["P0002", "22023", "PT429"].includes(error.code))
      return { ok: false, error: error.message };
    return failed("reporting", error);
  }
  return { ok: true, duplicate: data === "duplicate" };
}

const reviewSchema = z.object({
  type: z.enum(TARGET_TYPES),
  id: z.uuid(),
  message: z.string().trim().min(1).max(REVIEW_MESSAGE_MAX),
});

/** Asks moderators to look again at a restriction. Once per restriction. */
export async function requestReview(input: {
  type: string;
  id: string;
  message: string;
}): Promise<SafetyResult> {
  if (!(await getSessionUser())) return { ok: false, error: "Sign in first." };
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Tell us why you think this should change." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_review", {
    p_type: parsed.data.type,
    p_id: parsed.data.id,
    p_message: parsed.data.message,
  });
  if (error) {
    if (error.code === "P0002") return { ok: false, error: error.message };
    return failed("requesting a review", error);
  }
  viewerDataChanged();
  return { ok: true };
}

const columns = {
  notifyFollowers: "notify_followers",
  notifyLikes: "notify_likes",
  notifyComments: "notify_comments",
  suggestProfile: "suggest_profile",
} as const satisfies Record<keyof Preferences, string>;

export async function setPreference(key: string, on: boolean): Promise<SafetyResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Sign in to change your settings." };
  if (!Object.hasOwn(columns, key) || typeof on !== "boolean") {
    return { ok: false, error: "That setting isn't available." };
  }
  const change: Partial<Record<(typeof columns)[keyof Preferences], boolean>> = {
    [columns[key as keyof Preferences]]: on,
  };
  const supabase = await createClient();
  // The row is created the first time someone changes something.
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await supabase
      .from("user_preferences")
      .update(change)
      .eq("user_id", user.id)
      .select("user_id");
    if (error) return failed("saving a preference", error);
    if (!data.length) {
      const { error: insertError } = await supabase.from("user_preferences").insert(change);
      // Another tab created it at the same moment: update that one.
      if (insertError?.code === "23505") continue;
      if (insertError) return failed("saving a preference", insertError);
    }
    viewerDataChanged();
    return { ok: true };
  }
  return { ok: false, error: GENERIC_ERROR };
}
