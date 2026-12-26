import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { lookupRefSchema, lookupTypeSchema } from "@/features/lookup/found";
import { readItem } from "@/features/lookup/lookup";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";

const input = z.object({ type: lookupTypeSchema, ref: lookupRefSchema });

/** What the source knows about one search result. */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a result." }, { status: 400, headers });
  }
  try {
    const item = await readItem(parsed.data.type, parsed.data.ref);
    return NextResponse.json({ item }, { headers });
  } catch (error) {
    logger.warn("Lookup details failed", {
      type: parsed.data.type,
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "The details didn't load." }, { status: 502, headers });
  }
}
