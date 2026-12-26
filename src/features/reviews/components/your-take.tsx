"use client";

import { textLinkClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RatingInput } from "@/components/ui/rating";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  statusesFor,
  statusLabel,
  type ItemStatus,
  type LibraryType,
} from "@/features/library/item-types";
import { localToday } from "@/lib/local-day";
import { cn } from "@/lib/utils";
import type { Take } from "../schema";
import { TAKE_WORDS } from "../words";

export type Progress = Pick<Take, "status" | "completedOn" | "rating">;

/**
 * Where someone is with something, the day they finished it and what they give
 * it. Rating comes once there's something to rate: nobody has an opinion yet
 * on what they still want to see.
 */
export function YourTake({
  type,
  value,
  onChange,
  disabled,
  className,
}: {
  type: LibraryType;
  value: Progress;
  onChange: (next: Partial<Progress>) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { status, completedOn, rating } = value;
  const statuses = statusesFor(type, status);
  return (
    <div className={cn("grid justify-items-start gap-4", className)}>
      <div className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-3 max-sm:w-full">
        <SegmentedControl<ItemStatus>
          label="Where you are with it"
          value={status}
          onChange={(next) => {
            if (disabled || next === status) return;
            onChange({
              status: next,
              completedOn: next === "completed" ? (completedOn ?? localToday()) : null,
            });
          }}
          options={statuses.map((one) => ({ value: one, label: statusLabel(type, one) ?? one }))}
          className="max-sm:flex max-sm:w-full max-sm:flex-wrap max-sm:[&>button]:flex-auto max-sm:[&>button]:px-2"
        />
        {status === "completed" ? (
          <label className="inline-flex items-center gap-2 text-[0.8125rem] text-ink-muted">
            {TAKE_WORDS[type].on}
            <Input
              type="date"
              value={completedOn ?? ""}
              min="1900-01-01"
              disabled={disabled}
              onChange={(event) => onChange({ completedOn: event.target.value || null })}
              className="h-8 w-auto px-2 text-[0.8125rem] pointer-coarse:h-9 pointer-coarse:text-sm"
            />
          </label>
        ) : null}
      </div>
      {status !== "saved" || rating ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:w-full">
          <p className="text-[0.8125rem] text-ink-muted">Your rating</p>
          <RatingInput
            value={rating}
            disabled={disabled}
            onChange={(next) => onChange({ rating: next })}
          />
          {rating ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({ rating: null })}
              className={cn(textLinkClasses, "text-[0.8125rem]")}
            >
              Remove
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
