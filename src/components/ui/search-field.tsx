import { Search, X } from "lucide-react";
import type { ComponentProps, Ref } from "react";
import { cn } from "@/lib/utils";

/**
 * Search input with icon, optional clear button and keyboard-shortcut hint.
 * Pass `onClear` (with a controlled value) to show the clear button.
 */
export function SearchField({
  className,
  inputClassName,
  onClear,
  shortcut,
  ref,
  size = "md",
  ...props
}: Omit<ComponentProps<"input">, "size"> & {
  inputClassName?: string;
  onClear?: () => void;
  shortcut?: string;
  ref?: Ref<HTMLInputElement>;
  size?: "md" | "lg";
}) {
  const hasValue = typeof props.value === "string" && props.value.length > 0;

  return (
    <div className={cn("relative flex items-center", className)}>
      <Search
        className="pointer-events-none absolute left-3.5 size-4 text-ink-subtle"
        aria-hidden
      />
      <input
        ref={ref}
        type="search"
        autoComplete="off"
        className={cn(
          "w-full rounded-full border border-line bg-surface pr-10 pl-10 text-[0.9375rem] text-ink transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-ink-subtle hover:border-line-strong focus-visible:border-accent focus-visible:bg-surface-raised focus-visible:ring-4 focus-visible:ring-accent/15 focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden",
          size === "lg" ? "h-13 text-base" : "h-10",
          inputClassName,
        )}
        {...props}
      />
      {onClear && hasValue ? (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="absolute right-2.5 rounded-full p-1 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : shortcut ? (
        <kbd className="pointer-events-none absolute right-3 hidden rounded-md border border-line bg-surface-muted px-1.5 py-0.5 font-sans text-[0.6875rem] text-ink-subtle sm:inline">
          {shortcut}
        </kbd>
      ) : null}
    </div>
  );
}
