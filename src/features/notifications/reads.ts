import "server-only";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { listNotifications } from "./data";

/**
 * The first notifications, kept only just long enough to have them ready. The
 * page asks for what came since as soon as it's open.
 */
export async function readNotifications() {
  "use cache: private";
  keepForViewer("talk");
  return listNotifications();
}
