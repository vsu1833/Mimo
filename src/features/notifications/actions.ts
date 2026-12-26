"use server";

import { z } from "zod";
import { getSessionUser } from "@/features/profile/data";
import { parseTimestamp } from "@/lib/cursor";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

/**
 * Reading and clearing notifications. The database functions only touch the
 * signed-in person's own; each returns what's still unread.
 */

export type NotificationsResult = { ok: true; unread: number } | { ok: false; error: string };

const idsSchema = z.array(z.uuid()).min(1).max(100);

async function change(
  fn: "mark_notifications_read" | "dismiss_notifications",
  which: { ids: string[] } | { until: string },
): Promise<NotificationsResult> {
  if (!(await getSessionUser())) return { ok: false, error: "Sign in to see your notifications." };
  let args: { p_ids: string[] } | { p_until: string };
  if (which && "ids" in which) {
    const ids = idsSchema.safeParse(which.ids);
    if (!ids.success) return { ok: false, error: "That notification isn't available." };
    args = { p_ids: ids.data };
  } else {
    const until = parseTimestamp(which?.until);
    if (!until) return { ok: false, error: "Refresh and try again." };
    args = { p_until: until };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    logger.error("Notifications: change failed", { code: error.code });
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
  return { ok: true, unread: Number(data) || 0 };
}

/** Marks these read, or everything up to and including a moment. */
export async function markRead(which: { ids: string[] } | { until: string }) {
  return change("mark_notifications_read", which);
}

/** Clears these from the list, or everything up to and including a moment. */
export async function dismiss(which: { ids: string[] } | { until: string }) {
  return change("dismiss_notifications", which);
}
