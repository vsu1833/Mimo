import { getSupabaseConfig } from "@/lib/env";
import type { Tables } from "@/lib/supabase/database.types";
import { getInterest, type InterestId } from "./interests";

/** Public-facing profile. Contains nothing private (no email, no auth data). */
export interface Profile {
  id: string;
  username: string;
  displayName: string;
  bio: string | null;
  location: string | null;
  website: string | null;
  socialLinks: string[];
  interests: InterestId[];
  avatarUrl: string | null;
  coverUrl: string | null;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

/** The signed-in user's own profile, with onboarding state. */
export interface Viewer extends Profile {
  avatarPath: string | null;
  coverPath: string | null;
  onboardingStep: number;
  onboarded: boolean;
}

export const PROFILE_IMAGES_BUCKET = "profile-images";

export type ProfileRow = Tables<"profiles">;

/** Public URL of an object in the profile images bucket. */
export function profileImageUrl(path: string | null) {
  if (!path) return null;
  const { url } = getSupabaseConfig();
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${url}/storage/v1/object/public/${PROFILE_IMAGES_BUCKET}/${encoded}`;
}

export function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    location: row.location,
    website: row.website,
    socialLinks: row.social_links,
    interests: row.interests.filter((id): id is InterestId => Boolean(getInterest(id))),
    avatarUrl: profileImageUrl(row.avatar_path),
    coverUrl: profileImageUrl(row.cover_path),
    createdAt: row.created_at,
  };
}

export function toViewer(row: ProfileRow): Viewer {
  return {
    ...toProfile(row),
    avatarPath: row.avatar_path,
    coverPath: row.cover_path,
    onboardingStep: row.onboarding_step,
    onboarded: row.onboarded_at !== null,
  };
}

/** True while the profile still has the provisional name from sign-up. */
export function hasPlaceholderName(profile: Pick<Profile, "displayName">) {
  return profile.displayName === "New member";
}

export function hasPlaceholderUsername(profile: Pick<Profile, "username">) {
  return /^user_[0-9a-f]{10}$/.test(profile.username);
}

/** "example.com/path" from a full URL, for compact display. */
export function displayUrl(value: string) {
  try {
    const url = new URL(value);
    const path = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
    return `${url.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return value;
  }
}
