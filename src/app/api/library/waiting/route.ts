import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { stillWaiting } from "@/features/enrichment/waiting";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";

const input = z.object({ ids: z.array(z.uuid()).min(1).max(200) });

/**
 * Which of the signed-in person's saves are still being read in the
 * background. Ones that were left behind are picked up again.
 */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Which saves?" }, { status: 400, headers });
  }
  try {
    return NextResponse.json(await stillWaiting(user.id, parsed.data.ids), { headers });
  } catch (error) {
    logger.error("Enrichment: checking what's waiting failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Couldn't check." }, { status: 500, headers });
  }
}
