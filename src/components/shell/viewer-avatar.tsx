"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Tooltip } from "@/components/ui/tooltip";
import { useViewer } from "@/features/profile/viewer-context";
import { cn } from "@/lib/utils";
import { isActivePath } from "./navigation";

function AvatarPlaceholder() {
  return <span aria-hidden className="size-8 animate-shimmer rounded-full bg-surface-muted" />;
}

function ViewerAvatarImage() {
  const viewer = useViewer();
  if (!viewer) return <AvatarPlaceholder />;
  return <Avatar name={viewer.displayName} src={viewer.avatarUrl} size="sm" />;
}

function ViewerTooltipLabel() {
  const viewer = useViewer();
  return <>{viewer ? `${viewer.displayName} · Profile` : "Profile"}</>;
}

/**
 * The signed-in user's avatar, linking to their profile. Used in the desktop
 * rail (`variant="rail"`, with a tooltip) and the phone header.
 */
export function ViewerAvatarLink({ variant }: { variant: "rail" | "header" }) {
  const pathname = usePathname();
  const active = isActivePath(pathname, "/profile");

  const link = (
    <Link
      href="/profile"
      aria-label="Your profile"
      aria-current={active ? "page" : undefined}
      className={cn(
        variant === "rail"
          ? "mt-1 flex size-10 items-center justify-center rounded-xl transition-transform active:scale-95"
          : "ml-0.5 rounded-full",
        active &&
          (variant === "rail"
            ? "ring-2 ring-accent ring-offset-2 ring-offset-rail"
            : "ring-2 ring-accent ring-offset-2 ring-offset-canvas"),
      )}
    >
      <Suspense fallback={<AvatarPlaceholder />}>
        <ViewerAvatarImage />
      </Suspense>
    </Link>
  );

  if (variant === "header") return link;
  return (
    <Tooltip
      label={
        <Suspense fallback="Profile">
          <ViewerTooltipLabel />
        </Suspense>
      }
      side="right"
    >
      {link}
    </Tooltip>
  );
}
