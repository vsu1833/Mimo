/**
 * Turns Supabase Auth error codes into messages people can act on. Messages
 * never confirm whether an account exists for a given email address.
 * Codes: https://supabase.com/docs/guides/auth/debugging/error-codes
 */
const messages: Record<string, string> = {
  invalid_credentials: "Email or password is incorrect.",
  email_not_confirmed:
    "Confirm your email address before logging in. Check your inbox for the link.",
  user_banned: "This account has been suspended.",
  weak_password: "Choose a stronger password: at least 8 characters with letters and numbers.",
  same_password: "Your new password must be different from your current one.",
  over_email_send_rate_limit:
    "We've sent too many emails to this address recently. Wait a few minutes and try again.",
  over_request_rate_limit: "Too many attempts. Wait a few minutes and try again.",
  email_address_invalid: "Enter a valid email address.",
  email_address_not_authorized: "We can't send email to that address yet.",
  signup_disabled: "New sign-ups are paused right now.",
  email_provider_disabled: "Email sign-in is currently unavailable.",
  provider_disabled: "That sign-in method isn't available right now.",
  otp_expired: "That link has expired. Request a new one below.",
  flow_state_expired: "That link has expired. Request a new one below.",
  flow_state_not_found: "That link is no longer valid. Request a new one below.",
  bad_code_verifier:
    "Open the link in the same browser you used to sign up, or log in below if your email is already confirmed.",
  session_not_found: "Your session has ended. Log in again to continue.",
  session_expired: "Your session has ended. Log in again to continue.",
  reauthentication_needed: "For your security, log in again before changing your password.",
};

export const GENERIC_AUTH_ERROR = "Something went wrong. Please try again.";

export function authErrorMessage(error: { code?: string; status?: number } | null | undefined) {
  if (!error) return GENERIC_AUTH_ERROR;
  if (error.code && messages[error.code]) return messages[error.code];
  if (error.status === 429) return messages.over_request_rate_limit;
  return GENERIC_AUTH_ERROR;
}

/** Messages shown on the login page for `?error=` and `?notice=` query values. */
export const loginErrors = {
  link_invalid:
    "That link is invalid or has expired. If you already confirmed your email, log in below. Otherwise, sign up again to get a new link.",
  oauth_failed: "We couldn't sign you in with Google. Please try again.",
  session_expired: "Your session has ended. Log in again to continue.",
} as const;

export const loginNotices = {
  signed_out: "You've been logged out.",
  password_updated: "Your password was updated. Log in with your new password.",
} as const;
