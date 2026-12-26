import type { Current, NotificationsPage } from "./types";

/** Reads from the notifications API in the browser. Throws when it can't. */
async function read<T>(query: string): Promise<T> {
  const response = await fetch(`/api/notifications?${query}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Notifications: ${response.status}`);
  return (await response.json()) as T;
}

/** How many are unread, and whether the person's library is still the same. */
export const fetchCurrent = () => read<Current>("count");

export function fetchNotifications(options: { before?: string | null; limit?: number }) {
  const params = new URLSearchParams();
  if (options.before) params.set("before", options.before);
  if (options.limit) params.set("limit", String(options.limit));
  return read<NotificationsPage>(params.toString());
}
