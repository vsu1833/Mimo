"use client";

import { Plus } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type FormEvent } from "react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip } from "@/components/ui/tooltip";
import { GetStartedPopover } from "./get-started-popover";
import { useLibrarySession } from "./library-session";
import { useSaveDialog } from "./save-dialog";

/**
 * Desktop/tablet top header:
 * - Left: Get Started onboarding checklist progress
 * - Center: Wide search bar synced live with Home & Library
 * - Right: Quick Save action, theme toggle, and preview indicator
 */
export function Topbar() {
  const searchRef = useRef<HTMLInputElement>(null);
  const { searchQuery, setSearchQuery } = useLibrarySession();
  const openSave = useSaveDialog();
  const pathname = usePathname();
  const router = useRouter();

  // "/" focuses search from anywhere (unless the user is typing).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.key !== "/" ||
        target.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
      ) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    const supportsLiveFilter = pathname === "/home" || pathname.startsWith("/library");
    if (!supportsLiveFilter) {
      router.push(trimmed ? `/home?q=${encodeURIComponent(trimmed)}` : "/home");
    }
  };

  return (
    <header className="sticky top-0 z-20 hidden h-topbar items-center gap-4 border-b border-line/60 bg-canvas/85 px-6 backdrop-blur-xl md:flex lg:px-8">
      <div className="flex shrink-0 items-center">
        <GetStartedPopover />
      </div>

      <form role="search" onSubmit={handleSubmit} className="mx-auto w-full max-w-xl flex-1 px-2">
        <label htmlFor="global-search" className="sr-only">
          Search your saves
        </label>
        <SearchField
          ref={searchRef}
          id="global-search"
          name="q"
          placeholder="Search your saves"
          shortcut="/"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          onClear={() => setSearchQuery("")}
          inputClassName="h-10 border-line bg-surface/90 hover:border-line-strong"
        />
      </form>

      <div className="flex shrink-0 items-center gap-2">
        <Tooltip
          label="Sample library content. Persistence arrives in a later stage."
          side="bottom"
          tooltipClassName="left-auto right-0 translate-x-0"
        >
          <Badge tone="outline" tabIndex={0} className="hidden cursor-default xl:inline-flex">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />
            Sample data
          </Badge>
        </Tooltip>
        <Button variant="secondary" size="sm" onClick={openSave} className="h-9 bg-surface px-3.5">
          <Plus className="size-4" strokeWidth={2.2} aria-hidden />
          <span>Save</span>
        </Button>
        <ThemeToggle className="size-9 bg-surface" />
      </div>
    </header>
  );
}
