import { Search, X } from "lucide-react";
import type { ComponentProps, ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

const heights = {
  sm: "h-9 pointer-coarse:h-10",
  md: "h-10",
  lg: "h-12 text-base",
} as const;

/**
 * Search input with icon, optional clear button and keyboard-shortcut hint.
 * Pass `onClear` (with a controlled value) to show the clear button.
 */
export function SearchField({
  className,
  inputClassName,
  onClear,
  shortcut,
  busy,
  ref,
  size = "md",
  ...props
}: Omit<ComponentProps<"input">, "size"> & {
  inputClassName?: string;
  onClear?: () => void;
  shortcut?: string;
  /** Shown in place of the magnifier while an answer is on its way. */
  busy?: ReactNode;
  ref?: Ref<HTMLInputElement>;
  size?: keyof typeof heights;
}) {
  const hasValue = typeof props.value === "string" && props.value.length > 0;

  return (
    <div className={cn("relative flex items-center", className)}>
      <span className="pointer-events-none absolute left-3 flex size-4 text-ink-subtle [&_svg]:size-4">
        {busy || <Search aria-hidden />}
      </span>
      <input
        ref={ref}
        type="search"
        autoComplete="off"
        className={cn(
          "w-full rounded-control border border-line-strong bg-surface pr-9 pl-9 text-sm text-ink transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-ink-subtle hover:border-ink-subtle/60 focus-visible:border-ink focus-visible:bg-surface focus-visible:ring-3 focus-visible:ring-ink/10 focus-visible:outline-none pointer-coarse:text-base [&::-webkit-search-cancel-button]:hidden",
          heights[size],
          inputClassName,
        )}
        {...props}
      />
      {onClear && hasValue ? (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="absolute right-1.5 rounded-md p-1.5 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : shortcut ? (
        <kbd className="pointer-events-none absolute right-2.5 hidden rounded border border-line bg-surface px-1.5 py-px font-sans text-[0.6875rem] text-ink-subtle sm:inline pointer-coarse:hidden">
          {shortcut}
        </kbd>
      ) : null}
    </div>
  );
}
