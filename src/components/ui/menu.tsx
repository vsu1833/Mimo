"use client";

import { Check, type LucideIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { cn } from "@/lib/utils";

export type MenuEntry =
  | {
      type?: "item";
      label: string;
      icon?: LucideIcon;
      onSelect?: () => void;
      /** Leads to a page instead of doing something. */
      href?: Route;
      /** The page being shown now. */
      current?: boolean;
      disabled?: boolean;
      tone?: "default" | "danger";
      /** Renders as a radio item (e.g. sort options). */
      checked?: boolean;
      hint?: string;
    }
  | { type: "separator" }
  | { type: "label"; label: string };

export interface MenuTriggerProps {
  ref: Ref<HTMLButtonElement>;
  onClick: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  "aria-haspopup": "menu";
  "aria-expanded": boolean;
  "aria-controls": string;
}

/**
 * Accessible dropdown menu (WAI-ARIA menu button pattern): arrow keys,
 * Home/End, Escape and Tab to close, focus returns to the trigger.
 */
export function DropdownMenu({
  renderTrigger,
  items,
  label,
  align = "end",
  side = "bottom",
  className,
}: {
  renderTrigger: (props: MenuTriggerProps) => ReactNode;
  items: MenuEntry[];
  /** Accessible name of the menu. */
  label: string;
  align?: "start" | "end";
  side?: "bottom" | "top";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<"first" | "last">("first");

  const itemElements = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>(
        "[data-menu-item]:not([aria-disabled='true'])",
      ) ?? [],
    );

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu) return;
    // Above everything else, so no dialog or scrolling area cuts it off.
    menu.showPopover();
    const place = () => {
      const button = triggerRef.current?.getBoundingClientRect();
      if (!button) return;
      const { offsetWidth: width, offsetHeight: height } = menu;
      const { clientWidth, clientHeight } = document.documentElement;
      const within = (value: number, room: number) => Math.max(8, Math.min(value, room - 8));
      const move = (left: number, top: number) => {
        menu.style.left = `${within(left, clientWidth - width)}px`;
        menu.style.top = `${within(top, clientHeight - height)}px`;
      };
      const below = button.bottom + 6;
      const above = button.top - 6 - height;
      const fitsBelow = below + height <= clientHeight - 8;
      const down = side === "bottom" ? fitsBelow || above < 8 : above < 8 && fitsBelow;
      move(align === "end" ? button.right - width : button.left, down ? below : above);
    };
    place();
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    const elements = itemElements();
    (focusOnOpen.current === "first" ? elements[0] : elements.at(-1))?.focus({
      preventScroll: true,
    });

    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
  }, [open, close, side, align]);

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      focusOnOpen.current = event.key === "ArrowDown" ? "first" : "last";
      setOpen(true);
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const elements = itemElements();
    const index = elements.indexOf(document.activeElement as HTMLElement);
    const focusAt = (i: number) => elements[(i + elements.length) % elements.length]?.focus();

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusAt(index + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusAt(index - 1);
        break;
      case "Home":
        event.preventDefault();
        focusAt(0);
        break;
      case "End":
        event.preventDefault();
        focusAt(elements.length - 1);
        break;
      case "Escape":
        // Only the menu goes; the dialog it may be in stays.
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
      case "Tab":
        close(false);
        break;
    }
  };

  return (
    <div ref={wrapperRef} className={cn("relative inline-flex", className)}>
      {renderTrigger({
        ref: triggerRef,
        onClick: () => {
          focusOnOpen.current = "first";
          setOpen((value) => !value);
        },
        onKeyDown: onTriggerKeyDown,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        "aria-controls": menuId,
      })}
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          popover="manual"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className="fixed inset-auto max-h-[min(40rem,calc(100dvh-1rem))] max-w-[calc(100vw-1rem)] min-w-52 animate-fade-in overflow-y-auto overscroll-contain rounded-[0.625rem] border border-line bg-surface-raised p-1 text-ink shadow-3"
        >
          {items.map((entry, i) => {
            if (entry.type === "separator") {
              return <div key={i} role="separator" className="-mx-1 my-1 h-px bg-line" />;
            }
            if (entry.type === "label") {
              return (
                <div key={i} className="px-2.5 pt-2 pb-1 text-xs text-ink-subtle">
                  {entry.label}
                </div>
              );
            }
            const Icon = entry.icon;
            const isRadio = entry.checked !== undefined;
            const itemClass = cn(
              "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors outline-none hover:bg-surface-muted focus:bg-surface-muted pointer-coarse:py-2.5 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
              entry.tone === "danger" ? "text-danger" : "text-ink",
              entry.current && "bg-surface-muted font-medium",
            );
            if (entry.href) {
              return (
                <Link
                  key={i}
                  href={entry.href}
                  role="menuitem"
                  aria-current={entry.current ? "page" : undefined}
                  tabIndex={-1}
                  data-menu-item
                  onClick={() => close()}
                  className={itemClass}
                >
                  {Icon ? <Icon className="text-ink-muted" aria-hidden /> : null}
                  <span className="flex-1">{entry.label}</span>
                  {entry.hint ? (
                    <span className="text-xs text-ink-subtle">{entry.hint}</span>
                  ) : null}
                </Link>
              );
            }
            return (
              <button
                key={i}
                type="button"
                role={isRadio ? "menuitemradio" : "menuitem"}
                aria-checked={isRadio ? entry.checked : undefined}
                aria-disabled={entry.disabled || undefined}
                tabIndex={-1}
                data-menu-item
                onClick={() => {
                  if (entry.disabled) return;
                  close();
                  entry.onSelect?.();
                }}
                className={itemClass}
              >
                {Icon ? (
                  <Icon className={entry.tone === "danger" ? "" : "text-ink-muted"} aria-hidden />
                ) : null}
                <span className="flex-1">{entry.label}</span>
                {entry.hint ? <span className="text-xs text-ink-subtle">{entry.hint}</span> : null}
                {isRadio ? (
                  <Check className={cn("text-ink", !entry.checked && "invisible")} aria-hidden />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
