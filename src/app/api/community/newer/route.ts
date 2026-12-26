import { NextResponse, type NextRequest } from "next/server";
import { countNewer } from "@/features/community/data";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";

/** How many posts the people someone follows have shared since `since`. */
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  try {
    const count = await countNewer(request.nextUrl.searchParams.get("since") ?? "");
    return NextResponse.json({ count }, { headers });
  } catch (error) {
    logger.error("Community: checking for new posts failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Couldn't check." }, { status: 500, headers });
  }
}
