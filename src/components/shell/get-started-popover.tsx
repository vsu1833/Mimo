"use client";

import { Check, RotateCcw, Zap } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { ONBOARDING_STEPS, useLibrarySession, type OnboardingStepId } from "./library-session";
import { useSaveDialog } from "./save-dialog";

/**
 * Compact "Get Started 0/3" onboarding pill and interactive checklist popover.
 * All progress is stored locally in the browser as part of the UI preview.
 */
export function GetStartedPopover({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const { completedSteps, toggleStep, resetOnboarding, requestQuickNoteFocus } =
    useLibrarySession();
  const openSave = useSaveDialog();
  const pathname = usePathname();
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const doneCount = completedSteps.length;
  const totalCount = ONBOARDING_STEPS.length;
  const progressPct = Math.round((doneCount / totalCount) * 100);

  const handleAction = (stepId: OnboardingStepId) => {
    setOpen(false);
    if (stepId === "quick-note") {
      if (pathname !== "/home") router.push("/home");
      requestQuickNoteFocus();
      return;
    }
    if (stepId === "category-filter") {
      if (pathname !== "/home") router.push("/home");
      return;
    }
    if (stepId === "save-link") {
      openSave();
    }
  };

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Get Started checklist (${doneCount} of ${totalCount} completed)`}
        className={cn(
          "inline-flex items-center gap-2 rounded-full bg-ink font-medium text-canvas shadow-1 transition-[background-color,transform] duration-200 hover:bg-ink/90 active:scale-[0.98]",
          compact ? "h-8 px-2.5 text-xs" : "h-9 px-3.5 text-[0.8125rem]",
        )}
      >
        <Zap
          className={cn(
            "shrink-0",
            doneCount === totalCount ? "fill-accent text-accent" : "fill-current",
            compact ? "size-3.5" : "size-3.5",
          )}
          aria-hidden
        />
        {compact ? null : <span>Get Started</span>}
        <span className="text-canvas/65 tabular-nums">
          {doneCount}/{totalCount}
        </span>
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Get Started checklist"
          className={cn(
            "absolute top-full z-50 mt-2.5 w-80 max-w-[calc(100vw-2rem)] animate-pop-in rounded-card border border-line bg-surface-raised p-4 shadow-3",
            compact ? "right-0" : "left-0",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-ink">Get Started</p>
              <p className="text-xs text-ink-muted">
                {doneCount === totalCount
                  ? "You explored the essentials."
                  : `${totalCount - doneCount} quick steps to explore Keepsake`}
              </p>
            </div>
            <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-ink-muted tabular-nums">
              {doneCount}/{totalCount}
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Onboarding progress"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-muted"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out-soft"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <ul className="mt-3.5 grid gap-1.5">
            {ONBOARDING_STEPS.map((step) => {
              const done = completedSteps.includes(step.id);
              return (
                <li
                  key={step.id}
                  className={cn(
                    "flex items-start gap-2.5 rounded-control border p-2.5 transition-colors",
                    done
                      ? "border-line/60 bg-surface-muted/40"
                      : "border-line bg-surface hover:border-line-strong",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => toggleStep(step.id)}
                    aria-label={
                      done ? `Mark "${step.title}" incomplete` : `Mark "${step.title}" complete`
                    }
                    aria-pressed={done}
                    className={cn(
                      "mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full border transition-colors",
                      done
                        ? "border-accent bg-accent text-accent-ink"
                        : "border-line-strong text-transparent hover:border-ink-muted",
                    )}
                  >
                    <Check className="size-3" strokeWidth={2.5} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction(step.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span
                      className={cn(
                        "block text-[0.8125rem] font-medium",
                        done ? "text-ink-muted line-through" : "text-ink",
                      )}
                    >
                      {step.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-ink-muted">
                      {step.description}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-[0.6875rem] text-ink-subtle">
            <span>Local preview checklist</span>
            {doneCount > 0 ? (
              <button
                type="button"
                onClick={resetOnboarding}
                className="inline-flex items-center gap-1 font-medium text-ink-muted transition-colors hover:text-ink"
              >
                <RotateCcw className="size-3" aria-hidden />
                Reset
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
