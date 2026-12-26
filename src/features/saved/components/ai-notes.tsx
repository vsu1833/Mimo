"use client";

import { Clock, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useEffectEvent, useRef } from "react";
import { panelTitle } from "@/components/layout/panel";
import { Button } from "@/components/ui/button";
import type { AiNotes as Notes } from "@/features/enrichment/notes";
import { itemInsights, itemLinkInfo, readingOf } from "@/features/library/details";
import type { LibraryItem } from "@/features/library/types";
import { useReadAgain } from "@/features/library/use-read-again";
import { cn } from "@/lib/utils";
import { keptPrivate, madeFrom, notesState, withoutAi, type AiSetup } from "../notes-state";
import { Moment, NotePart, Points, StateLine, Topics } from "./note-parts";

/**
 * What a save is about, so that nobody has to watch or read all of it again:
 * the gist, the points that matter, and what to remember. Where there are no
 * notes, it says why, and what would help.
 */
export function AiNotesSection({
  item,
  notes,
  ai,
  onPlay,
  addText,
}: {
  item: LibraryItem;
  notes: Notes | null;
  ai: AiSetup;
  /** Plays the video from a moment in it. */
  onPlay?: (at: number) => void;
  /** Opens the form for adding its text by hand, where there is one. */
  addText?: { label: string; open: () => void } | null;
}) {
  const state = notesState(item, notes, ai);
  const { pending, readAgain } = useReadAgain(item.id);

  // Notes that had to wait are made as soon as someone looks at them and there's room again.
  const from = state === "waiting" || state === "busy" ? readingOf(item).aiFrom : null;
  const asked = useRef<string>(null);
  const itsTurn = useEffectEvent(readAgain);
  useEffect(() => {
    if (!from || asked.current === from || Date.parse(from) > Date.now()) return;
    asked.current = from;
    itsTurn();
  }, [from]);

  // Without a service there's nothing to say here that would help (see `NotesAreOff`).
  if (state === "none" || state === "off") return null;
  if (state === "reading" && !ai.on) {
    return (
      <StateLine icon={<Loader2 className="animate-spin" />}>
        Reading it… This page updates by itself.
      </StateLine>
    );
  }

  const again = (label: string) => (
    <Button size="sm" variant="secondary" disabled={pending} onClick={readAgain}>
      {label === "Try again" ? <RefreshCw aria-hidden /> : <Sparkles aria-hidden />}
      {label}
    </Button>
  );
  const add = addText ? (
    <Button size="sm" variant="secondary" onClick={addText.open}>
      {addText.label}
    </Button>
  ) : null;

  return (
    <section aria-labelledby="ai-notes" className="min-w-0">
      <h2 id="ai-notes" className={cn(panelTitle, "flex min-h-7 items-center gap-2")}>
        <Sparkles className="size-4 text-ink-subtle" aria-hidden />
        AI notes
      </h2>
      <div className="mt-1.5">
        {state === "made" ? (
          <Made item={item} notes={notes} onPlay={onPlay} />
        ) : state === "reading" ? (
          <StateLine icon={<Loader2 className="animate-spin" />}>
            Reading it and making notes… This page updates by itself.
          </StateLine>
        ) : state === "making" ? (
          <StateLine icon={<Loader2 className="animate-spin" />}>
            Making notes… That usually takes a minute or two. This page updates by itself.
          </StateLine>
        ) : state === "possible" ? (
          <StateLine action={again("Make AI notes")}>
            A short overview, the key takeaways and what&apos;s worth remembering.
          </StateLine>
        ) : state === "opted_out" ? (
          <StateLine action={add}>
            This site asks AI tools not to use its pages, so no notes were made.
            {addText ? " They can be made from text you add yourself." : ""}
          </StateLine>
        ) : state === "kept_private" ? (
          <StateLine>{keptPrivate(item)}</StateLine>
        ) : state === "waiting" ? (
          <StateLine icon={<Clock aria-hidden />}>
            The AI service has reached its limit for today. These notes are made once there&apos;s
            room again. There&apos;s nothing you need to do.
          </StateLine>
        ) : state === "busy" ? (
          <StateLine icon={<Clock aria-hidden />} action={again("Try again")}>
            The AI service is overloaded right now. These notes are made when you come back later,
            or you can try again.
          </StateLine>
        ) : state === "too_little" ? (
          <StateLine action={add}>
            Its page shows too little to make notes from.
            {addText ? " They can be made from text you add yourself." : ""}
          </StateLine>
        ) : (
          <StateLine action={again("Try again")}>
            The notes couldn&apos;t be made this time.
            {item.enrichment.error ? ` ${item.enrichment.error}` : ""}
          </StateLine>
        )}
      </div>
    </section>
  );
}

