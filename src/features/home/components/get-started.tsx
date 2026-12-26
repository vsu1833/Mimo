"use client";

import { Check, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { startTransition, useOptimistic } from "react";
import { useSaveDialog } from "@/components/shell/save-dialog";
import { IconButton } from "@/components/ui/button";
import { callAction } from "@/lib/call-action";
import { cn } from "@/lib/utils";
import { hideGetStarted } from "../actions";
import type { HomeData } from "../data";

const row =
  "group/step flex h-full w-full items-center gap-3 px-4 py-3 text-left transition-colors sm:px-5 sm:py-4";

/** The first few things to do, ticked off from what someone has really done. */
export function GetStarted({ started }: { started: NonNullable<HomeData["started"]> }) {
  const openSave = useSaveDialog();
  const [hidden, setHidden] = useOptimistic(false);
  if (hidden) return null;

  const hide = () =>
    startTransition(async () => {
      setHidden(true);
      await callAction(() => hideGetStarted());
    });

  const steps = [
    {
      done: started.save,
      title: "Save something",
      hint: "Paste a link, or type a name",
      start: openSave,
    },
    {
      done: started.collection,
      title: "Make a collection",
      hint: "For a trip, a project, a mood",
      href: "/library/collections",
    },
    {
      done: started.follow,
      title: "Follow someone",
      hint: "See what they share",
      href: "/explore?view=people",
    },
  ] as const;
  const left = steps.filter(({ done }) => !done).length;

  return (
    <section aria-labelledby="get-started" className="rounded-card border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line py-2 pr-2 pl-4 sm:pl-5">
        <h2 id="get-started" className="text-sm">
          Get started
          <span className="ml-2 font-normal text-ink-muted tabular-nums">
            {steps.length - left} of {steps.length} done
          </span>
        </h2>
        <IconButton label="Hide these steps" size="sm" onClick={hide}>
          <X aria-hidden />
        </IconButton>
      </div>
      <ol className="grid divide-line max-sm:divide-y sm:grid-cols-3 sm:divide-x">
        {steps.map((step) => {
          const inside = (
            <>
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full border",
                  step.done ? "border-sage bg-sage text-canvas" : "border-line-strong",
                )}
              >
                {step.done ? <Check className="size-3" strokeWidth={3} aria-hidden /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block text-sm font-medium",
                    step.done ? "text-ink-muted" : "text-ink",
                  )}
                >
                  {step.title}
                  {step.done ? <span className="sr-only">, done</span> : null}
                </span>
                <span className="block truncate text-[0.8125rem] text-ink-muted">{step.hint}</span>
              </span>
              {step.done ? null : (
                <ChevronRight
                  className="size-4 shrink-0 text-ink-subtle transition-transform group-hover/step:translate-x-0.5"
                  aria-hidden
                />
              )}
            </>
          );
          return (
            <li key={step.title} className="min-w-0">
              {step.done ? (
                <div className={row}>{inside}</div>
              ) : "href" in step ? (
                <Link href={step.href} className={cn(row, "hover:bg-surface-muted/60")}>
                  {inside}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => step.start()}
                  className={cn(row, "hover:bg-surface-muted/60")}
                >
                  {inside}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
