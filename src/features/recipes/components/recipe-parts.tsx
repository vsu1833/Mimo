import { cn } from "@/lib/utils";

/** Parts of a recipe that look the same on someone's shelf and in a post. */

const TIMES = [
  ["servings", "Serves"],
  ["prep_time", "Prep"],
  ["cook_time", "Cook"],
  ["total_time", "Total"],
] as const;

/** How long it takes and how many it feeds. */
export function RecipeTimes({
  details,
  className,
}: {
  details: Record<string, unknown>;
  className?: string;
}) {
  const known = TIMES.flatMap(([key, name]) => {
    const value = details[key];
    return typeof value === "string" && value ? [{ name, value }] : [];
  });
  if (!known.length) return null;
  return (
    <dl className={cn("flex flex-wrap gap-x-8 gap-y-3", className)}>
      {known.map(({ name, value }) => (
        <div key={name} className="min-w-0">
          <dt className="text-[0.8125rem] text-ink-muted">{name}</dt>
          <dd className="text-[0.9375rem] font-medium break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** How it's made, step by step. */
export function Method({ steps }: { steps: string[] }) {
  return (
    <ol className="grid gap-5">
      {steps.map((step, index) => (
        <li key={`${index}:${step}`} className="grid grid-cols-[1.75rem_minmax(0,1fr)]">
          <span
            aria-hidden
            className="text-[0.9375rem] leading-relaxed font-semibold text-ink-subtle tabular-nums"
          >
            {index + 1}
          </span>
          <p className="text-[0.9375rem] leading-relaxed text-pretty break-words text-ink">
            {step}
          </p>
        </li>
      ))}
    </ol>
  );
}
