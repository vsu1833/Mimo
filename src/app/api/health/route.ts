import { connection } from "next/server";
import { ok, withErrorHandling } from "@/lib/api";

/** Liveness probe for uptime monitors and deploy checks. */
export const GET = withErrorHandling(async () => {
  // Opt out of build-time prerendering so every request reports live status.
  await connection();
  return ok(
    { status: "ok", timestamp: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
});
