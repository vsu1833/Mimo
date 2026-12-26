"use client";

import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  ListChecks,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Timer,
  X,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button, buttonClasses, iconButtonClasses, textLinkClasses } from "@/components/ui/button";
import { RatingInput } from "@/components/ui/rating";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import { useTracker } from "@/features/library/components/tracker-controls";
import { itemDetails } from "@/features/library/details";
import { itemHref } from "@/features/library/item-href";
import type { LibraryItem } from "@/features/library/types";
import { localToday } from "@/lib/local-day";
import { cn } from "@/lib/utils";
import { findTimers, formatClock, parseIngredient, scaleIngredient } from "../ingredients";

interface CookTimer {
  id: number;
  label: string;
  total: number;
  /** When it rings (ms), while running. */
  endsAt: number | null;
  /** Seconds left, while paused. */
  left: number;
  done: boolean;
}

const QUICK_MINUTES = [1, 5, 10, 15];
let timerId = 0;

/**
 * Cook Mode: one step at a time in large type, an ingredient checklist and
 * timers. The screen stays awake where the browser allows it. Nothing here is
 * saved except "Cooked" and the rating at the end.
 */
export function CookMode({ item, factor }: { item: LibraryItem; factor: number }) {
  const details = itemDetails(item);
  const ingredients = (details.ingredients as string[] | undefined) ?? [];
  const steps = (details.instructions as string[] | undefined) ?? [];
  const backHref = `/library/recipes/${item.id}` as Route;

  const [view, setView] = useState<"ingredients" | "steps">(steps.length ? "steps" : "ingredients");
  // `steps.length` is the finish screen.
  const [step, setStep] = useState(0);
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const timers = useTimers();
  const awake = useWakeLock();

  const go = (delta: number) =>
    setStep((current) => Math.max(0, Math.min(steps.length, current + delta)));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, button"))
        return;
      if (event.key === "ArrowRight") setStep((s) => Math.min(steps.length, s + 1));
      if (event.key === "ArrowLeft") setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps.length]);

  const toggle = (index: number) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const checklist = (
    <IngredientChecklist
      ingredients={ingredients.map((line) => scaleIngredient(line, factor))}
      checked={checked}
      onToggle={toggle}
      onReset={() => setChecked(new Set())}
      factor={factor}
    />
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cook Mode: ${item.title}`}
      className="fixed inset-0 z-50 flex flex-col bg-canvas text-ink"
    >
      <header className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-6">
        <Link
          href={backHref}
          aria-label="Leave Cook Mode"
          className={iconButtonClasses({ variant: "ghost", size: "md" })}
        >
          <X aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-muted">Cook Mode</p>
          <h1 className="truncate text-[0.9375rem]">{item.title}</h1>
        </div>
        {awake ? (
          <span
            className="hidden items-center gap-1.5 text-xs text-ink-subtle sm:inline-flex"
            title="Your screen won't dim or lock while Cook Mode is open."
          >
            <Sun className="size-3.5" aria-hidden />
            Screen stays on
          </span>
        ) : null}
        {ingredients.length && steps.length ? (
          <SegmentedControl
            label="Show"
            value={view}
            onChange={setView}
            className="lg:hidden"
            options={[
              { value: "ingredients", label: "Ingredients", icon: ListChecks, iconOnly: true },
              { value: "steps", label: "Steps", icon: ArrowRight, iconOnly: true },
            ]}
          />
        ) : null}
      </header>

      <div className="flex min-h-0 flex-1">
        {ingredients.length ? (
          <aside
            aria-label="Ingredients"
            className={cn(
              "min-h-0 w-full overflow-y-auto border-line px-4 py-5 sm:px-6 lg:block lg:w-[24rem] lg:shrink-0 lg:border-r",
              view === "ingredients" || !steps.length ? "block" : "hidden",
            )}
          >
            {checklist}
          </aside>
        ) : null}

        {steps.length ? (
          <section
            aria-label="Method"
            className={cn(
              "min-h-0 flex-1 flex-col",
              view === "steps" || !ingredients.length ? "flex" : "hidden lg:flex",
            )}
          >
            {step < steps.length ? (
              <StepView
                key={step}
                index={step}
                count={steps.length}
                text={steps[step]}
                onTimer={(label, seconds) => timers.start(`Step ${step + 1} · ${label}`, seconds)}
              />
            ) : (
              <Finish item={item} />
            )}
            <nav
              aria-label="Steps"
              className="flex items-center justify-between gap-3 border-t border-line px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6"
            >
              <Button
                variant="secondary"
                size="lg"
                onClick={() => go(-1)}
                disabled={step === 0}
                className="px-5"
              >
                <ArrowLeft aria-hidden />
                <span className="max-sm:sr-only">Previous</span>
              </Button>
              {step < steps.length ? (
                <Button
                  size="lg"
                  onClick={() => go(1)}
                  className="min-w-36 max-sm:max-w-72 max-sm:flex-1"
                >
                  {step === steps.length - 1 ? "Finish" : "Next step"}
                  <ArrowRight aria-hidden />
                </Button>
              ) : (
                <Link href={backHref} className={buttonClasses({ size: "lg" })}>
                  Back to the recipe
                </Link>
              )}
            </nav>
          </section>
        ) : null}
      </div>

      <TimerTray timers={timers} />
    </div>
  );
}

function IngredientChecklist({
  ingredients,
  checked,
  onToggle,
  onReset,
  factor,
}: {
  ingredients: string[];
  checked: Set<number>;
  onToggle: (index: number) => void;
  onReset: () => void;
  factor: number;
}) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-display-sm">Ingredients</h2>
        <span className="text-[0.8125rem] text-ink-muted tabular-nums">
          {checked.size} of {ingredients.length}
        </span>
      </div>
      {factor !== 1 ? (
        <p className="mt-1 text-[0.8125rem] text-ink-muted">
          Amounts are ×{Math.round(factor * 100) / 100}
        </p>
      ) : null}
      <ul className="mt-2 divide-y divide-line">
        {ingredients.map((line, index) => {
          const parsed = parseIngredient(line);
          const done = checked.has(index);
          return (
            <li key={index}>
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-3 py-3 text-base leading-snug transition-colors",
                  done ? "text-ink-subtle" : "text-ink",
                )}
              >
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => onToggle(index)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink",
                    done ? "border-sage bg-sage text-canvas" : "border-line-strong",
                  )}
                >
                  {done ? <Check className="size-3.5" strokeWidth={3} /> : null}
                </span>
                <span className={cn("min-w-0 break-words", done && "line-through")}>
                  {parsed.quantity ? (
                    <span className={cn("font-semibold", !done && "text-ink")}>
                      {parsed.quantity}{" "}
                    </span>
                  ) : null}
                  {parsed.name || line}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {checked.size ? (
        <button
          type="button"
          onClick={onReset}
          className="mt-3 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"
        >
          <RotateCcw className="size-3.5" aria-hidden />
          Uncheck all
        </button>
      ) : null}
    </>
  );
}

function StepView({
  index,
  count,
  text,
  onTimer,
}: {
  index: number;
  count: number;
  text: string;
  onTimer: (label: string, seconds: number) => void;
}) {
  const found = findTimers(text);
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-10 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <p
          ref={heading}
          tabIndex={-1}
          className="text-sm text-ink-muted outline-none"
          aria-live="polite"
        >
          Step {index + 1} of {count}
        </p>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
          <div
            className="h-full rounded-full bg-ink transition-[width] duration-300"
            style={{ width: `${((index + 1) / count) * 100}%` }}
          />
        </div>
        <p className="mt-8 text-2xl leading-snug font-medium tracking-tight text-pretty break-words sm:text-[1.875rem]">
          {text}
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          {found.map((timer, i) => (
            <Button
              key={i}
              variant="secondary"
              size="lg"
              onClick={() => onTimer(timer.label, timer.seconds)}
            >
              <Timer aria-hidden />
              Set a timer for {timer.label}
            </Button>
          ))}
          <QuickTimer
            label={found.length ? "Another timer" : "Start a timer"}
            onStart={(minutes) => onTimer(`${minutes} min`, minutes * 60)}
          />
        </div>
      </div>
    </div>
  );
}

function QuickTimer({ label, onStart }: { label: string; onStart: (minutes: number) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button variant="ghost" size="lg" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        {label}
      </Button>
    );
  }
  return (
    <div role="group" aria-label="Quick timer" className="flex flex-wrap items-center gap-1.5">
      {QUICK_MINUTES.map((minutes) => (
        <Button
          key={minutes}
          variant="secondary"
          size="lg"
          onClick={() => {
            onStart(minutes);
            setOpen(false);
          }}
        >
          {minutes} min
        </Button>
      ))}
      <button
        type="button"
        aria-label="Close quick timer"
        onClick={() => setOpen(false)}
        className={iconButtonClasses({ size: "lg" })}
      >
        <X aria-hidden />
      </button>
    </div>
  );
}

function Finish({ item }: { item: LibraryItem }) {
  const tracker = useTracker(item);
  const cooked = tracker.status === "completed";
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-sage-soft text-sage">
        <Check className="size-6" aria-hidden />
      </span>
      <h2 className="mt-5 text-display-md">Enjoy your meal</h2>
      <p className="mt-2 max-w-sm text-ink-muted">
        {cooked ? "Marked as cooked." : "Made it? Mark it as cooked and give it a rating."}
      </p>
      <div className="mt-6 flex flex-col items-center gap-4">
        {cooked ? null : (
          <Button
            variant="primary"
            size="lg"
            onClick={() => tracker.change({ status: "completed", completedOn: localToday() })}
          >
            <Check aria-hidden />
            Mark as cooked
          </Button>
        )}
        <RatingInput
          value={tracker.rating}
          onChange={(rating) => tracker.change({ rating })}
          size="lg"
        />
        {cooked ? (
          <Link
            href={`${itemHref("recipe", item.id)}#your-review` as Route}
            className={cn(textLinkClasses, "text-sm")}
          >
            Write how it turned out
          </Link>
        ) : null}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Timers
