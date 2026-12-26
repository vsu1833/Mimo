"use client";

import { Globe, Lock } from "lucide-react";
import { useId } from "react";
import { Switch } from "@/components/ui/switch";

/**
 * Whether others may read a review: off unless someone turns it on, and says
 * in words what exactly becomes public before anything does.
 */
export function ShareSwitch({
  checked,
  onChange,
  sees,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** What others get to see (`whatOthersSee`); null while there's nothing to share. */
  sees: string | null;
  disabled?: boolean;
}) {
  const id = useId();
  const Icon = checked ? Globe : Lock;
  return (
    <div className="flex items-start justify-between gap-4 rounded-control bg-surface-muted px-3.5 py-3">
      <div className="flex min-w-0 gap-2.5">
        <Icon className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
        <div className="min-w-0">
          <p id={`${id}-label`} className="text-sm font-medium text-ink">
            Share with Community
          </p>
          <p id={`${id}-hint`} className="mt-0.5 text-[0.8125rem] leading-relaxed text-ink-muted">
            {!checked
              ? "Off. Only you can see it."
              : sees
                ? `${sees} Your notes, tags and dates stay private.`
                : "Write something or rate it first."}
          </p>
        </div>
      </div>
      <Switch
        checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
        className="mt-0.5"
      />
    </div>
  );
}
