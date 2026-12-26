import type { NextRequest } from "next/server";
import { guideIdSchema } from "@/features/guides/schema";
import { collectionCoverBucket } from "@/features/library/storage";
import { serveCover } from "@/lib/serve-cover";

/**
 * The uploaded cover of a collection, by its id. Anyone may load it while the
 * collection is public; its owner always can.
 */
export async function GET(request: NextRequest, context: RouteContext<"/api/guide-covers/[id]">) {
  const { id } = await context.params;
  const parsed = guideIdSchema.safeParse(id);
  return serveCover(request, collectionCoverBucket, parsed.data ?? null, (db, guide) =>
    db.rpc("guide_cover_file", { p_guide_id: guide }),
  );
}
