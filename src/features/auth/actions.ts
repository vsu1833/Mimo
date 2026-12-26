"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { GENERIC_AUTH_ERROR, authErrorMessage } from "./errors";
import {
  DEFAULT_AFTER_LOGIN,
  LOGIN_PATH,
  ONBOARDING_PATH,
  onboardingHref,
  safeNextPath,
} from "./routes";
import {
  emailSchema,
  fieldErrorsFrom,
  forgotPasswordSchema,
  formValues,
  signInSchema,
  signUpSchema,
  updatePasswordSchema,
} from "./schemas";
import type { AuthFormState } from "./types";

/**
 * Auth Server Actions. Each one validates its input on the server and never
 * reveals whether an email address has an account (sign-up, password reset and
 * resend all answer the same way either way).
 */

const appUrl = (path: string) => new URL(path, env.NEXT_PUBLIC_APP_URL).toString();

/** Where an email link lands: our confirm route, then `next`. */
const confirmUrl = (next: string) => appUrl(`/auth/confirm?next=${encodeURIComponent(next)}`);

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signUpSchema.safeParse(formValues(formData, ["email", "password"]));
  const email = typeof formData.get("email") === "string" ? String(formData.get("email")) : "";
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), email };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { emailRedirectTo: confirmUrl(ONBOARDING_PATH) },
  });

  if (error) {
    // With email confirmation on, an existing address doesn't error. If it
    // does (confirmation off), answer exactly like a fresh sign-up.
    if (error.code !== "user_already_exists") {
      logger.warn("Sign-up failed", { code: error.code, status: error.status });
      return { status: "error", message: authErrorMessage(error), email };
    }
  }

  // Email confirmation disabled: the user is signed in straight away.
  if (data?.session) redirect(ONBOARDING_PATH);

  return {
    status: "success",
    email: parsed.data.email,
    message: "Check your inbox for a link to confirm your email address.",
  };
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signInSchema.safeParse(formValues(formData, ["email", "password"]));
  const email = typeof formData.get("email") === "string" ? String(formData.get("email")) : "";
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), email };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    return {
      status: "error",
      message: authErrorMessage(error),
      email,
      unconfirmed: error?.code === "email_not_confirmed",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded_at")
    .eq("id", data.user.id)
    .maybeSingle();

  // Nothing kept for whoever was signed in here before is shown to this person.
  viewerDataChanged();
  if (!profile?.onboarded_at) redirect(onboardingHref(formData.get("next")));
  // safeNextPath only returns validated same-site paths.
  redirect(safeNextPath(formData.get("next")) as Route);
}

export async function resendVerification(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? GENERIC_AUTH_ERROR };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data,
    options: { emailRedirectTo: confirmUrl(ONBOARDING_PATH) },
  });

  if (error && (error.status === 429 || error.code?.startsWith("over_"))) {
    return { status: "error", message: authErrorMessage(error), email: parsed.data };
  }
  if (error) logger.warn("Resend verification failed", { code: error.code });

  return {
    status: "success",
    email: parsed.data,
    message: "If that address needs confirming, a new link is on its way.",
  };
}

export async function requestPasswordReset(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = forgotPasswordSchema.safeParse(formValues(formData, ["email"]));
  const email = typeof formData.get("email") === "string" ? String(formData.get("email")) : "";
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: confirmUrl("/update-password"),
  });

  if (error && (error.status === 429 || error.code?.startsWith("over_"))) {
    return { status: "error", message: authErrorMessage(error), email };
  }
  if (error) logger.warn("Password reset request failed", { code: error.code });

  return {
    status: "success",
    email: parsed.data.email,
    message: "If an account exists for that address, we've sent a link to reset your password.",
  };
}

export async function updatePassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = updatePasswordSchema.safeParse(
    formValues(formData, ["password", "confirmPassword"]),
  );
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) {
    redirect(`${LOGIN_PATH}?error=session_expired`);
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { status: "error", message: authErrorMessage(error) };
  }

  return { status: "success", message: "Your password has been updated." };
}

export async function signOut() {
  const supabase = await createClient();
  // Ends this device's session; other devices stay signed in.
  await supabase.auth.signOut({ scope: "local" });
  viewerDataChanged();
  redirect(`${LOGIN_PATH}?notice=signed_out`);
}

export async function signInWithGoogle(formData: FormData) {
  if (!env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED) redirect(`${LOGIN_PATH}?error=oauth_failed`);

  const next = safeNextPath(formData.get("next"), DEFAULT_AFTER_LOGIN);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: confirmUrl(next) },
  });

  if (error || !data.url) {
    logger.warn("Google sign-in failed to start", { code: error?.code });
    redirect(`${LOGIN_PATH}?error=oauth_failed`);
  }
  // Supabase's authorization URL for Google.
  redirect(data.url as Route);
}
