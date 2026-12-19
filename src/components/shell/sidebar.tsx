"use client";

import { Bell, Check, Monitor, Moon, Palette, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useTheme, type Theme } from "@/components/theme/use-theme";
import { Avatar } from "@/components/ui/avatar";
import { Tooltip } from "@/components/ui/tooltip";
import { getSampleItem } from "@/fixtures/content";
import { getSampleCollection, getSamplePerson, sampleActivity } from "@/fixtures/social";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AccountSection } from "./account-section";
import { isActivePath, mainNav } from "./navigation";
import { ViewerAvatarLink } from "./viewer-avatar";

const railNav = mainNav.filter((item) => item.href !== "/profile");

const activityVerbs = {
  saved: "saved",
  recommended: "recommended",
  "added-to-collection": "added to",
  "created-collection": "started",
} as const;

const themeOptions: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "dark", label: "Dark", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
  { value: "system", label: "System", icon: Monitor },
];

/**
 * Slim, icon-based vertical navigation rail inspired by gallery-first libraries.
 * Preserves all five main sections (Home, Explore, Map, My Library, and Profile
 * at the bottom) alongside Notifications and Appearance/Settings.
 */
export function Sidebar() {
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const [openPanel, setOpenPanel] = useState<"notifications" | "settings" | null>(null);
  const [unreadCleared, setUnreadCleared] = useState(false);
  const bottomClusterRef = useRef<HTMLDivElement>(null);
  const notificationsId = useId();
  const settingsId = useId();

  useEffect(() => {
    if (!openPanel) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!bottomClusterRef.current?.contains(event.target as Node)) setOpenPanel(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenPanel(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openPanel]);

  return (
    <aside
      aria-label="Main"
      className="fixed inset-y-0 left-0 z-30 hidden w-rail flex-col items-center border-r border-line bg-rail py-3.5 md:flex"
    >
      {/* Keepsake brand mark */}
      <Tooltip label="Keepsake · Home" side="right">
        <Link
          href="/home"
          aria-label="Keepsake home"
          className="flex size-10 items-center justify-center rounded-xl text-ink transition-colors hover:bg-surface-muted"
        >
          <svg viewBox="0 0 28 28" className="size-6" fill="none" aria-hidden>
            <path
              d="M7.5 4.75A2.25 2.25 0 0 1 9.75 2.5h8.5a2.25 2.25 0 0 1 2.25 2.25v20.2a.45.45 0 0 1-.71.36L14 21.15l-5.79 4.16a.45.45 0 0 1-.71-.36V4.75Z"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <circle cx="14" cy="10.25" r="2.1" className="fill-accent" />
          </svg>
        </Link>
      </Tooltip>

      {/* Primary vertical navigation */}
      <nav className="mt-5 flex flex-1 flex-col items-center gap-1.5" aria-label="Primary">
        {railNav.map((item) => {
          const active = isActivePath(pathname, item.href);
          const Icon = item.icon;
          return (
            <Tooltip key={item.href} label={item.label} side="right">
              <Link
                href={item.href}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex size-10 items-center justify-center rounded-xl border transition-[background-color,border-color,color,box-shadow] duration-150",
                  active
                    ? "border-line-strong bg-surface-raised text-ink shadow-1"
                    : "border-transparent text-ink-subtle hover:bg-surface-muted/80 hover:text-ink",
                )}
              >
                {active ? (
                  <span
                    aria-hidden
                    className="absolute -left-[0.8125rem] h-4 w-0.5 rounded-full bg-accent"
                  />
                ) : null}
                <Icon className="size-[1.1875rem]" strokeWidth={active ? 2 : 1.7} aria-hidden />
              </Link>
            </Tooltip>
          );
        })}
      </nav>

      {/* Bottom utilities: Notifications, Settings, Profile */}
      <div ref={bottomClusterRef} className="relative mt-auto flex flex-col items-center gap-1.5">
        <Tooltip label="Notifications" side="right">
          <button
            type="button"
            aria-label="Notifications"
            aria-expanded={openPanel === "notifications"}
            aria-controls={notificationsId}
            onClick={() => {
              setUnreadCleared(true);
              setOpenPanel((prev) => (prev === "notifications" ? null : "notifications"));
            }}
            className={cn(
              "relative flex size-10 items-center justify-center rounded-xl border transition-colors",
              openPanel === "notifications"
                ? "border-line-strong bg-surface-raised text-ink shadow-1"
                : "border-transparent text-ink-subtle hover:bg-surface-muted/80 hover:text-ink",
            )}
          >
            <Bell className="size-[1.1875rem]" strokeWidth={1.75} aria-hidden />
            {!unreadCleared ? (
              <span
                aria-hidden
                className="absolute top-2.5 right-2.5 size-1.5 rounded-full bg-accent ring-2 ring-rail"
              />
            ) : null}
          </button>
        </Tooltip>

        <Tooltip label="Appearance & settings" side="right">
          <button
            type="button"
            aria-label="Appearance & settings"
            aria-expanded={openPanel === "settings"}
            aria-controls={settingsId}
            onClick={() => setOpenPanel((prev) => (prev === "settings" ? null : "settings"))}
            className={cn(
              "flex size-10 items-center justify-center rounded-xl border transition-colors",
              openPanel === "settings"
                ? "border-line-strong bg-surface-raised text-ink shadow-1"
                : "border-transparent text-ink-subtle hover:bg-surface-muted/80 hover:text-ink",
            )}
          >
            <Settings className="size-[1.1875rem]" strokeWidth={1.75} aria-hidden />
          </button>
        </Tooltip>

        <ViewerAvatarLink variant="rail" />

        {/* Notifications popover */}
        {openPanel === "notifications" ? (
          <div
            id={notificationsId}
            role="dialog"
            aria-label="Notifications"
            className="absolute bottom-12 left-full z-50 ml-3 w-80 animate-pop-in rounded-card border border-line bg-surface-raised p-3.5 shadow-3"
          >
            <div className="flex items-center justify-between border-b border-line pb-2.5">
              <p className="text-sm font-medium text-ink">Activity</p>
              <span className="text-[0.6875rem] text-ink-subtle">Sample preview</span>
            </div>
            <ul className="mt-2 grid gap-1">
              {sampleActivity.slice(0, 4).map((entry) => {
                const actor = getSamplePerson(entry.actorId);
                if (!actor) return null;
                const item = entry.itemId ? getSampleItem(entry.itemId) : undefined;
                const collection = entry.collectionId
                  ? getSampleCollection(entry.collectionId)
                  : undefined;
                return (
                  <li
                    key={entry.id}
                    className="flex items-start gap-2.5 rounded-control p-2 transition-colors hover:bg-surface-muted/60"
                  >
                    <Avatar name={actor.name} size="xs" className="mt-0.5" />
                    <div className="min-w-0 flex-1 text-xs leading-relaxed">
                      <p className="text-ink-muted">
                        <span className="font-medium text-ink">{actor.name}</span>{" "}
                        {activityVerbs[entry.action]}{" "}
                        {item ? (
                          <span className="font-medium text-ink">{item.title}</span>
                        ) : collection ? (
                          <span className="font-medium text-ink">{collection.title}</span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-[0.6875rem] text-ink-subtle">
                        {formatDate(entry.at)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 border-t border-line pt-2.5">
              <Link
                href="/explore"
                onClick={() => setOpenPanel(null)}
                className="block text-center text-xs font-medium text-ink-muted transition-colors hover:text-ink"
              >
                Discover more in Explore
              </Link>
            </div>
          </div>
        ) : null}

        {/* Settings / Appearance popover */}
        {openPanel === "settings" ? (
          <div
            id={settingsId}
            role="dialog"
            aria-label="Appearance and settings"
            className="absolute bottom-0 left-full z-50 ml-3 w-64 animate-pop-in rounded-card border border-line bg-surface-raised p-3.5 shadow-3"
          >
            <AccountSection onNavigate={() => setOpenPanel(null)} />

            <p className="mt-3 border-t border-line pt-3 text-xs font-medium tracking-wider text-ink-subtle uppercase">
              Appearance
            </p>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-control bg-surface-muted p-1">
              {themeOptions.map((option) => {
                const Icon = option.icon;
                const active = theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setTheme(option.value)}
                    aria-pressed={active}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-lg py-2 text-xs font-medium transition-colors",
                      active
                        ? "bg-surface-raised text-ink shadow-1"
                        : "text-ink-muted hover:text-ink",
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden />
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 border-t border-line pt-3">
              <p className="text-xs font-medium tracking-wider text-ink-subtle uppercase">
                Shortcuts
              </p>
              <dl className="mt-2 grid gap-1.5 text-xs">
                <div className="flex items-center justify-between text-ink-muted">
                  <dt>Focus search</dt>
                  <dd className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-[0.6875rem] text-ink">
                    /
                  </dd>
                </div>
                <div className="flex items-center justify-between text-ink-muted">
                  <dt>Save quick note</dt>
                  <dd className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-[0.6875rem] text-ink">
                    ⌘ ↵
                  </dd>
                </div>
              </dl>
            </div>

            {process.env.NODE_ENV !== "production" ? (
              <div className="mt-3 border-t border-line pt-2.5">
                <Link
                  href="/design-system"
                  onClick={() => setOpenPanel(null)}
                  className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  <span className="inline-flex items-center gap-2">
                    <Palette className="size-3.5" aria-hidden />
                    Design system
                  </span>
                  <Check className="size-3.5 opacity-0" aria-hidden />
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
