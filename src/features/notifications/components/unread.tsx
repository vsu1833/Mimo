"use client";

import { cn } from "@/lib/utils";
import { useNotificationState } from "../store";
import { badgeText } from "../types";

/** The number on a bell. The bell's own label says it in words. */
export function UnreadBadge({ className }: { className?: string }) {
  const text = badgeText(useNotificationState().unread ?? 0);
  if (!text) return null;
  return (
    <span
      aria-hidden
      className={cn(
        "absolute -top-0.5 -right-0.5 flex h-[1.05rem] min-w-[1.05rem] items-center justify-center rounded-full bg-accent px-1 text-[0.625rem] leading-none font-semibold text-accent-ink tabular-nums ring-2 ring-canvas",
        className,
      )}
    >
      {text}
    </span>
  );
}

export function useBellLabel() {
  const unread = useNotificationState().unread ?? 0;
  return unread > 0 ? `Notifications, ${unread} unread` : "Notifications";
}
