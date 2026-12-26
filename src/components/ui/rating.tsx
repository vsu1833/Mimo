import { Star } from "lucide-react";
import { RATING_MAX, ratingInWords } from "@/lib/rating";
import { cn } from "@/lib/utils";

/** What someone gave it: "★ 9/10". */
export function Rating({
  value,
  size = "sm",
  className,
}: {
  value: number;
  /** "sm" sits in a line of small text; "md" stands on its own. */
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center text-ink tabular-nums",
        size === "md" ? "gap-1.5 text-lg leading-none font-semibold" : "gap-1",
        className,
      )}
    >
      <Star
        className={cn("shrink-0 fill-star text-star", size === "md" ? "size-5" : "size-3.5")}
        strokeWidth={0}
        aria-hidden
      />
      <span className="sr-only">{ratingInWords(value)}</span>
      <span aria-hidden>
        {value}
        <span className="font-normal text-ink-subtle">/{RATING_MAX}</span>
      </span>
    </span>
  );
}

const STEPS = Array.from({ length: RATING_MAX }, (_, index) => index + 1);

/**
 * Giving something 1 to 10. Arrow keys move along it; choosing the number it
 * has already takes the rating away. A labelled radio group.
 */
export function RatingInput({
  value,
  onChange,
  label = "Your rating",
  size = "md",
  disabled,
  className,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  label?: string;
  size?: "md" | "lg";
  disabled?: boolean;
  className?: string;
}) {
  const current = value ?? 0;

  return (
    <div
      role="radiogroup"
      aria-label={`${label}, out of ${RATING_MAX}`}
      className={cn(
        "inline-flex w-fit overflow-hidden rounded-control border border-line bg-surface max-sm:flex max-sm:w-full",
        disabled && "opacity-60",
        className,
      )}
      onKeyDown={(event) => {
        if (disabled) return;
        const next = {
          ArrowRight: current + 1,
          ArrowUp: current + 1,
          ArrowLeft: current - 1,
          ArrowDown: current - 1,
          Home: 1,
          End: RATING_MAX,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        const step = Math.min(RATING_MAX, Math.max(1, next));
        if (step !== value) onChange(step);
        const group = event.currentTarget;
        requestAnimationFrame(() =>
          group.querySelector<HTMLButtonElement>(`[data-step="${step}"]`)?.focus(),
        );
      }}
    >
      {STEPS.map((step) => (
        <button
          key={step}
          type="button"
          role="radio"
          data-step={step}
          aria-checked={value === step}
          aria-label={`${step} out of ${RATING_MAX}`}
          tabIndex={(value ?? 1) === step ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(value === step ? null : step)}
          className={cn(
            "border-line text-ink-muted tabular-nums transition-colors not-first:border-l hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink disabled:pointer-events-none max-sm:flex-1",
            size === "lg"
              ? "h-11 w-10 text-[0.9375rem]"
              : "h-8 w-7.5 text-[0.8125rem] pointer-coarse:h-10",
            step < current && "bg-star/12 text-ink hover:bg-star/20",
            step === value && "bg-star/35 font-semibold text-ink",
            step > current && "hover:bg-surface-muted",
          )}
        >
          {step}
        </button>
      ))}
    </div>
  );
}
