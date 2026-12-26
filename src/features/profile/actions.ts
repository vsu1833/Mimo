"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fieldErrorsFrom, type FieldErrors } from "@/features/auth/schemas";
import { LOGIN_PATH, safeNextPath } from "@/features/auth/routes";
import { moderationRefusal } from "@/features/safety/types";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import type { TablesUpdate } from "@/lib/supabase/database.types";
import { getSessionUser } from "./data";
import {
  bioSchema,
  displayNameSchema,
  interestsSchema,
  isOwnImagePath,
  profileImageKinds,
  profileUpdateSchema,
  usernameSchema,
} from "./schema";
import { PROFILE_IMAGES_BUCKET, profileImageUrl } from "./types";

/**
 * Profile Server Actions. Each re-verifies the session (never trusts the
 * caller), validates input with the shared schemas, and writes through the
 * user's own Supabase client so Row Level Security applies as well.
 */

export type ProfileFormState =
  | { status: "idle" }
  | { status: "error"; message?: string; fieldErrors?: FieldErrors }
  | { status: "success"; message: string };

export type ActionResult<T = null> =
  { ok: true; data?: T } | { ok: false; error: string; field?: string };

const USERNAME_TAKEN = "That username is already taken.";

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

/** Postgres unique violation on the username index. */
function isUsernameConflict(error: { code?: string; message?: string }) {
  return error.code === "23505" && /username/.test(error.message ?? "");
}

function refreshEverywhere() {
  // The avatar and name appear in the app shell on every page.
  viewerDataChanged();
}

export async function updateProfile(
  _prev: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const user = await requireUser();

  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : undefined;
  };
  const parsed = profileUpdateSchema.safeParse({
    username: text("username"),
    displayName: text("displayName"),
    bio: text("bio"),
    location: text("location"),
    website: text("website"),
    socialLinks: formData.getAll("socialLinks").filter((v): v is string => typeof v === "string"),
    interests: formData.getAll("interests").filter((v): v is string => typeof v === "string"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }

  const values = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      username: values.username,
      display_name: values.displayName,
      bio: values.bio,
      location: values.location,
      website: values.website,
      social_links: values.socialLinks,
      interests: values.interests,
    })
    .eq("id", user.id);

  if (error) {
    if (isUsernameConflict(error)) {
      return { status: "error", fieldErrors: { username: USERNAME_TAKEN } };
    }
    const refusal = moderationRefusal(error);
    if (refusal) return { status: "error", message: refusal };
    logger.error("Profile update failed", { code: error.code });
    return { status: "error", message: "We couldn't save your profile. Please try again." };
  }

  refreshEverywhere();
  return { status: "success", message: "Profile saved." };
}

// -----------------------------------------------------------------------------
// Onboarding
// -----------------------------------------------------------------------------

const onboardingStepSchema = z.int().min(0).max(7);

const onboardingInputSchema = z.discriminatedUnion("field", [
  z.object({ field: z.literal("username"), value: usernameSchema }),
  z.object({ field: z.literal("displayName"), value: displayNameSchema }),
  z.object({ field: z.literal("bio"), value: bioSchema }),
  z.object({ field: z.literal("interests"), value: interestsSchema }),
  z.object({ field: z.literal("none") }),
]);

export type OnboardingInput = z.input<typeof onboardingInputSchema>;

/**
 * Saves one onboarding answer and remembers how far the user got, so the flow
 * resumes on the right step if they leave and come back.
 */
export async function saveOnboardingStep(
  input: OnboardingInput,
  nextStep: number,
): Promise<ActionResult> {
  const user = await requireUser();

  const parsedStep = onboardingStepSchema.safeParse(nextStep);
  const parsed = onboardingInputSchema.safeParse(input);
  if (!parsedStep.success || !parsed.success) {
    const message = parsed.success ? "Invalid step." : parsed.error.issues[0]?.message;
    return { ok: false, error: message ?? "Check your answer.", field: input.field };
  }

  const update: TablesUpdate<"profiles"> = { onboarding_step: parsedStep.data };
  const answer = parsed.data;
  if (answer.field === "username") update.username = answer.value;
  if (answer.field === "displayName") update.display_name = answer.value;
  if (answer.field === "bio") update.bio = answer.value;
  if (answer.field === "interests") update.interests = answer.value;

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(update).eq("id", user.id);
  if (error) {
    if (isUsernameConflict(error)) return { ok: false, error: USERNAME_TAKEN, field: "username" };
    logger.error("Onboarding step failed", { code: error.code, field: answer.field });
    return { ok: false, error: "We couldn't save that. Please try again." };
  }
  return { ok: true };
}

