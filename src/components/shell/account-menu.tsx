"use client";

import { LogOut, Map, Palette, Pencil, Settings } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { useFormStatus } from "react-dom";
import { ThemeControl } from "@/components/theme/theme-control";
import { Avatar } from "@/components/ui/avatar";
import { Popover, type PopoverSide } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import { signOut } from "@/features/auth/actions";
import { LOGIN_PATH } from "@/features/auth/routes";
import { useViewer } from "@/features/profile/viewer-context";
import { callAction, SESSION_ENDED } from "@/lib/call-action";
import { cn } from "@/lib/utils";

const rowClasses =
  "flex min-h-9 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-sm text-ink transition-colors hover:bg-surface-muted disabled:opacity-60 pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-muted";

function LogOutButton({ className }: { className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={cn(rowClasses, className)}>
      <LogOut aria-hidden />
      {pending ? "Logging out…" : "Log out"}
    </button>
  );
}

/** Stand-alone log out button. */
export function LogOutForm({ className }: { className?: string }) {
  const toast = useToast();
  const logOut = async () => {
    const failed = await callAction(signOut);
    if (!failed) return;
    // Nobody is signed in here any more, which is what was asked for.
    if (failed.error === SESSION_ENDED) window.location.assign(LOGIN_PATH);
    else toast({ title: "Couldn't log you out", description: failed.error, tone: "error" });
  };
  return (
    <form action={logOut}>
      <LogOutButton className={className} />
    </form>
  );
}

const AvatarPlaceholder = () => (
  <span aria-hidden className="size-8 animate-shimmer rounded-full bg-surface-muted" />
);

function ViewerAvatar() {
  const viewer = useViewer();
  if (!viewer) return <AvatarPlaceholder />;
  return (
    <span aria-hidden className="flex">
      <Avatar name={viewer.displayName} src={viewer.avatarUrl} size="sm" />
    </span>
  );
}

function Who({ onNavigate }: { onNavigate: () => void }) {
  const viewer = useViewer();
  if (!viewer) return null;
  return (
    <Link
      href="/profile"
      onClick={onNavigate}
      className="flex items-center gap-3 rounded-control p-2.5 transition-colors hover:bg-surface-muted"
    >
      <Avatar name={viewer.displayName} src={viewer.avatarUrl} size="md" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-ink">{viewer.displayName}</span>
        <span className="block truncate text-[0.8125rem] text-ink-muted">
          @{viewer.username} · View profile
        </span>
      </span>
    </Link>
  );
}

/** The person's picture, and everything about them and their app behind it. */
export function AccountMenu({ side }: { side?: PopoverSide }) {
  return (
    <Popover
      label="Your account"
      side={side}
      className="w-72"
      renderTrigger={(props) => (
        <button
          {...props}
          type="button"
          aria-label="Your account"
          className="flex size-10 items-center justify-center rounded-full transition-opacity hover:opacity-85"
        >
          <Suspense fallback={<AvatarPlaceholder />}>
            <ViewerAvatar />
          </Suspense>
        </button>
      )}
    >
      {(close) => (
        <div className="p-1.5">
          <Suspense fallback={<div className="h-15" />}>
            <Who onNavigate={close} />
          </Suspense>
          <div className="-mx-1.5 my-1.5 h-px bg-line" />
          <Link href="/map" onClick={close} className={rowClasses}>
            <Map aria-hidden />
            Your map
          </Link>
          <Link href="/profile/edit" onClick={close} className={rowClasses}>
            <Pencil aria-hidden />
            Edit profile
          </Link>
          <Link href="/settings" onClick={close} className={rowClasses}>
            <Settings aria-hidden />
            Settings
          </Link>
          {process.env.NODE_ENV !== "production" ? (
            <Link href="/design-system" onClick={close} className={rowClasses}>
              <Palette aria-hidden />
              Design system
            </Link>
          ) : null}
          <div className="px-1 py-2">
            <ThemeControl fill />
          </div>
          <div className="-mx-1.5 mb-1.5 h-px bg-line" />
          <LogOutForm />
        </div>
      )}
    </Popover>
  );
}
