"use client";

import { cn } from "@/lib/utils";
import { MAX_INTERESTS, interests, type InterestId } from "../interests";

/**
 * Multi-select of interests as toggle chips. Renders real checkboxes (visually
 * styled as chips), so it works with keyboards, screen readers and forms.
 */
export function InterestPicker({
  value,
  onChange,
  name = "interests",
  legend,
}: {
  value: InterestId[];
  onChange: (value: InterestId[]) => void;
  name?: string;
  legend: string;
}) {
  const atLimit = value.length >= MAX_INTERESTS;

  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {interests.map((interest) => {
          const selected = value.includes(interest.id);
          return (
            <label
              key={interest.id}
              className={cn(
                "relative inline-flex h-9 cursor-pointer items-center rounded-full border px-3.5 text-sm font-medium transition-[background-color,border-color,color] duration-150 select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink pointer-coarse:h-10",
                selected
                  ? "border-ink bg-ink text-canvas"
                  : "border-line-strong/80 bg-surface text-ink-muted hover:border-ink-subtle/60 hover:text-ink",
                !selected && atLimit && "cursor-not-allowed opacity-50",
              )}
            >
              <input
                type="checkbox"
                name={name}
                value={interest.id}
                checked={selected}
                disabled={!selected && atLimit}
                onChange={() =>
                  onChange(
                    selected ? value.filter((id) => id !== interest.id) : [...value, interest.id],
                  )
                }
                className="sr-only"
              />
              {interest.label}
            </label>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-ink-muted" aria-live="polite">
        {value.length === 0
          ? `Choose up to ${MAX_INTERESTS}.`
          : `${value.length} selected${atLimit ? " (that's the maximum)" : ""}.`}
      </p>
    </fieldset>
  );
}