/** Finishes onboarding: the profile becomes public and the app opens. */
export async function completeOnboarding(next?: string): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, display_name")
    .eq("id", user.id)
    .single();

  // Username and name are the two required steps.
  if (!profile || /^user_[0-9a-f]{10}$/.test(profile.username)) {
    return { ok: false, error: "Choose a username first.", field: "username" };
  }
  if (profile.display_name === "New member") {
    return { ok: false, error: "Add your name first.", field: "displayName" };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ onboarded_at: new Date().toISOString(), onboarding_step: 8 })
    .eq("id", user.id);
  if (error) {
    logger.error("Completing onboarding failed", { code: error.code });
    return { ok: false, error: "We couldn't finish setting up. Please try again." };
  }

  refreshEverywhere();
  // safeNextPath only returns validated same-site paths.
  redirect(safeNextPath(next) as Route);
}

// -----------------------------------------------------------------------------
// Profile images
// -----------------------------------------------------------------------------

const imageKindSchema = z.enum(profileImageKinds);

/**
 * Points the profile at an image the browser has just uploaded to the user's
 * own storage folder, then deletes the image it replaced.
 */
export async function setProfileImage(
  kind: "avatar" | "cover",
  path: string,
): Promise<ActionResult<{ url: string }>> {
  const user = await requireUser();
  const parsedKind = imageKindSchema.safeParse(kind);
  if (!parsedKind.success || typeof path !== "string" || !isOwnImagePath(path, user.id, kind)) {
    return { ok: false, error: "That image can't be used." };
  }

  const column = kind === "avatar" ? "avatar_path" : "cover_path";
  const supabase = await createClient();

  // Confirm the file really exists in the user's folder before linking it.
  const fileName = path.slice(user.id.length + 1);
  const { data: files } = await supabase.storage
    .from(PROFILE_IMAGES_BUCKET)
    .list(user.id, { search: fileName, limit: 1 });
  if (!files?.some((file) => file.name === fileName)) {
    return { ok: false, error: "The upload didn't finish. Please try again." };
  }

  const { data: current } = await supabase
    .from("profiles")
    .select("avatar_path, cover_path")
    .eq("id", user.id)
    .single();

  const update: TablesUpdate<"profiles"> =
    kind === "avatar" ? { avatar_path: path } : { cover_path: path };
  const { error } = await supabase.from("profiles").update(update).eq("id", user.id);
  if (error) {
    // Not in use after all, so it would only take up space.
    if (current?.avatar_path !== path && current?.cover_path !== path) {
      await supabase.storage.from(PROFILE_IMAGES_BUCKET).remove([path]);
    }
    const refusal = moderationRefusal(error);
    if (refusal) return { ok: false, error: refusal };
    logger.error("Saving profile image failed", { code: error.code, kind });
    return { ok: false, error: "We couldn't save that image. Please try again." };
  }

  const previous = current?.[column];
  if (previous && previous !== path) {
    await supabase.storage.from(PROFILE_IMAGES_BUCKET).remove([previous]);
  }

  refreshEverywhere();
  return { ok: true, data: { url: profileImageUrl(path)! } };
}

export async function removeProfileImage(kind: "avatar" | "cover"): Promise<ActionResult> {
  const user = await requireUser();
  if (!imageKindSchema.safeParse(kind).success) return { ok: false, error: "Unknown image." };

  const column = kind === "avatar" ? "avatar_path" : "cover_path";
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("profiles")
    .select("avatar_path, cover_path")
    .eq("id", user.id)
    .single();

  const update: TablesUpdate<"profiles"> =
    kind === "avatar" ? { avatar_path: null } : { cover_path: null };
  const { error } = await supabase.from("profiles").update(update).eq("id", user.id);
  if (error) {
    logger.error("Removing profile image failed", { code: error.code, kind });
    return { ok: false, error: "We couldn't remove that image. Please try again." };
  }

  const previous = current?.[column];
  if (previous) await supabase.storage.from(PROFILE_IMAGES_BUCKET).remove([previous]);

  refreshEverywhere();
  return { ok: true };
}
