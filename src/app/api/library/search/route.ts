import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { suggestSaves } from "@/features/library/data";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";

const input = z.object({ query: z.string().trim().min(1).max(200) });

/** The signed-in person's own saves and collections that fit what they're typing. */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Type something to search." }, { status: 400, headers });
  }
  try {
    return NextResponse.json({ items: await suggestSaves(parsed.data.query) }, { headers });
  } catch (error) {
    logger.error("Suggesting saves failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Search didn't answer." }, { status: 502, headers });
  }
}
