"use client";

import { KeyRound, LogOut, Pencil } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { useFormStatus } from "react-dom";
import { Avatar } from "@/components/ui/avatar";
import { signOut } from "@/features/auth/actions";
import { useViewer } from "@/features/profile/viewer-context";
import { cn } from "@/lib/utils";

const rowClasses =
  "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-60";

function ViewerSummary() {
  const viewer = useViewer();
  if (!viewer) return null;
  return (
    <div className="flex items-center gap-2.5 px-1 pb-2.5">
      <Avatar name={viewer.displayName} src={viewer.avatarUrl} size="md" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-ink">{viewer.displayName}</p>
        <p className="truncate text-xs text-ink-muted">@{viewer.username}</p>
      </div>
    </div>
  );
}

function LogOutButton({ className }: { className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={cn(rowClasses, className)}>
      <LogOut className="size-3.5" aria-hidden />
      {pending ? "Logging out…" : "Log out"}
    </button>
  );
}

/** Account block for the settings popover: who's signed in, profile, log out. */
export function AccountSection({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div>
      <Suspense
        fallback={<div className="mb-2.5 h-10 animate-shimmer rounded-lg bg-surface-muted" />}
      >
        <ViewerSummary />
      </Suspense>
      <div className="grid gap-0.5">
        <Link href="/profile/edit" onClick={onNavigate} className={rowClasses}>
          <Pencil className="size-3.5" aria-hidden />
          Edit profile
        </Link>
        <Link href="/update-password" onClick={onNavigate} className={rowClasses}>
          <KeyRound className="size-3.5" aria-hidden />
          Change password
        </Link>
        <form action={signOut}>
          <LogOutButton />
        </form>
      </div>
    </div>
  );
}

/** Stand-alone log out button (profile page on phones). */
export function LogOutForm({ className }: { className?: string }) {
  return (
    <form action={signOut}>
      <LogOutButton className={className} />
    </form>
  );
}
