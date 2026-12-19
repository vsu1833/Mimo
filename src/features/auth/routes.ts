import type { Route } from "next";

/** Where people land after signing in, unless they were heading somewhere else. */
export const DEFAULT_AFTER_LOGIN = "/home" satisfies Route;
export const ONBOARDING_PATH = "/onboarding" satisfies Route;
export const LOGIN_PATH = "/login" satisfies Route;

/** Routes that require a signed-in user. Nested paths are included. */
const protectedPrefixes = [
  "/home",
  "/explore",
  "/map",
  "/library",
  "/profile",
  "/onboarding",
  "/update-password",
  "/design-system",
] as const;

/** Sign-in pages that a signed-in user doesn't need to see. */
const guestOnlyPaths = ["/login", "/signup", "/forgot-password"] as const;

function matchesPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isProtectedPath(pathname: string) {
  return protectedPrefixes.some((prefix) => matchesPrefix(pathname, prefix));
}

export function isGuestOnlyPath(pathname: string) {
  return guestOnlyPaths.some((path) => matchesPrefix(pathname, path));
}

/**
 * Accepts a post-login destination only if it is a same-site path. Blocks
 * open redirects such as `//evil.com`, `/\evil.com` or absolute URLs.
 */
export function safeNextPath(value: unknown, fallback: string = DEFAULT_AFTER_LOGIN): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\\]/.test(value)) return fallback;
  try {
    const url = new URL(value, "http://keepsake.invalid");
    if (url.origin !== "http://keepsake.invalid") return fallback;
    // Never bounce back into the sign-in pages after signing in.
    if (isGuestOnlyPath(url.pathname)) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
