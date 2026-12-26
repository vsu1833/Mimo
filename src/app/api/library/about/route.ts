import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { aboutItem } from "@/features/lookup/about/keep";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

const input = z.object({ id: z.uuid() });

/**
 * What's publicly known about one of the signed-in person's films, shows, books
 * or games. The first time it takes the sources a few seconds, so its page asks
 * for it here instead of waiting.
 */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "About what?" }, { status: 400, headers });
  }
  try {
    const about = await aboutItem(await createClient(), user.id, parsed.data.id);
    return about
      ? NextResponse.json({ about }, { headers })
      : NextResponse.json({ error: "Nothing of yours." }, { status: 404, headers });
  } catch (error) {
    logger.warn("About: the sources didn't answer", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "The sources didn't answer." }, { status: 502, headers });
  }
}
