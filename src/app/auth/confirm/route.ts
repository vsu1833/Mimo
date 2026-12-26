import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import {
  DEFAULT_AFTER_LOGIN,
  LOGIN_PATH,
  onboardingHref,
  safeNextPath,
} from "@/features/auth/routes";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

const emailOtpTypes = new Set<EmailOtpType>([
  "email",
  "signup",
  "recovery",
  "email_change",
  "invite",
  "magiclink",
]);

/**
 * Landing point for every auth link:
 * - Email links (sign-up confirmation, password recovery, email change) carry
 *   `token_hash` + `type` and work in any browser.
 * - OAuth (Google) and default Supabase email templates carry a PKCE `code`.
 * On success the session cookie is set and the user continues to `next`
 * (or to onboarding if their profile isn't set up yet).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"), DEFAULT_AFTER_LOGIN);

  const to = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };

  // Errors reported by Supabase itself (e.g. an expired OAuth attempt).
  if (searchParams.get("error")) {
    logger.warn("Auth provider returned an error", {
      code: searchParams.get("error_code") ?? searchParams.get("error"),
    });
    // An email link that ran out, rather than a Google sign-in that failed.
    const link = code || searchParams.get("error_code") === "otp_expired";
    return to(`${LOGIN_PATH}?error=${link ? "link_invalid" : "oauth_failed"}`);
  }

  const supabase = await createClient();
  let userId: string | null = null;

  if (tokenHash && type && emailOtpTypes.has(type as EmailOtpType)) {
    const { data, error } = await supabase.auth.verifyOtp({
      type: type as EmailOtpType,
      token_hash: tokenHash,
    });
    if (error) logger.warn("Email link verification failed", { code: error.code, type });
    userId = data?.user?.id ?? null;
    if (userId && type === "recovery") return to("/update-password");
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) logger.warn("Auth code exchange failed", { code: error.code });
    userId = data?.user?.id ?? null;
  }

  if (!userId) return to(`${LOGIN_PATH}?error=link_invalid`);

  if (next === "/update-password") return to(next);

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded_at")
    .eq("id", userId)
    .maybeSingle();

  return to(profile?.onboarded_at ? next : onboardingHref(next));
}
