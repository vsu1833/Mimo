"use client";

import { Check, type LucideIcon } from "lucide-react";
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
    if (!open) return;
    const elements = itemElements();
    (focusOnOpen.current === "first" ? elements[0] : elements.at(-1))?.focus();

    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, close]);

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
        event.preventDefault();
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
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className={cn(
            "absolute z-50 min-w-56 animate-pop-in rounded-card border border-line bg-surface-raised p-1.5 shadow-3",
            align === "end" ? "right-0" : "left-0",
            side === "bottom" ? "top-full mt-2" : "bottom-full mb-2",
          )}
        >
          {items.map((entry, i) => {
            if (entry.type === "separator") {
              return <div key={i} role="separator" className="my-1.5 h-px bg-line" />;
            }
            if (entry.type === "label") {
              return (
                <div
                  key={i}
                  className="px-3 pt-2 pb-1 text-[0.6875rem] font-medium tracking-wider text-ink-subtle uppercase"
                >
                  {entry.label}
                </div>
              );
            }
            const Icon = entry.icon;
            const isRadio = entry.checked !== undefined;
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
                className={cn(
                  "flex w-full items-center gap-3 rounded-[0.625rem] px-3 py-2 text-left text-sm transition-colors outline-none focus:bg-surface-muted aria-disabled:cursor-not-allowed aria-disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
                  entry.tone === "danger" ? "text-danger" : "text-ink",
                )}
              >
                {Icon ? (
                  <Icon className={entry.tone === "danger" ? "" : "text-ink-muted"} aria-hidden />
                ) : null}
                <span className="flex-1">{entry.label}</span>
                {entry.hint ? <span className="text-xs text-ink-subtle">{entry.hint}</span> : null}
                {isRadio ? (
                  <Check className={cn("text-accent", !entry.checked && "invisible")} aria-hidden />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