// -----------------------------------------------------------------------------

function useTimers() {
  const toast = useToast();
  const [timers, setTimers] = useState<CookTimer[]>([]);
  const [now, setNow] = useState(0);
  const running = timers.some((timer) => timer.endsAt !== null && !timer.done);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      const rang = timers.filter((t) => t.endsAt !== null && !t.done && t.endsAt <= current);
      if (!rang.length) return;
      ring();
      for (const timer of rang) toast({ title: "Time's up", description: timer.label });
      const ids = new Set(rang.map((t) => t.id));
      setTimers((list) =>
        list.map((t) => (ids.has(t.id) ? { ...t, done: true, endsAt: null, left: 0 } : t)),
      );
    };
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [running, timers, toast]);

  return {
    list: timers,
    now,
    start: (label: string, seconds: number) => {
      const startedAt = Date.now();
      setNow(startedAt);
      setTimers((list) => [
        ...list,
        {
          id: ++timerId,
          label,
          total: seconds,
          endsAt: startedAt + seconds * 1000,
          left: seconds,
          done: false,
        },
      ]);
    },
    pause: (id: number) =>
      setTimers((list) =>
        list.map((t) =>
          t.id === id && t.endsAt !== null
            ? { ...t, left: Math.max(0, (t.endsAt - Date.now()) / 1000), endsAt: null }
            : t,
        ),
      ),
    resume: (id: number) => {
      const at = Date.now();
      setNow(at);
      setTimers((list) =>
        list.map((t) =>
          t.id === id && t.endsAt === null ? { ...t, endsAt: at + t.left * 1000 } : t,
        ),
      );
    },
    remove: (id: number) => setTimers((list) => list.filter((t) => t.id !== id)),
  };
}

