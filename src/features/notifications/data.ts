import "server-only";
import { getSessionUser } from "@/features/profile/data";
import { encodeCursor, parseCursor } from "@/lib/cursor";
import { createClient } from "@/lib/supabase/server";
import { NOTIFICATIONS_PAGE, toNotification, type Current, type NotificationsPage } from "./types";

/**
 * Reads for notifications. `own_notifications` only returns the caller's, and
 * leaves out anything whose person or content isn't available right now. The
 * unread count comes from the same view, so it always matches the list.
 */

export async function getUnreadCount(): Promise<number> {
  if (!(await getSessionUser())) return 0;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("unread_notifications");
  if (error) throw new Error(`Couldn't count notifications: ${error.message}`);
  return Number(data) || 0;
}

/** The unread count, and a mark of the person's library as it is now. */
export async function getCurrent(): Promise<Current | null> {
  if (!(await getSessionUser())) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("whats_current").single();
  if (error) throw new Error(`Couldn't check what's current: ${error.message}`);
  return { unread: Number(data.unread) || 0, library: data.library };
}

export async function listNotifications(
  options: { before?: string | null; limit?: number } = {},
): Promise<NotificationsPage> {
  const now = Date.now();
  if (!(await getSessionUser())) return { notifications: [], next: null, unread: 0, now };
  const limit = Math.min(Math.max(options.limit ?? NOTIFICATIONS_PAGE, 1), 50);
  const supabase = await createClient();
  let query = supabase
    .from("own_notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  const cursor = parseCursor(options.before);
  if (cursor) {
    query = query.or(
      `created_at.lt."${cursor.at}",and(created_at.eq."${cursor.at}",id.lt.${cursor.id})`,
    );
  }
  const [{ data, error }, unread] = await Promise.all([query, getUnreadCount()]);
  if (error) throw new Error(`Couldn't load notifications: ${error.message}`);
  const rows = (data ?? []).slice(0, limit);
  const last = rows.at(-1);
  return {
    notifications: rows.flatMap((row) => toNotification(row) ?? []),
    next:
      (data ?? []).length > limit && last?.created_at && last.id
        ? encodeCursor(last.created_at, last.id)
        : null,
    unread,
    now,
  };
}
