import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getExtras } from "@/features/places/search/extras";
import { getSessionUser } from "@/features/profile/data";

const input = z.object({
  osm: z
    .string()
    .regex(/^[NWR]\d{1,15}$/)
    .nullable(),
  website: z.string().max(300).nullable(),
});

/** Photo, hours and contact details for one search result. */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a place." }, { status: 400, headers });
  }
  return NextResponse.json(await getExtras(parsed.data), { headers });
}