function remaining(timer: CookTimer, now: number) {
  if (timer.done) return 0;
  return timer.endsAt !== null ? Math.max(0, (timer.endsAt - now) / 1000) : timer.left;
}

function TimerTray({ timers }: { timers: ReturnType<typeof useTimers> }) {
  if (!timers.list.length) return null;
  return (
    <section
      aria-label="Timers"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-10 flex justify-center px-4 sm:right-6 sm:left-auto sm:justify-end"
    >
      <ul className="pointer-events-auto grid w-full max-w-sm gap-2">
        {timers.list.map((timer) => {
          const left = remaining(timer, timers.now);
          const paused = timer.endsAt === null && !timer.done;
          return (
            <li
              key={timer.id}
              className={cn(
                "flex items-center gap-3 rounded-card border bg-surface-raised px-4 py-3 shadow-3",
                timer.done ? "border-accent" : "border-line",
              )}
            >
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full",
                  timer.done ? "bg-accent text-accent-ink" : "bg-surface-muted text-ink-muted",
                )}
              >
                {timer.done ? (
                  <Bell className="size-4" aria-hidden />
                ) : (
                  <Timer className="size-4" aria-hidden />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className="text-2xl leading-none font-semibold tabular-nums"
                  role="timer"
                  aria-label={`${timer.label}: ${timer.done ? "done" : formatClock(left)}`}
                >
                  {timer.done ? "Done" : formatClock(Math.ceil(left))}
                </p>
                <p className="mt-1 truncate text-xs text-ink-muted">{timer.label}</p>
              </div>
              {timer.done ? null : (
                <button
                  type="button"
                  aria-label={paused ? `Resume ${timer.label}` : `Pause ${timer.label}`}
                  onClick={() => (paused ? timers.resume(timer.id) : timers.pause(timer.id))}
                  className={iconButtonClasses({ size: "sm" })}
                >
                  {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
                </button>
              )}
              <button
                type="button"
                aria-label={timer.done ? `Dismiss ${timer.label}` : `Cancel ${timer.label}`}
                onClick={() => timers.remove(timer.id)}
                className={iconButtonClasses({ size: "sm" })}
              >
                <X aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A short chime (and a buzz on phones) when a timer ends. */
function ring() {
  try {
    navigator.vibrate?.([300, 120, 300]);
  } catch {}
  try {
    const AudioContextClass =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    [0, 0.35, 0.7].forEach((offset) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, context.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + offset + 0.3);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(context.currentTime + offset);
      oscillator.stop(context.currentTime + offset + 0.32);
    });
    window.setTimeout(() => void context.close(), 1500);
  } catch {}
}

/** Keeps the screen on while mounted, where supported. Returns whether it's held. */
function useWakeLock() {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((sentinel) => {
          if (!live) return void sentinel.release();
          lock = sentinel;
          setHeld(true);
          sentinel.addEventListener("release", () => setHeld(false));
        })
        .catch(() => setHeld(false));
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, []);
  return held;
}
