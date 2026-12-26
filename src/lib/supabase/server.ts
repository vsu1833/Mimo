import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Acts as the signed-in user, so Row Level Security applies to every query.
 * Create one per request; never share it between requests.
 */
export async function createClient() {
  // Read cookies first: during prerendering this suspends, so nothing below
  // runs at build time.
  const cookieStore = await cookies();
  // When a page is prerendered for a link, cookies are there, but the client
  // compares the session's expiry with the clock, which mustn't be prerendered.
  await io();
  const { url, publishableKey } = getSupabaseConfig();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components can't set cookies. The proxy refreshes the session
          // on every request, so it's safe to ignore here.
        }
      },
    },
  });
}

/**
 * Supabase client with no session: exactly what a signed-out visitor may
 * read. For public data that must not depend on the caller's cookies.
 */
export async function createAnonymousClient() {
  const { url, publishableKey } = getSupabaseConfig();
  return createServerClient<Database>(url, publishableKey, {
    cookies: { getAll: () => [], setAll: () => {} },
  });
}
