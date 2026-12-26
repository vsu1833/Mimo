import { NextResponse, type NextRequest } from "next/server";
import { getCurrent, listNotifications } from "@/features/notifications/data";
import { NOTIFICATIONS_PAGE } from "@/features/notifications/types";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";

/**
 * The signed-in person's notifications, for the bell and "Load more".
 * `?count` returns only how many are unread, and a mark that tells whether
 * anything in the person's library changed since the last time.
 */
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  const params = request.nextUrl.searchParams;
  try {
    if (params.has("count")) {
      return NextResponse.json(await getCurrent(), { headers });
    }
    const limit = Number(params.get("limit"));
    const page = await listNotifications({
      before: params.get("before"),
      limit: Number.isInteger(limit) && limit > 0 ? limit : NOTIFICATIONS_PAGE,
    });
    return NextResponse.json(page, { headers });
  } catch (error) {
    logger.error("Notifications: reading failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Couldn't load notifications." }, { status: 500, headers });
  }
}
