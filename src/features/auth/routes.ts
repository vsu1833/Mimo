import type { Route } from "next";

/** Where people land after signing in, unless they were heading somewhere else. */
export const DEFAULT_AFTER_LOGIN = "/home" satisfies Route;
export const ONBOARDING_PATH = "/onboarding" satisfies Route;
export const LOGIN_PATH = "/login" satisfies Route;

/** Routes that require a signed-in user. Nested paths are included. */
const protectedPrefixes = [
  "/home",
  "/community",
  "/explore",
  "/map",
  "/save",
  "/saved",
  "/library",
  "/search",
  "/profile",
  "/notifications",
  "/settings",
  "/admin",
  "/onboarding",
  "/update-password",
  "/design-system",
] as const;

/**
 * Explore has two addresses for the same content: `/explore` inside the app,
 * and `/discover` for signed-out visitors. Links to either one work for
 * everyone, because the proxy sends people to the one that suits them.
 */
export const EXPLORE_PATH = "/explore" satisfies Route;
export const PUBLIC_EXPLORE_PATH = "/discover" satisfies Route;

/** The other Explore address, when this one isn't for this visitor. */
export function exploreAlternative(pathname: string, signedIn: boolean) {
  if (signedIn && pathname === PUBLIC_EXPLORE_PATH) return EXPLORE_PATH;
  if (!signedIn && pathname === EXPLORE_PATH) return PUBLIC_EXPLORE_PATH;
  return null;
}

/**
 * Pages anyone can open: people, recommendations, collections and maps.
 * Signed-in people see the same pages with the app around them. That version
 * lives under its own path, which the proxy swaps in: nobody ever sees it, and
 * links are the same for everyone.
 */
const publicPrefixes = ["/u", "/p", "/collections", "/maps"] as const;
const IN_APP = "/in";

/** Where the app's version of a public page lives; null for every other page. */
export function inAppPath(pathname: string) {
  return publicPrefixes.some((prefix) => matchesPrefix(pathname, prefix))
    ? `${IN_APP}${pathname}`
    : null;
}

/** The address people see for a page, whichever version of it this is. */
export function publicPath(pathname: string) {
  return matchesPrefix(pathname, IN_APP) ? pathname.slice(IN_APP.length) || "/" : pathname;
}

/** Tells pages the address they were asked for, when the proxy swapped the path. */
export const ADDRESS_HEADER = "x-keepsake-address";

/** Setting up a profile, and then on to where the person was going. */
export function onboardingHref(next: unknown) {
  const path = safeNextPath(next, "");
  return !path || path === DEFAULT_AFTER_LOGIN || matchesPrefix(path, ONBOARDING_PATH)
    ? ONBOARDING_PATH
    : (`${ONBOARDING_PATH}?next=${encodeURIComponent(path)}` as Route);
}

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

/** Room for a link that's on its way to being saved (`/save?url=…`). */
const NEXT_MAX = 4000;

/**
 * Accepts a post-login destination only if it is a same-site path. Blocks
 * open redirects such as `//evil.com`, `/\evil.com` or absolute URLs.
 */
export function safeNextPath(value: unknown, fallback: string = DEFAULT_AFTER_LOGIN): string {
  if (typeof value !== "string" || !value || value.length > NEXT_MAX) return fallback;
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
