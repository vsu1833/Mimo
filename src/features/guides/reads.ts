import "server-only";
import { cache } from "react";
import { getOwnCopies } from "@/features/community/data";
import { getViewer } from "@/features/profile/data";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { getPublicGuide } from "./data";

async function readGuide(slug: string) {
  "use cache: private";
  keepForViewer("others");
  const [guide, viewer] = await Promise.all([getPublicGuide(slug), getViewer()]);
  const username = viewer?.username ?? null;
  const copies =
    guide && username && username !== guide.author.username
      ? await getOwnCopies(guide.entries.map((entry) => entry.recommendation.id))
      : {};
  return { guide, reader: { username, copies, asOf: Date.now() } };
}

/**
 * A public collection's page, who is looking at it and what they have of it
 * already, kept for them for a moment (see `keepForViewer`). Asked for once,
 * though its title needs it too.
 */
export const readPublicGuide = cache(readGuide);
