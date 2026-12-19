"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Globe } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import {
  homeCategories,
  sourceFilterOptions,
  type HomeCategoryId,
  type SourceFilterId,
} from "@/features/home/categories";

const pillBase =
  "inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[0.8125rem] font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 [&_svg]:size-3.5";
const pillIdle = "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink";
const pillActive = "border-ink bg-ink text-canvas";

/**
 * Horizontally scrollable category bar below the top header.
 * Features a working Sources filter dropdown plus the 12 topic/media chips.
 */
export function CategoryBar({
  activeCategory,
  onSelectCategory,
  activeSource,
  onSelectSource,
}: {
  activeCategory: HomeCategoryId;
  onSelectCategory: (id: HomeCategoryId) => void;
  activeSource: SourceFilterId;
  onSelectSource: (id: SourceFilterId) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    updateScrollEdges();
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateScrollEdges);
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateScrollEdges]);

  const scrollByAmount = (delta: number) => {
    scrollerRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  const activeSourceLabel =
    sourceFilterOptions.find((option) => option.id === activeSource)?.label ?? "Sources";

  const sourceMenuItems: MenuEntry[] = sourceFilterOptions.map((option) => ({
    label: option.label,
    checked: activeSource === option.id,
    onSelect: () => onSelectSource(option.id),
  }));

  return (
    <div className="relative flex items-center gap-2">
      {/* Sources dropdown sits outside overflow-x-auto so its menu never clips */}
      <DropdownMenu
        label="Filter by source"
        align="start"
        items={sourceMenuItems}
        renderTrigger={(props) => (
          <button
            {...props}
            type="button"
            className={cn(pillBase, activeSource !== "all" ? pillActive : pillIdle)}
          >
            <Globe aria-hidden />
            <span>{activeSource === "all" ? "Sources" : activeSourceLabel}</span>
            <ChevronDown className="opacity-70" aria-hidden />
          </button>
        )}
      />

      <div className="relative min-w-0 flex-1">
        {canScrollLeft ? (
          <button
            type="button"
            aria-label="Scroll categories left"
            onClick={() => scrollByAmount(-240)}
            className="absolute top-1/2 left-0 z-10 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface-raised text-ink-muted shadow-1 transition-colors hover:text-ink md:flex"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
        ) : null}

        <div
          ref={scrollerRef}
          onScroll={updateScrollEdges}
          role="group"
          aria-label="Categories"
          className={cn(
            "scrollbar-none flex items-center gap-2 overflow-x-auto py-0.5",
            canScrollRight && "fade-x pr-6",
            canScrollLeft && "pl-6",
          )}
        >
          {homeCategories.map((category) => {
            const Icon = category.icon;
            const active = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectCategory(active ? "all" : category.id)}
                className={cn(pillBase, active ? pillActive : pillIdle)}
              >
                <Icon aria-hidden />
                <span>{category.label}</span>
              </button>
            );
          })}
        </div>

        {canScrollRight ? (
          <button
            type="button"
            aria-label="Scroll categories right"
            onClick={() => scrollByAmount(240)}
            className="absolute top-1/2 right-0 z-10 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface-raised text-ink-muted shadow-1 transition-colors hover:text-ink md:flex"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  );
}
