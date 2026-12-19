"use client";

import { Check } from "lucide-react";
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
          const Icon = interest.icon;
          return (
            <label
              key={interest.id}
              className={cn(
                "relative inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 select-none active:scale-[0.97] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                selected
                  ? "border-ink bg-ink text-canvas"
                  : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink",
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
              {selected ? (
                <Check className="size-4" strokeWidth={2.4} aria-hidden />
              ) : (
                <Icon className="size-4" aria-hidden />
              )}
              {interest.label}
            </label>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-ink-muted" aria-live="polite">
        {value.length === 0
          ? `Pick as many as you like, up to ${MAX_INTERESTS}.`
          : `${value.length} selected${atLimit ? " (that's the maximum)" : ""}.`}
      </p>
    </fieldset>
  );
}
