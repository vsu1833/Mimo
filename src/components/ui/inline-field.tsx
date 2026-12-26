import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Text that is edited where it stands, looking the way it will be read. It
 * grows with what's typed, and shows its edges when pointed at or typed in.
 * `className` sets how the text looks.
 */
export function InlineField({
  label,
  value,
  onText,
  lines = true,
  className,
  placeholder,
  ...props
}: Omit<ComponentProps<"textarea">, "value" | "onChange" | "aria-label"> & {
  label: string;
  value: string;
  onText: (text: string) => void;
  /** Whether it can have line breaks. Titles can't. */
  lines?: boolean;
}) {
  return (
    // A hidden copy of the text gives the field its height.
    <span
      className={cn(
        "-mx-2 grid *:col-start-1 *:row-start-1 *:min-w-0 *:border *:px-2 *:py-1",
        className,
      )}
    >
      <span aria-hidden className="invisible border-transparent break-words whitespace-pre-wrap">
        {value || placeholder}
        {"\u200b"}
      </span>
      <textarea
        rows={1}
        aria-label={label}
        value={value}
        placeholder={placeholder}
        onChange={(event) =>
          onText(lines ? event.target.value : event.target.value.replace(/\s*\n\s*/g, " "))
        }
        onKeyDown={(event) => {
          if (!lines && event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
          }
        }}
        className="size-full resize-none overflow-hidden rounded-control border-transparent bg-transparent break-words transition-[background-color,border-color,box-shadow] duration-150 placeholder:text-ink-subtle hover:bg-surface-muted/60 focus-visible:border-ink focus-visible:bg-surface focus-visible:ring-3 focus-visible:ring-ink/10 focus-visible:outline-none"
        {...props}
      />
    </span>
  );
}
