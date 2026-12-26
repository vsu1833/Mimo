import type { NextRequest } from "next/server";
import { mapIdSchema } from "@/features/maps/schema";
import { MAP_COVERS_BUCKET } from "@/features/maps/storage";
import { serveCover } from "@/lib/serve-cover";

/**
 * The uploaded cover of a map, by the map's id. Anyone may load it while the
 * map is published; owners always can.
 */
export async function GET(request: NextRequest, context: RouteContext<"/api/map-covers/[id]">) {
  const { id } = await context.params;
  const parsed = mapIdSchema.safeParse(id);
  return serveCover(request, MAP_COVERS_BUCKET, parsed.data ?? null, (db, map) =>
    db.rpc("map_cover_file", { p_map_id: map }),
  );
}
