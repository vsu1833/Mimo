"use client";

import type { LucideIcon } from "lucide-react";
import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  /** Show only the icon (label stays available to screen readers). */
  iconOnly?: boolean;
}

/** Radio-group style toggle, e.g. grid/list or map/list. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  fill = false,
  className,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  /** Stretch to the container's width, with equal segments. Icons show from `sm` up. */
  fill?: boolean;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const delta =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (!delta) return;
    event.preventDefault();
    const next = (index + delta + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "rounded-control bg-surface-muted p-0.5",
        fill ? "flex w-full" : "inline-flex",
        className,
      )}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={option.iconOnly ? option.label : undefined}
            title={option.iconOnly ? option.label : undefined}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "inline-flex h-7 items-center justify-center gap-1.5 rounded-[0.4rem] text-[0.8125rem] font-medium transition-[background-color,color,box-shadow] duration-150 pointer-coarse:h-9 [&_svg]:size-4",
              option.iconOnly
                ? "w-8 pointer-coarse:w-10"
                : fill
                  ? "min-w-0 flex-1 px-2 max-sm:[&_svg]:hidden"
                  : "px-3",
              checked
                ? "bg-surface-raised text-ink shadow-2 dark:bg-ink/15"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {Icon ? <Icon aria-hidden /> : null}
            {option.iconOnly ? null : option.label}
          </button>
        );
      })}
    </div>
  );
}
