import "server-only";
import { cache } from "react";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { listOwnRestrictions } from "./data";

async function readRestrictions() {
  "use cache: private";
  keepForViewer("others");
  return listOwnRestrictions();
}

/**
 * What moderators have limited of someone's own, kept for them for a moment
 * (see `keepForViewer`): only to say so. The database is what limits it.
 * A page that shows it below something else can ask for it first.
 */
export const readOwnRestrictions = cache(readRestrictions);
