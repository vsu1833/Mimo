"use client";

import { useState } from "react";
import { PanelPart } from "@/components/layout/panel";
import { textLinkClasses } from "@/components/ui/button";
import type { PageNotes, Part } from "@/features/enrichment/notes";
import { cn } from "@/lib/utils";
import { Moment, Points } from "./note-parts";

/** More than this is folded. */
const FEW = 8;

/** What the page itself offers: a video's chapters, an article's headings, a project's features. */
export function PageParts({
  page,
  address,
  covered,
  onPlay,
}: {
  page: PageNotes;
  /** The page, for links that lead right to one of its parts. */
  address: string | null;
  /** What AI notes on the same page say already. */
  covered: { sections: boolean; features: boolean };
  onPlay?: (at: number) => void;
}) {
  const chapters = page.parts.some(({ at }) => at !== undefined);
  const parts = chapters || !covered.sections ? page.parts : [];
  const features = covered.features ? [] : page.features;
  return (
    <>
      {features.length ? (
        <PanelPart id="features" title="What it can do">
          <Points points={features} />
        </PanelPart>
      ) : null}
      {parts.length ? (
        <PanelPart id="page-parts" title={chapters ? "Chapters" : "What it covers"}>
          <Parts parts={parts} address={address} onPlay={onPlay} />
        </PanelPart>
      ) : null}
    </>
  );
}

function Parts({
  parts,
  address,
  onPlay,
}: {
  parts: Part[];
  address: string | null;
  onPlay?: (at: number) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all || parts.length <= FEW + 2 ? parts : parts.slice(0, FEW);
  return (
    <>
      <ol className="-mt-2 divide-y divide-line">
        {shown.map(({ title, at, anchor }, index) => (
          <li
            key={`${index}:${title}`}
            className="flex min-w-0 items-baseline gap-3 py-2 text-[0.9375rem] leading-snug"
          >
            {at === undefined ? null : (
              <span className="w-14 shrink-0">
                <Moment at={at} onPlay={onPlay} />
              </span>
            )}
            {anchor && address ? (
              <a
                href={`${address.split("#")[0]}#${anchor}`}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="min-w-0 break-words text-ink underline-offset-4 hover:underline"
              >
                {title}
              </a>
            ) : (
              <span className="min-w-0 break-words text-ink">{title}</span>
            )}
          </li>
        ))}
      </ol>
      {shown.length < parts.length ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className={cn(textLinkClasses, "mt-2 text-sm")}
        >
          Show all {parts.length}
        </button>
      ) : null}
    </>
  );
}
