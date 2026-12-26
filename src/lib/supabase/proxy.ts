import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { getSupabaseConfig } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Refreshes the Supabase session for the incoming request. Gives the verified
 * user id, and `withSession`, which every response has to go through: it adds
 * the cookies of a refreshed session, which would be lost otherwise.
 */
export async function updateSession(request: NextRequest) {
  const { url, publishableKey } = getSupabaseConfig();
  let cookies: { name: string; value: string; options: CookieOptions }[] = [];
  let headers: Record<string, string> = {};

  const supabase = createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, cacheHeaders) {
        // For the page this request is for, and for the browser.
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        cookies = cookiesToSet;
        // Responses that set auth cookies must never be cached by a CDN.
        headers = cacheHeaders;
      },
    },
  });

  // Verifies the JWT (signature and expiry). Don't run code between creating
  // the client and this call: it's what refreshes an expired session.
  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;

  const withSession = (response: NextResponse) => {
    for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return response;
  };
  return { userId, withSession };
}
