import "server-only";
import { cache } from "react";
import { getSessionUser } from "@/features/profile/data";
import { profileImageUrl } from "@/features/profile/types";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_PREFERENCES,
  TARGET_TYPES,
  type BlockedPerson,
  type OwnReport,
  type Preferences,
  type ReportStatus,
  type Restriction,
  type RestrictionLevel,
  type TargetType,
} from "./types";

/**
 * Reads for Settings and restrictions. Each view returns only what belongs to
 * the signed-in person. Nothing here can say who blocked them.
 */

const isTarget = (value: unknown): value is TargetType =>
  TARGET_TYPES.includes(value as TargetType);

export async function getPreferences(): Promise<Preferences> {
  const user = await getSessionUser();
  if (!user) return DEFAULT_PREFERENCES;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_preferences")
    .select("notify_followers, notify_likes, notify_comments, suggest_profile")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load your preferences: ${error.message}`);
  if (!data) return DEFAULT_PREFERENCES;
  return {
    notifyFollowers: data.notify_followers,
    notifyLikes: data.notify_likes,
    notifyComments: data.notify_comments,
    suggestProfile: data.suggest_profile,
  };
}

/** People the viewer has blocked, most recent first; or just one of them. */
export async function listBlocked(username?: string): Promise<BlockedPerson[]> {
  if (!(await getSessionUser())) return [];
  const supabase = await createClient();
  let query = supabase
    .from("own_blocks")
    .select("username, display_name, avatar_path, created_at")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (username) query = query.eq("username", username);
  const { data, error } = await query;
  if (error) throw new Error(`Couldn't load blocked people: ${error.message}`);
  return (data ?? []).flatMap((row) =>
    row.username && row.display_name && row.created_at
      ? [
          {
            username: row.username,
            displayName: row.display_name,
            avatarUrl: profileImageUrl(row.avatar_path),
            blockedAt: row.created_at,
          },
        ]
      : [],
  );
}

export async function listOwnReports(): Promise<OwnReport[]> {
  if (!(await getSessionUser())) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("own_reports")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`Couldn't load your reports: ${error.message}`);
  return (data ?? []).flatMap((row) =>
    row.id && isTarget(row.target_type) && row.reason && row.created_at
      ? [
          {
            id: row.id,
            type: row.target_type,
            label: row.label ?? "Untitled",
            reason: row.reason,
            details: row.details,
            status: (row.status ?? "pending") as ReportStatus,
            createdAt: row.created_at,
          },
        ]
      : [],
  );
}

/** What moderators have limited on the viewer's account and content. */
export const listOwnRestrictions = cache(async (): Promise<Restriction[]> => {
  if (!(await getSessionUser())) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("own_restrictions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Couldn't load restrictions: ${error.message}`);
  return (data ?? []).flatMap((row) =>
    row.target_id && isTarget(row.target_type) && row.level && row.reason && row.created_at
      ? [
          {
            type: row.target_type,
            id: row.target_id,
            level: row.level as RestrictionLevel,
            reason: row.reason,
            message: row.message,
            label: row.label ?? "Untitled",
            createdAt: row.created_at,
            review:
              row.appeal_status === "pending" || row.appeal_status === "declined"
                ? row.appeal_status
                : "available",
          },
        ]
      : [],
  );
});

/** Whether moderators have stopped the viewer from taking part. */
export async function isAccountRestricted() {
  return (await listOwnRestrictions()).some((restriction) => restriction.type === "profile");
}
