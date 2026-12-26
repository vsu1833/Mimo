import { NextResponse } from "next/server";
import { listToReview } from "@/features/library/data";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";

/** What the signed-in person has watched, read, played, visited or cooked, but not reviewed yet. */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  try {
    return NextResponse.json({ items: await listToReview() }, { headers });
  } catch (error) {
    logger.error("Listing what could be reviewed failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Couldn't load your library." }, { status: 502, headers });
  }
}
