import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { searchOsm, readQuery } from "@/features/places/search/osm";
import { searchOverture } from "@/features/places/search/overture";
import { matchScore, mergePlaces } from "@/features/places/search/query";
import type { FoundPlace, SearchArea, SearchResponse } from "@/features/places/search/types";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";

/** How many towns with the same name are looked through. */
const MAX_AREAS = 3;
/** After this long, no other town is started on. */
const SEARCH_MS = 12_000;

const input = z.object({
  query: z.string().trim().min(2).max(120),
  /** OpenStreetMap answers quickly; Overture knows more but takes longer. */
  source: z.enum(["osm", "overture"]),
  /** Look here rather than in the town the words name. */
  area: z
    .object({
      name: z.string().max(200),
      region: z.string().max(300),
      lat: z.number().min(-85).max(85),
      lng: z.number().min(-180).max(180),
    })
    .nullish(),
});

/**
 * Finds places by name for a signed-in person. A POST, so what they look for
 * stays out of addresses and server logs.
 */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Type a place's name." }, { status: 400, headers });
  }
  const { query, source } = parsed.data;
  try {
    const reading = await readQuery(query);
    let area: SearchArea | null = parsed.data.area ?? reading.areas[0] ?? null;
    let places: FoundPlace[] = [];
    if (source === "osm") {
      places = await searchOsm(query, reading.name, area);
    } else {
      // Several towns can share a name: the one where it's found is meant.
      const candidates = parsed.data.area ? [parsed.data.area] : reading.areas.slice(0, MAX_AREAS);
      // One at a time, likeliest first: each is a sizable download.
      const until = Date.now() + SEARCH_MS;
      for (const candidate of candidates) {
        if (candidate !== candidates[0] && Date.now() > until) break;
        places = await searchOverture(reading.name, candidate);
        if (!places.length) continue;
        area = candidate;
        break;
      }
    }
    places = mergePlaces(places);
    // "Eiffel Tower" is a place's whole name: Tower, Minnesota wasn't meant.
    const whole = source === "osm" && !parsed.data.area && places[0]?.score === 1;
    if (whole && matchScore(query, places[0].name, null) === 1) area = null;
    const otherAreas = reading.areas.filter(
      (other) => other.name !== area?.name || other.region !== area.region,
    );
    const body: SearchResponse = { places, area, otherAreas: area ? otherAreas.slice(0, 4) : [] };
    return NextResponse.json(body, { headers });
  } catch (error) {
    // Not what was searched for: only which service failed.
    logger.warn("Place search failed", {
      source,
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Place search didn't answer." }, { status: 502, headers });
  }
}
