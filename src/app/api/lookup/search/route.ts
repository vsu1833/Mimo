import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { lookupTypeSchema } from "@/features/lookup/found";
import { searchItems } from "@/features/lookup/lookup";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";

const input = z.object({ type: lookupTypeSchema, query: z.string().trim().min(1).max(120) });

/** Films, shows, books, games or recipes with this name, for a signed-in person. */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Type a name." }, { status: 400, headers });
  }
  try {
    const items = await searchItems(parsed.data.type, parsed.data.query);
    return NextResponse.json({ items }, { headers });
  } catch (error) {
    logger.warn("Lookup search failed", {
      type: parsed.data.type,
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Search didn't answer." }, { status: 502, headers });
  }
}
