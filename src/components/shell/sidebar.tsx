"use client";

import { Bell } from "lucide-react";
import { Suspense } from "react";
import { BrandMark } from "@/components/brand/wordmark";
import { iconButtonClasses } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { Tooltip } from "@/components/ui/tooltip";
import { NotificationsPopover } from "@/features/notifications/components/notifications-popover";
import { UnreadBadge, useBellLabel } from "@/features/notifications/components/unread";
import { AccountMenu } from "./account-menu";
import { NavLink, RailLink } from "./nav-link";
import { homeItem, isActivePath, mainItems, mainPageOf } from "./navigation";
import { useAddress } from "./use-address";

/**
 * A slim rail with the app's five places, and the mark, which leads Home.
 * What's inside each of them is a step away on its pages. At its foot is what's
 * about the person: their notifications and their account.
 */
export function Sidebar() {
  return (
    <aside
      aria-label="Sidebar"
      className="fixed inset-y-0 left-0 z-30 hidden w-rail flex-col justify-between border-r border-line bg-rail md:flex"
    >
      {/* The same, with nothing lit up, until the page's address is known. */}
      <Suspense fallback={<Navigation pathname="" />}>
        <CurrentNavigation />
      </Suspense>
      <div className="flex flex-col items-center pb-3 short:pb-1">
        <Notifications />
        <span aria-hidden className="my-2 h-px w-7 bg-line-strong short:my-1" />
        <AccountMenu side="right" />
      </div>
    </aside>
  );
}

function Notifications() {
  const label = useBellLabel();
  return (
    <Popover
      label="Notifications"
      side="right"
      className="w-92"
      renderTrigger={(props) => (
        <Tooltip label="Notifications" side="right">
          <button
            {...props}
            type="button"
            aria-label={label}
            className={iconButtonClasses({ className: "relative size-10 [&_svg]:size-5" })}
          >
            <Bell strokeWidth={1.75} aria-hidden />
            <UnreadBadge className="ring-rail" />
          </button>
        </Tooltip>
      )}
    >
      {(close) => <NotificationsPopover onClose={close} />}
    </Popover>
  );
}

function CurrentNavigation() {
  return <Navigation pathname={useAddress()} />;
}

function Navigation({ pathname }: { pathname: string }) {
  const here = mainPageOf(pathname);
  return (
    <nav aria-label="Primary" data-eager>
      <RailLink
        href={homeItem.href}
        label={homeItem.label}
        active={isActivePath(pathname, homeItem.href)}
        className="h-topbar text-ink short:h-12"
      >
        {() => <BrandMark className="relative size-7" />}
      </RailLink>
      <ul>
        {mainItems.map((item) => (
          <NavLink key={item.href} item={item} active={item.href === here} />
        ))}
      </ul>
    </nav>
  );
}
