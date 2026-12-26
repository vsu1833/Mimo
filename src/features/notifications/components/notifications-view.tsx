"use client";

import { Bell, Ellipsis, Settings, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button, IconButton, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { DropdownMenu } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { fetchNotifications } from "../fetch";
import { applyState, clearAll, readAll, setUnread, useNotificationState } from "../store";
import type { NotificationsPage } from "../types";
import { NotificationRow } from "./notification-row";

/** The full list, a page at a time. */
export function NotificationsView({ initial }: { initial: NotificationsPage }) {
  const toast = useToast();
  const current = useNotificationState();
  const [loaded, setLoaded] = useState(initial.notifications);
  const [following, setNext] = useState(initial.next);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Fresh server data (coming back to the page) starts the list over.
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setLoaded(initial.notifications);
    setNext(initial.next);
  }

  // The page may have been got ready a moment ago: adds what came since.
  useEffect(() => {
    let left = false;
    fetchNotifications({}).then(
      (latest) => {
        if (left) return;
        setUnread(latest.unread);
        setLoaded((shown) => (shown === initial.notifications ? latest.notifications : shown));
        setNext((then) => (then === initial.next ? latest.next : then));
      },
      // Offline, say. What's there is still right as of a moment ago.
      () => {},
    );
    return () => {
      left = true;
    };
  }, [initial]);

  const notifications = applyState(loaded, current);
  const newest = loaded[0]?.createdAt;
  // Clearing everything includes what isn't loaded yet.
  const next = newest && Date.parse(newest) <= current.clearedUntil ? null : following;
  const unread = current.unread ?? initial.unread;

  const run = async (change: Promise<string | null>) => {
    const error = await change;
    if (error) toast({ title: "That didn't work", description: error, tone: "error" });
  };

  const more = async () => {
    setLoading(true);
    try {
      const page = await fetchNotifications({ before: next });
      setLoaded((existing) => {
        const seen = new Set(existing.map((n) => n.id));
        return [...existing, ...page.notifications.filter((n) => !seen.has(n.id))];
      });
      setNext(page.next);
      setUnread(page.unread);
    } catch {
      toast({
        title: "Couldn't load more",
        description: "Check your connection and try again.",
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  if (!notifications.length && !next) {
    return (
      <>
        <PageHeader title="Notifications" />
        <EmptyState
          icon={Bell}
          className="mt-8"
          title="You're all caught up"
          description="When someone follows you, or likes or comments on something you've shared, you'll see it here."
          action={
            <>
              <Link href="/explore" className={buttonClasses({ variant: "secondary" })}>
                Explore
              </Link>
              <Link href="/settings#notifications" className={buttonClasses({ variant: "ghost" })}>
                Notification settings
              </Link>
            </>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        description={
          <span aria-live="polite">{unread ? `${unread} unread` : "Nothing unread"}</span>
        }
        actions={
          <div className="-mr-2 flex items-center">
            {unread && newest ? (
              <Button variant="ghost" size="sm" onClick={() => void run(readAll(newest))}>
                Mark all read
              </Button>
            ) : null}
            <DropdownMenu
              label="Notifications"
              items={[
                {
                  label: "Notification settings",
                  icon: Settings,
                  href: "/settings#notifications",
                },
                { type: "separator" },
                {
                  label: "Clear all",
                  icon: Trash2,
                  disabled: !newest,
                  onSelect: () => setConfirming(true),
                },
              ]}
              renderTrigger={(props) => (
                <IconButton {...props} label="More options">
                  <Ellipsis aria-hidden />
                </IconButton>
              )}
            />
          </div>
        }
      />
      <ul className="mt-4 grid gap-0.5" aria-label="Notifications">
        {notifications.map((notification) => (
          <li key={notification.id} className="min-w-0">
            <NotificationRow notification={notification} now={initial.now} />
          </li>
        ))}
      </ul>
      {next ? (
        <div className="mt-6 flex justify-center">
          <Button variant="secondary" disabled={loading} onClick={() => void more()}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => newest && void run(clearAll(newest))}
        title="Clear all notifications?"
        description="They'll be gone from this list. The likes, comments and follows themselves stay."
        confirmLabel="Clear all"
      />
    </>
  );
}
