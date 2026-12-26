/**
 * Runs once when the server starts. Validates environment variables at boot so
 * misconfiguration fails immediately instead of on the first request.
 */
export async function register() {
  const { getSupabaseConfig } = await import("@/lib/env");
  getSupabaseConfig();
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { serverEnv } = await import("@/lib/server-env");
    serverEnv();
  }
}
