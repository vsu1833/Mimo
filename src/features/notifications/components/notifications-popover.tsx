"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { textLinkClasses } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { fetchNotifications } from "../fetch";
import { applyState, readAll, setUnread, useNotificationState } from "../store";
import { NOTIFICATIONS_PREVIEW, type NotificationsPage } from "../types";
import { NotificationRow } from "./notification-row";

/** What the bell opens: the latest few, and the way to the rest. */
export function NotificationsPopover({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const current = useNotificationState();
  const [page, setPage] = useState<NotificationsPage | "failed" | null>(null);

  const load = useCallback(
    () =>
      fetchNotifications({ limit: NOTIFICATIONS_PREVIEW }).then(
        (loaded) => {
          setPage(loaded);
          setUnread(loaded.unread);
        },
        () => setPage("failed"),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const loaded = page && page !== "failed" ? page : null;
  const notifications = loaded ? applyState(loaded.notifications, current) : [];
  const newest = loaded?.notifications[0]?.createdAt;

  const markAll = async () => {
    if (!newest) return;
    const error = await readAll(newest);
    if (error) toast({ title: "That didn't work", description: error, tone: "error" });
  };

  return (
    <div className="flex max-h-[min(34rem,calc(100dvh-6rem))] flex-col p-1.5">
      <div className="flex h-10 items-center justify-between gap-3 px-3">
        <h2 className="text-sm text-ink">Notifications</h2>
        {current.unread && newest ? (
          <button
            type="button"
            onClick={() => void markAll()}
            className="text-[0.8125rem] text-ink-muted transition-colors hover:text-ink"
          >
            Mark all read
          </button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" aria-busy={page === null || undefined}>
        {page === null ? (
          <div role="status" aria-label="Loading notifications" className="grid gap-5 px-3 py-2.5">
            {[0, 1, 2].map((key) => (
              <div key={key} className="flex gap-3">
                <Skeleton className="size-8 rounded-full" />
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-3 w-4/5" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
              </div>
            ))}
          </div>
        ) : page === "failed" ? (
          <div role="alert" className="px-3 py-8 text-center text-sm text-ink-muted">
            <p>Couldn&rsquo;t load your notifications.</p>
            <button
              type="button"
              onClick={() => {
                setPage(null);
                void load();
              }}
              className={cn(textLinkClasses, "mt-2")}
            >
              Try again
            </button>
          </div>
        ) : notifications.length ? (
          <ul className="grid gap-0.5" aria-label="Latest notifications">
            {notifications.map((notification) => (
              <li key={notification.id}>
                <NotificationRow
                  notification={notification}
                  now={page.now}
                  compact
                  onOpen={onClose}
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-ink">You&rsquo;re all caught up</p>
            <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-muted">
              New followers, likes and comments show up here.
            </p>
          </div>
        )}
      </div>
      <div className="mt-1.5 flex items-center justify-between border-t border-line px-3 pt-1.5 text-[0.8125rem] text-ink-muted">
        <Link
          href="/notifications"
          onClick={onClose}
          className="py-1 transition-colors hover:text-ink"
        >
          See all
        </Link>
        <Link
          href="/settings#notifications"
          onClick={onClose}
          className="py-1 transition-colors hover:text-ink"
        >
          Settings
        </Link>
      </div>
    </div>
  );
}
