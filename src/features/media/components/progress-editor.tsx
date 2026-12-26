"use client";

import { SkipForward } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import type { FieldErrors } from "@/features/auth/schemas";
import { setMediaProgress } from "@/features/library/tracker-actions";
import type { MediaProgressInput, MediaType } from "@/features/library/tracker-schema";
import type { LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";
import { bookPercent, detailNumber, itemProgress, progressKey } from "../progress";

/** Empty → null; anything else must be a whole number (the server checks too). */
function toCount(value: string): number | null | "invalid" {
  const text = value.trim();
  if (!text) return null;
  return /^\d+$/.test(text) ? Number(text) : "invalid";
}

interface Fields {
  season: string;
  episode: string;
  mode: "page" | "percent";
  amount: string;
}

/** What's saved, the way the form shows it. */
function savedFields(item: LibraryItem): Fields {
  const { season, episode, page, percent } = itemProgress(item);
  const mode = percent !== null && page === null ? "percent" : "page";
  return {
    season: season?.toString() ?? "",
    episode: episode?.toString() ?? "",
    mode,
    amount: (mode === "percent" ? percent : page)?.toString() ?? "",
  };
}

/**
 * Where you are in a show (season and episode) or a book (page or
 * percentage). Kept deliberately simple: no episode lists, just numbers you
 * can change at any time.
 */
export function ProgressEditor({ item, type: kind }: { item: LibraryItem; type: MediaType }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<FieldErrors>({});
  const saved = itemProgress(item);
  const pages = detailNumber(item, "pages");
  const seasons = detailNumber(item, "seasons");

  const [{ season, episode, mode, amount }, setFields] = useState(() => savedFields(item));
  /** Something in the form hasn't been sent. */
  const [unsent, setUnsent] = useState(false);
  const stored = progressKey(item);
  const [seen, setSeen] = useState(stored);
  if (stored !== seen) {
    // Just saved, or changed elsewhere. What's typed in the meantime stays.
    setSeen(stored);
    if (!unsent) setFields(savedFields(item));
  }

  function type(fields: Partial<Fields>) {
    setUnsent(true);
    setFields((now) => ({ ...now, ...fields }));
  }

  const isShow = kind === "tv_show";
  const savedBook =
    saved.page !== null
      ? `page:${saved.page}`
      : saved.percent !== null
        ? `percent:${saved.percent}`
        : null;
  const dirty = isShow
    ? season.trim() !== (saved.season?.toString() ?? "") ||
      episode.trim() !== (saved.episode?.toString() ?? "")
    : amount.trim()
      ? `${mode}:${amount.trim()}` !== savedBook
      : savedBook !== null;

  function save(input: MediaProgressInput, message = "Progress saved") {
    setErrors({});
    setUnsent(false);
    startTransition(async () => {
      const result = await callSave(() => setMediaProgress(item.id, input));
      if (!result.ok) {
        setUnsent(true);
        setErrors(result.fieldErrors ?? {});
        toast({ title: "Couldn't save progress", description: result.error, tone: "error" });
        return;
      }
      toast({ title: message });
    });
  }

  function submit() {
    if (isShow) {
      const s = toCount(season);
      const e = toCount(episode);
      if (s === "invalid" || e === "invalid") {
        setErrors({
          ...(s === "invalid" ? { season: "Use a whole number." } : {}),
          ...(e === "invalid" ? { episode: "Use a whole number." } : {}),
        });
        return;
      }
      save({ season: s, episode: e });
    } else {
      const n = toCount(amount);
      if (n === "invalid") {
        setErrors({ [mode]: "Use a whole number." });
        return;
      }
      save(mode === "percent" ? { percent: n } : { page: n });
    }
  }

  function nextEpisode() {
    const s = toCount(season);
    const e = toCount(episode);
    const nextSeason = typeof s === "number" ? s : 1;
    const next = typeof e === "number" ? e + 1 : 1;
    setFields((now) => ({ ...now, season: String(nextSeason), episode: String(next) }));
    save({ season: nextSeason, episode: next }, `On season ${nextSeason}, episode ${next}`);
  }

  const percent = isShow ? null : bookPercent(item);
  const number = {
    inputMode: "numeric",
    autoComplete: "off",
    className: "h-9 w-20 text-center tabular-nums",
  } as const;
  const saveButton = dirty ? (
    <Button type="submit" disabled={pending}>
      {pending ? "Saving…" : "Save"}
    </Button>
  ) : null;

  return (
    <form
      aria-label="Progress"
      className="mt-5 max-w-lg rounded-card border border-line bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {isShow ? (
        <div className="flex flex-wrap items-start gap-3">
          <Field label={seasons ? `Season (of ${seasons})` : "Season"} error={errors.season}>
            {(props) => (
              <Input
                {...props}
                {...number}
                value={season}
                placeholder="1"
                onChange={(event) => type({ season: event.target.value })}
              />
            )}
          </Field>
          <Field label="Episode" error={errors.episode}>
            {(props) => (
              <Input
                {...props}
                {...number}
                value={episode}
                placeholder="1"
                onChange={(event) => type({ episode: event.target.value })}
              />
            )}
          </Field>
          <div className="mt-6.5 flex gap-2">
            {saveButton ?? (
              <Button variant="secondary" disabled={pending} onClick={nextEpisode}>
                <SkipForward aria-hidden />
                Next episode
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-start gap-3">
            <Field
              label={mode === "percent" ? "Percent read" : pages ? `Page (of ${pages})` : "Page"}
              error={errors[mode]}
            >
              {(props) => (
                <Input
                  {...props}
                  {...number}
                  value={amount}
                  placeholder={mode === "percent" ? "0–100" : "0"}
                  onChange={(event) => type({ amount: event.target.value })}
                />
              )}
            </Field>
            <div className="mt-6.5 flex flex-wrap items-center gap-2">
              <SegmentedControl
                label="Track by"
                value={mode}
                onChange={(next) => {
                  type({ mode: next, amount: "" });
                  setErrors({});
                }}
                options={[
                  { value: "page", label: "Page" },
                  { value: "percent", label: "%" },
                ]}
              />
              {saveButton}
            </div>
          </div>
          {percent !== null ? (
            <div className="mt-4 flex items-center gap-3">
              <div
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted"
                role="progressbar"
                aria-label="Reading progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <div className="h-full rounded-full bg-sage" style={{ width: `${percent}%` }} />
              </div>
              <span className="text-[0.8125rem] text-ink-muted tabular-nums">{percent}%</span>
            </div>
          ) : null}
        </>
      )}
    </form>
  );
}
