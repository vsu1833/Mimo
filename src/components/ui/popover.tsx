"use client";

import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "@/lib/utils";

/** Closes the panel when another page opens under it. */
function CloseOnLeaving({ close }: { close: () => void }) {
  const pathname = usePathname();
  const [openedOn] = useState(pathname);
  useEffect(() => {
    if (pathname !== openedOn) close();
  }, [pathname, openedOn, close]);
  return null;
}

export interface PopoverTriggerProps {
  ref: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
  "aria-haspopup": "dialog";
  "aria-expanded": boolean;
  "aria-controls": string;
}

const sides = {
  bottom: "top-full right-0 mt-2",
  // From the foot of the sidebar, so it grows upwards.
  right: "bottom-0 left-full ml-5.5 max-h-[calc(100dvh-1.5rem)] overflow-y-auto",
} as const;

export type PopoverSide = keyof typeof sides;

/**
 * A panel that hangs from a button, or stands beside it. It closes on Escape
 * (back to the button), on a click or tab outside it, and when the page changes.
 */
export function Popover({
  label,
  side = "bottom",
  renderTrigger,
  className,
  children,
}: {
  /** Accessible name of the panel. */
  label: string;
  side?: PopoverSide;
  renderTrigger: (props: PopoverTriggerProps) => ReactNode;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    panel.current?.focus({ preventScroll: true });
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  return (
    <div
      ref={wrapper}
      className="relative inline-flex shrink-0"
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (open && next && !event.currentTarget.contains(next)) close();
      }}
    >
      {renderTrigger({
        ref: trigger,
        onClick: () => setOpen(!open),
        "aria-haspopup": "dialog",
        "aria-expanded": open,
        "aria-controls": id,
      })}
      {open ? (
        <div
          ref={panel}
          id={id}
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          className={cn(
            "absolute z-50 max-w-[calc(100vw-2rem)] animate-fade-in rounded-card border border-line bg-surface-raised shadow-3 outline-none",
            sides[side],
            className,
          )}
        >
          <CloseOnLeaving close={close} />
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}
