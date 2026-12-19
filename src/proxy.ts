import { NextResponse, type NextRequest } from "next/server";
import {
  DEFAULT_AFTER_LOGIN,
  LOGIN_PATH,
  isGuestOnlyPath,
  isProtectedPath,
  safeNextPath,
} from "@/features/auth/routes";
import { updateSession } from "@/lib/supabase/proxy";

/**
 * Runs before every page request:
 * 1. Keeps the Supabase session fresh (persistent login).
 * 2. Sends signed-out visitors from app pages to the login page, remembering
 *    where they were going.
 * 3. Sends signed-in users away from the login and sign-up pages.
 *
 * This is the first line of defence only. Pages, Server Actions and the
 * database (Row Level Security) each verify the user again.
 */
export async function proxy(request: NextRequest) {
  const { response, userId } = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  };

  if (!userId && isProtectedPath(pathname)) {
    const next = safeNextPath(`${pathname}${search}`, "");
    const query = next && next !== DEFAULT_AFTER_LOGIN ? `?next=${encodeURIComponent(next)}` : "";
    return redirectTo(`${LOGIN_PATH}${query}`);
  }

  if (userId && isGuestOnlyPath(pathname)) {
    return redirectTo(safeNextPath(request.nextUrl.searchParams.get("next")));
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except API routes, Next internals, metadata files and static assets.
    "/((?!api/|_next/static|_next/image|fixtures/|icon\\.svg|manifest\\.webmanifest|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)",
  ],
};
