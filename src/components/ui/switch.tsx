import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** On or off, taking effect at once. Give it a name with `aria-label` or `aria-labelledby`. */
export function Switch({
  checked,
  className,
  ...props
}: Omit<ComponentProps<"button">, "role" | "aria-checked"> & { checked: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={cn(
        // A little more room to tap than there is to see.
        "relative h-6 w-10 shrink-0 rounded-full transition-colors duration-150 before:absolute before:-inset-2.5 disabled:cursor-default",
        checked ? "bg-ink" : "bg-line-strong hover:bg-ink-subtle/60",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          "absolute top-1 left-1 size-4 rounded-full bg-canvas shadow-1 transition-transform duration-150",
          checked && "translate-x-4",
        )}
      />
    </button>
  );
}
