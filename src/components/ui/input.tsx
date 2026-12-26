import { ChevronDown } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export const controlClasses =
  "w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink transition-[border-color,box-shadow] duration-150 placeholder:text-ink-subtle hover:border-ink-subtle/60 focus-visible:border-ink focus-visible:ring-3 focus-visible:ring-ink/10 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/15 pointer-coarse:text-base";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(controlClasses, "h-10 pointer-coarse:h-11", className)} {...props} />;
}

/** Starts at `rows` lines and grows with what's typed, up to a point. */
export function Textarea({ className, rows = 4, style, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={rows}
      // Browsers that let a field follow its text no longer look at `rows`.
      style={{ minHeight: `calc(${rows}lh + 1.375rem)`, ...style }}
      className={cn(
        controlClasses,
        "field-sizing-content max-h-96 resize-y py-2.5 leading-relaxed",
        className,
      )}
      {...props}
    />
  );
}

/** The browser's own list of choices, dressed like the other fields. */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className={cn("relative block", className)}>
      <select
        className={cn(controlClasses, "h-10 appearance-none truncate pr-9 pointer-coarse:h-11")}
        {...props}
      />
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-subtle"
        aria-hidden
      />
    </span>
  );
}

/**
 * Label + control + hint/error wiring. The render prop receives the ids so the
 * control gets correct `aria-describedby` / `aria-invalid` attributes.
 */
export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => ReactNode;
}) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;

  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": message ? messageId : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {message ? (
        <p id={messageId} className={cn("text-xs", error ? "text-danger" : "text-ink-muted")}>
          {message}
        </p>
      ) : null}
    </div>
  );
}
