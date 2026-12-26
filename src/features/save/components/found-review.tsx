"use client";

import { useEffect, useState } from "react";
import { textLinkClasses } from "@/components/ui/button";
import { DialogPanel } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { DETAIL_FIELDS } from "@/features/library/details";
import { saveFoundItem, type SaveFoundResult } from "@/features/lookup/actions";
import { LOOKUP_SOURCES, type FoundDetails } from "@/features/lookup/types";
import { reviewTake } from "@/features/reviews/schema";
import { TAKE_WORDS } from "@/features/reviews/words";
import { callSave } from "@/lib/call-action";
import { localToday } from "@/lib/local-day";
import { cn } from "@/lib/utils";
import { FIND_KINDS } from "../kinds";
import { readFound, type Found } from "../read-found";
import { useTake } from "../use-take";
import { NoteField, SaveFooter } from "./form-parts";
import { TakePart, takeFooter } from "./take-part";
import { Thumb } from "./thumb";

export type SavedFound = Extract<SaveFoundResult, { ok: true }> & { title: string };

/** Saving doesn't wait longer than this for details; the server reads them then. */
const PATIENCE_MS = 6000;

/** What was found, to look at before it's saved, and to say how far one is with it. */
export function FoundReview({
  item,
  reviewing = false,
  onBack,
  onClose,
  onSaved,
  onByHand,
}: {
  item: Found;
  /** They came to share what they think of it. */
  reviewing?: boolean;
  onBack: () => void;
  onClose: () => void;
  onSaved: (saved: SavedFound) => void;
  onByHand: () => void;
}) {
  const { type } = item;
  const { noun } = FIND_KINDS[type];
  const source = LOOKUP_SOURCES[type];
  const [read, setRead] = useState<FoundDetails | "reading" | "failed">("reading");
  const [attempt, setAttempt] = useState(0);
  const [note, setNote] = useState("");
  const mine = useTake(item.key, reviewing ? reviewTake(localToday()) : undefined);
  const footer = takeFooter(mine, noun);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let current = true;
    readFound(item).then(
      (details) => current && setRead(details ?? "failed"),
      () => current && setRead("failed"),
    );
    return () => {
      current = false;
    };
  }, [item, attempt]);

  async function save() {
    if (pending || footer.disabled) return;
    setPending(true);
    setError(undefined);
    // Usually long there. If not, it's worth a short wait.
    const details = await Promise.race([
      readFound(item).catch(() => null),
      new Promise<null>((done) => setTimeout(done, PATIENCE_MS, null)),
    ]);
    const result = await callSave(() =>
      saveFoundItem(type, item.found.ref, { read: details, notes: note, take: mine.settled() }),
    );
    setPending(false);
    if (!result.ok) return setError(result.error);
    mine.forget();
    onSaved({ ...result, title: details?.title ?? item.title });
  }

  const details = typeof read === "string" ? null : read;
  const facts = details
    ? (DETAIL_FIELDS[type] ?? []).flatMap((field) => {
        const value = details.details[field.key];
        if (!value?.length) return [];
        if (!Array.isArray(value)) return [[field.label, value] as const];
        return [[field.label, `${value.length} ${field.ordered ? "steps" : "items"}`] as const];
      })
    : [];

  return (
    <DialogPanel
      title={reviewing ? TAKE_WORDS[type].ask : `Add this ${noun}?`}
      onBack={onBack}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      footer={<SaveFooter {...footer} ready pending={pending} error={error} onCancel={onClose} />}
    >
      <div className={cn("flex gap-4 sm:gap-5", type === "recipe" && "max-sm:flex-col")}>
        <Thumb
          url={details?.imageUrl ?? item.imageUrl}
          small={item.imageUrl}
          type={type}
          className={cn(
            "rounded-card ring-1 ring-line",
            type === "recipe" ? "aspect-[4/3] w-full sm:w-52" : "aspect-[2/3] w-28 sm:w-36",
          )}
        />
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-snug font-semibold tracking-tight break-words text-ink">
            {details?.title ?? item.title}
          </p>
          {item.subtitle ? (
            <p className="mt-0.5 text-sm break-words text-ink-muted">{item.subtitle}</p>
          ) : null}
          {facts.length ? (
            <dl className="mt-3 grid gap-1.5 text-sm">
              {facts.map(([label, value]) => (
                <div key={label} className="flex gap-3 max-sm:flex-col max-sm:gap-0">
                  <dt className="w-24 shrink-0 text-ink-muted">{label}</dt>
                  <dd className="min-w-0 break-words text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          ) : read === "reading" ? (
            <div className="mt-4 grid gap-2.5" role="status" aria-label="Reading its details">
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-3.5 w-3/5" />
              <Skeleton className="h-3.5 w-2/3" />
            </div>
          ) : read === "failed" ? (
            <p role="status" className="mt-3 text-sm text-ink-muted">
              Its details didn&apos;t load.{" "}
              <button
                type="button"
                className={textLinkClasses}
                onClick={() => {
                  setRead("reading");
                  setAttempt((count) => count + 1);
                }}
              >
                Try again
              </button>{" "}
              or{" "}
              <button type="button" className={textLinkClasses} onClick={onByHand}>
                add it yourself
              </button>
              .
            </p>
          ) : null}
        </div>
      </div>
      {details?.description ? (
        <p className="mt-4 line-clamp-5 text-sm leading-relaxed text-ink-muted">
          {details.description}
        </p>
      ) : null}
      <div className="mt-4 grid gap-3">
        <TakePart type={type} state={mine} disabled={pending} />
        <NoteField value={note} onChange={setNote} disabled={pending} />
        <p className="text-xs text-ink-subtle">
          From{" "}
          <a
            href={details?.url ?? source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-line-strong underline-offset-2 hover:decoration-ink"
          >
            {source.name}
          </a>{" "}
          ({source.license}). You can change anything after saving.
        </p>
      </div>
    </DialogPanel>
  );
}
