"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/brand/wordmark";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";
import { GetStartedPopover } from "./get-started-popover";
import { isActivePath, mainNav } from "./navigation";
import { useSaveDialog } from "./save-dialog";
import { ViewerAvatarLink } from "./viewer-avatar";

/** Compact header for phones. Profile & Get Started live here so BottomNav stays focused. */
export function MobileHeader() {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-line/70 bg-canvas/85 px-4 backdrop-blur-xl md:hidden">
      <Link href="/home" aria-label="Keepsake home" className="shrink-0">
        <Wordmark className="text-[1.5rem]" />
      </Link>
      <div className="flex items-center gap-1.5">
        <GetStartedPopover compact />
        <ThemeToggle className="size-9 border-0" />
        <ViewerAvatarLink variant="header" />
      </div>
    </header>
  );
}

const tabs = mainNav.filter((item) => item.href !== "/profile");

export function BottomNav() {
  const pathname = usePathname();
  const openSave = useSaveDialog();

  const renderTab = (item: (typeof tabs)[number]) => {
    const active = isActivePath(pathname, item.href);
    const Icon = item.icon;
    return (
      <li key={item.href} className="flex-1">
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex h-full flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium transition-colors",
            active ? "text-ink" : "text-ink-subtle hover:text-ink-muted",
          )}
        >
          <Icon
            className={cn("size-[1.35rem]", active && "text-accent")}
            strokeWidth={active ? 2 : 1.75}
            aria-hidden
          />
          {item.label === "My Library" ? "Library" : item.label}
        </Link>
      </li>
    );
  };

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <ul className="mx-auto flex h-bottomnav max-w-lg items-stretch px-2">
        {tabs.slice(0, 2).map(renderTab)}
        <li className="flex flex-1 items-center justify-center">
          <button
            type="button"
            onClick={openSave}
            aria-label="Save anything"
            className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-ink shadow-2 transition-transform duration-200 active:scale-95"
          >
            <Plus className="size-6" strokeWidth={2.25} aria-hidden />
          </button>
        </li>
        {tabs.slice(2).map(renderTab)}
      </ul>
    </nav>
  );
}
