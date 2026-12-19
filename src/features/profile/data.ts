import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { LOGIN_PATH, ONBOARDING_PATH } from "@/features/auth/routes";
import { createClient } from "@/lib/supabase/server";
import { toProfile, toViewer, type Profile, type Viewer } from "./types";

/**
 * Data Access Layer for identity and profiles. Every function verifies the
 * session itself instead of trusting callers, and returns only the fields the
 * UI needs. Reads are deduplicated per request with React `cache`.
 */

const PROFILE_COLUMNS =
  "id, username, display_name, bio, location, website, social_links, interests, avatar_path, cover_path, onboarding_step, onboarded_at, created_at, updated_at";

/** Verified id and email of the signed-in user, or null. */
export const getSessionUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims || typeof claims.sub !== "string") return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null };
});

/** The signed-in user's own profile, or null when signed out. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load your profile: ${error.message}`);
  return data ? toViewer(data) : null;
});

/** For pages inside the app: signed in and onboarded, or redirected. */
export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(LOGIN_PATH);
  if (!viewer.onboarded) redirect(ONBOARDING_PATH);
  return viewer;
}

/**
 * A completed profile by username. Row Level Security hides profiles that
 * haven't finished onboarding, so those return null like missing ones.
 */
export const getPublicProfile = cache(async (username: string): Promise<Profile | null> => {
  if (!/^[a-z0-9_]{3,30}$/.test(username)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("username", username)
    .not("onboarded_at", "is", null)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load that profile: ${error.message}`);
  return data ? toProfile(data) : null;
});
