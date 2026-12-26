import "server-only";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { listComments } from "./data";

/**
 * The first comments on a post, kept for the reader only just long enough to
 * have them ready, and when they were read: what someone wrote since is added
 * in their browser (`withOwnChanges`).
 */
export async function readComments(publicationId: string) {
  "use cache: private";
  keepForViewer("talk");
  const at = Date.now();
  return { ...(await listComments(publicationId)), at };
}
