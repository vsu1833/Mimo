import { NextResponse, type NextRequest } from "next/server";
import {
  ADDRESS_HEADER,
  DEFAULT_AFTER_LOGIN,
  LOGIN_PATH,
  exploreAlternative,
  inAppPath,
  isGuestOnlyPath,
  isProtectedPath,
  publicPath,
  safeNextPath,
} from "@/features/auth/routes";
import { MOVED_TO_COMMUNITY } from "@/features/community/paths";
import { movedAddress } from "@/features/library/paths";
import { SESSION_ENDED } from "@/lib/call-action";
import { updateSession } from "@/lib/supabase/proxy";

/**
 * Runs before every page request:
 * 1. Keeps the Supabase session fresh (persistent login).
 * 2. Sends signed-out visitors from app pages to the login page, remembering
 *    where they were going. A change sent from an open page is refused instead.
 * 3. Sends signed-in users away from the login and sign-up pages.
 * 4. Shows Explore at the address that suits the visitor, filters kept.
 * 5. Sends addresses that have moved to where they are now.
 * 6. Gives signed-in people public pages with the app around them, at the same
 *    address.
 *
 * This is the first line of defence only. Pages, Server Actions and the
 * database (Row Level Security) each verify the user again.
 */
export async function proxy(request: NextRequest) {
  const { userId, withSession } = await updateSession(request);
  const { pathname, search } = request.nextUrl;
  // Only ever set below.
  request.headers.delete(ADDRESS_HEADER);

  const redirectTo = (path: string) => {
    const redirect = withSession(NextResponse.redirect(new URL(path, request.url)));
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  };

  // The app's own path for a public page isn't an address of its own.
  const plain = publicPath(pathname);
  if (plain !== pathname && inAppPath(plain)) return redirectTo(`${plain}${search}`);

  const explore = exploreAlternative(pathname, Boolean(userId));
  if (explore) return redirectTo(`${explore}${search}`);

  const moved =
    MOVED_TO_COMMUNITY[pathname] ?? movedAddress(pathname, request.nextUrl.searchParams);
  if (moved) return redirectTo(moved);

  if (!userId && isProtectedPath(pathname)) {
    // A change sent by a page that's still open. It can't follow a redirect, so
    // it's told what's wrong and can keep what was typed (`callAction`).
    if (request.headers.has("next-action")) {
      const headers = { "Content-Type": "text/plain", "Cache-Control": "private, no-store" };
      return withSession(new NextResponse(SESSION_ENDED, { status: 401, headers }));
    }
    const next = safeNextPath(`${pathname}${search}`, "");
    const query = next && next !== DEFAULT_AFTER_LOGIN ? `?next=${encodeURIComponent(next)}` : "";
    return redirectTo(`${LOGIN_PATH}${query}`);
  }

  if (userId && isGuestOnlyPath(pathname)) {
    return redirectTo(safeNextPath(request.nextUrl.searchParams.get("next")));
  }

  const inApp = userId ? inAppPath(pathname) : null;
  if (inApp) {
    const url = request.nextUrl.clone();
    url.pathname = inApp;
    request.headers.set(ADDRESS_HEADER, `${pathname}${search}`);
    return withSession(NextResponse.rewrite(url, { request }));
  }

  return withSession(NextResponse.next({ request }));
}

export const config = {
  matcher: [
    // Everything except API routes, Next internals, metadata files and static assets.
    "/((?!api/|_next/static|_next/image|fixtures/|icon\\.svg|manifest\\.webmanifest|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)",
  ],
};
