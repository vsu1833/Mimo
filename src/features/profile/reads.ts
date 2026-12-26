import "server-only";
import { redirect } from "next/navigation";
import { LOGIN_PATH, ONBOARDING_PATH } from "@/features/auth/routes";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { getViewer } from "./data";
import type { Viewer } from "./types";

/**
 * Who is reading, kept for them like the rest of the page (see
 * `keepForViewer`). A page that asks `getViewer` first can't be got ready
 * before it's clicked, and neither can anything below that.
 *
 * It only says whose name to show. What someone may see or do is decided by
 * the proxy, each action and the database, every time.
 */
export async function readViewer(): Promise<Viewer | null> {
  "use cache: private";
  keepForViewer();
  return getViewer();
}

/** The same for pages inside the app: signed in and set up, or sent there. */
export async function readOwner(): Promise<Viewer> {
  const viewer = await readViewer();
  if (!viewer) redirect(LOGIN_PATH);
  if (!viewer.onboarded) redirect(ONBOARDING_PATH);
  return viewer;
}
