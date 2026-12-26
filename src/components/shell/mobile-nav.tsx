"use client";

import { Bell, Plus, Search } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { Suspense, useState } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { IconButton, iconButtonClasses } from "@/components/ui/button";
import { APP_NAME } from "@/config/name";
import { UnreadBadge, useBellLabel } from "@/features/notifications/components/unread";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./account-menu";
import {
  homeItem,
  isEditorPath,
  mainItems,
  mainPageOf,
  saveStartOn,
  type NavItem,
} from "./navigation";
import { useSaveDialog } from "./save-dialog";
import { SearchSheet } from "./search";
import { useAddress } from "./use-address";

/** The top of the screen on a phone: search, notifications and the account. */
export function MobileHeader() {
  const [searching, setSearching] = useState(false);
  const bellLabel = useBellLabel();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-canvas pr-2 pl-4 md:hidden">
      <Link href={homeItem.href} aria-label={`${APP_NAME}, home`} className="shrink-0">
        <Wordmark />
      </Link>
      <div className="flex items-center gap-0.5">
        <IconButton label="Search" onClick={() => setSearching(true)} aria-haspopup="dialog">
          <Search strokeWidth={1.75} aria-hidden />
        </IconButton>
        <Link
          href="/notifications"
          aria-label={bellLabel}
          className={iconButtonClasses({ className: "relative" })}
        >
          <Bell strokeWidth={1.75} aria-hidden />
          <UnreadBadge />
        </Link>
        <AccountMenu />
      </div>
      {searching ? <SearchSheet onClose={() => setSearching(false)} /> : null}
    </header>
  );
}

/** The app's five places, as in the sidebar of a wider screen, and Save above them. */
export function BottomNav() {
  return (
    <div className="md:hidden">
      <Suspense fallback={null}>
        <SaveAnything />
      </Suspense>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)]"
      >
        <Suspense fallback={<Tabs pathname="" />}>
          <CurrentTabs />
        </Suspense>
      </nav>
    </div>
  );
}

/**
 * Pages about something else entirely, that fill the screen to the very bottom,
 * or where it would cover what can be done with each post.
 */
const WITHOUT_SAVE = /^\/(settings|admin|map|notifications|community|p)(\/|$)/;

/** Always within reach of a thumb, except where something is being edited. */
function SaveAnything() {
  const pathname = useAddress();
  const openSave = useSaveDialog();
  if (isEditorPath(pathname) || WITHOUT_SAVE.test(pathname)) return null;
  return (
    <button
      type="button"
      onClick={() => openSave(saveStartOn(pathname))}
      aria-label="Save anything"
      className="fixed right-4 bottom-[calc(var(--spacing-bottomnav)+env(safe-area-inset-bottom)+1rem)] z-30 flex size-13 items-center justify-center rounded-card bg-ink text-canvas shadow-2 transition-opacity active:opacity-80"
    >
      <Plus className="size-6" strokeWidth={2.25} aria-hidden />
    </button>
  );
}

function CurrentTabs() {
  return <Tabs pathname={useAddress()} />;
}

function Tabs({ pathname }: { pathname: string }) {
  const here = mainPageOf(pathname);
  return (
    <ul className="mx-auto flex h-bottomnav max-w-lg items-stretch px-1">
      {mainItems.map((item) => (
        <Tab key={item.href} item={item} active={item.href === here} />
      ))}
    </ul>
  );
}

function Tab({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <li className="flex-1">
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className="flex h-full items-stretch justify-center whitespace-nowrap"
      >
        <TabFace item={item} active={active} />
      </Link>
    </li>
  );
}

/** Lights up as soon as it's tapped, before the page has arrived. */
function TabFace({ item, active }: { item: NavItem; active: boolean }) {
  const { pending } = useLinkStatus();
  const on = active || pending;
  const Icon = item.icon;
  return (
    <span
      className={cn(
        "flex flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium transition-colors duration-100",
        on ? "text-ink" : "text-ink-subtle",
      )}
    >
      <Icon className="size-[1.3rem]" strokeWidth={on ? 2.1 : 1.75} aria-hidden />
      {item.label}
    </span>
  );
}