/** Said once and quietly, after everything there is to see. */
export function NotesAreOff({
  item,
  ai,
  hasText,
}: {
  item: LibraryItem;
  ai: AiSetup;
  hasText: boolean;
}) {
  if (notesState(item, null, ai) !== "off") return null;
  return (
    <p className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-ink-muted">
      <Sparkles className="mt-0.5 size-3.5 shrink-0 text-ink-subtle" aria-hidden />
      {withoutAi(item, hasText)}
    </p>
  );
}

function Made({
  item,
  notes,
  onPlay,
}: {
  item: LibraryItem;
  notes: Notes | null;
  onPlay?: (at: number) => void;
}) {
  const { summary, summarySource, keyPoints, keywords } = itemInsights(item);
  const { status } = item.enrichment;
  const project = Boolean(itemLinkInfo(item).repository);
  return (
    <div className="grid gap-7">
      {status === "pending" || status === "processing" ? (
        <StateLine icon={<Loader2 className="animate-spin" />}>
          Reading it again… This page updates by itself.
        </StateLine>
      ) : null}
      {summary ? (
        <div>
          <p className="text-[1.0625rem] leading-relaxed text-pretty break-words text-ink">
            {summary}
          </p>
          {summarySource === "user" ? (
            <p className="mt-1 text-[0.8125rem] text-ink-muted">In your own words</p>
          ) : null}
        </div>
      ) : null}
      {keyPoints.length ? (
        <NotePart title="Key takeaways">
          <Points points={keyPoints} />
        </NotePart>
      ) : null}
      {notes?.offers.length ? (
        <NotePart title={project ? "What it can do" : "What you can learn"}>
          <Points points={notes.offers} />
        </NotePart>
      ) : null}
      {notes?.sections.length ? (
        <NotePart title="In detail">
          <ol className="grid gap-4">
            {notes.sections.map(({ title, text, at }) => (
              <li key={`${at}:${title}`} className="min-w-0">
                <h4 className="flex flex-wrap items-baseline gap-x-2 text-[0.9375rem] font-medium text-ink">
                  {at === undefined ? null : <Moment at={at} onPlay={onPlay} />}
                  <span className="min-w-0 break-words">{title}</span>
                </h4>
                <p className="mt-0.5 text-[0.9375rem] leading-relaxed text-pretty break-words text-ink-muted">
                  {text}
                </p>
              </li>
            ))}
          </ol>
        </NotePart>
      ) : null}
      {notes?.concepts.length ? (
        <NotePart title="Main concepts">
          <dl className="grid gap-2.5 text-[0.9375rem] leading-relaxed">
            {notes.concepts.map(({ name, meaning }) => (
              <div key={name} className="break-words">
                <dt className="inline font-medium text-ink">{name}</dt>
                <dd className="inline text-ink-muted">: {meaning}</dd>
              </div>
            ))}
          </dl>
        </NotePart>
      ) : null}
      {notes?.remember.length ? (
        <NotePart title="Worth remembering">
          <Points points={notes.remember} />
        </NotePart>
      ) : null}
      {notes?.builtWith.length ? (
        <NotePart title="Built with">
          <p className="text-[0.9375rem] leading-relaxed text-ink">{notes.builtWith.join(", ")}</p>
        </NotePart>
      ) : null}
      <Topics topics={keywords} />
      <p className="text-[0.8125rem] leading-relaxed text-ink-muted">{madeFrom(notes)}</p>
    </div>
  );
}
