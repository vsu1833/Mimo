"use client";

import { Check, Ellipsis, ShieldAlert, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { formatFullDate, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { clearOne, readOne } from "../store";
import type { Notification } from "../types";

/**
 * One notification. The whole row opens what it's about and marks it read; a
 * dot marks what's new. The rest is out of the way until the row is pointed at.
 */
export function NotificationRow({
  notification: n,
  now,
  compact = false,
  onOpen,
}: {
  notification: Notification;
  now: number;
  /** In the bell's popover. */
  compact?: boolean;
  onOpen?: () => void;
}) {
  const toast = useToast();
  const run = async (change: Promise<string | null>) => {
    const error = await change;
    if (error) toast({ title: "That didn't work", description: error, tone: "error" });
  };

  return (
    <article
      className={cn(
        "group/row relative flex items-start gap-3 rounded-control transition-colors focus-within:bg-surface-muted/70 hover:bg-surface-muted/70",
        compact ? "px-3 py-2.5" : "-mx-3 px-3 py-3",
      )}
    >
      <span className="relative shrink-0">
        {n.actor ? (
          <Avatar name={n.actor.displayName} src={n.actor.avatarUrl} size={compact ? "sm" : "md"} />
        ) : (
          <span
            className={cn(
              "flex items-center justify-center rounded-full bg-surface-muted text-ink-muted",
              compact ? "size-8" : "size-10",
            )}
          >
            <ShieldAlert className="size-4" aria-hidden />
          </span>
        )}
        {n.read ? null : (
          <span
            aria-hidden
            className="absolute -top-0.5 -left-0.5 size-3 rounded-full border-2 border-canvas bg-accent"
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "leading-snug break-words text-ink-muted",
            compact ? "text-[0.8125rem]" : "text-sm",
          )}
        >
          <Link
            href={n.href as Route}
            onClick={() => {
              void run(readOne(n));
              onOpen?.();
            }}
            className="after:absolute after:inset-0 after:rounded-control focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-ink"
          >
            {n.read ? null : <span className="sr-only">Unread: </span>}
            {n.actor ? (
              <>
                <span className="font-medium text-ink">{n.actor.displayName}</span>{" "}
              </>
            ) : null}
            {n.text}
            {n.subject ? (
              <>
                {n.actor ? " " : <br />}
                <span className="font-medium text-ink">{n.subject}</span>
              </>
            ) : null}
          </Link>
        </p>
        {n.excerpt ? (
          <p
            className={cn(
              "mt-0.5 break-words text-ink",
              compact ? "line-clamp-1 text-[0.8125rem]" : "line-clamp-2 text-sm",
            )}
          >
            “{n.excerpt}”
          </p>
        ) : null}
        <p className="mt-0.5 text-xs text-ink-subtle">
          <time dateTime={n.createdAt} title={formatFullDate(n.createdAt)}>
            {formatRelative(n.createdAt, now)}
          </time>
          {n.actor && !compact ? ` · @${n.actor.username}` : null}
        </p>
      </div>
      {/* Shown when the row is pointed at or tabbed into; on touch there's nothing to point with. */}
      <div
        className={cn(
          "z-10 flex shrink-0 items-center transition-opacity pointer-fine:opacity-0 pointer-fine:group-focus-within/row:opacity-100 pointer-fine:group-hover/row:opacity-100",
          compact
            ? "absolute top-1 right-1 rounded-control bg-surface-muted pointer-coarse:hidden"
            : "relative -my-1 -mr-1.5 max-sm:hidden",
        )}
      >
        {n.read ? null : (
          <IconButton label="Mark as read" size="sm" onClick={() => void run(readOne(n))}>
            <Check aria-hidden />
          </IconButton>
        )}
        <IconButton label="Clear notification" size="sm" onClick={() => void run(clearOne(n))}>
          <X aria-hidden />
        </IconButton>
      </div>
      {compact ? null : (
        <div className="relative z-10 -my-1 -mr-1.5 sm:hidden">
          <DropdownMenu
            label="Notification"
            items={[
              ...(n.read
                ? []
                : [{ label: "Mark as read", icon: Check, onSelect: () => void run(readOne(n)) }]),
              { label: "Clear", icon: X, onSelect: () => void run(clearOne(n)) },
            ]}
            renderTrigger={(props) => (
              <IconButton {...props} label="Options" size="sm">
                <Ellipsis aria-hidden />
              </IconButton>
            )}
          />
        </div>
      )}
    </article>
  );
}
