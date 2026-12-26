"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { IconButton } from "@/components/ui/button";
import { StageFrame } from "./stage-frame";

/** One of the things to look at on a stage. */
export interface Slide {
  key: string;
  /** What it is, for those who can't see it: "Poster", "Trailer". */
  name: string;
  content: ReactNode;
}

/**
 * A page about one thing, on its stage. With several things to look at, like a
 * film's poster and its trailers, there are arrows to go through them.
 */
export function Stage({
  bar,
  slides,
  shown,
  onShow,
  label,
  children,
}: {
  /** The way back, and what can be done to it. */
  bar: ReactNode;
  slides: Slide[];
  /** The key of the one that's on now; the first of them otherwise. */
  shown?: string | null;
  onShow?: (key: string) => void;
  /** What the panel beside it is about, read out. */
  label: string;
  /** Everything about it, part by part. */
  children: ReactNode;
}) {
  const at = Math.max(
    0,
    slides.findIndex(({ key }) => key === shown),
  );
  const slide = slides[at];
  const key = slide?.key;
  const picture = useRef<HTMLDivElement>(null);
  const before = useRef(key);
  useEffect(() => {
    if (before.current === key) return;
    before.current = key;
    // It may have been chosen further down the page.
    picture.current?.scrollIntoView({ block: "nearest" });
  }, [key]);
  const step = (by: -1 | 1) => () => onShow?.(slides[at + by].key);
  return (
    <StageFrame
      as="article"
      bar={bar}
      label={label}
      picture={slide?.content}
      pictureRef={picture}
      pager={
        slides.length > 1 ? (
          <div className="flex items-center justify-center gap-3 text-[0.8125rem] text-ink-muted">
            <IconButton size="sm" label="Previous" disabled={at === 0} onClick={step(-1)}>
              <ChevronLeft aria-hidden />
            </IconButton>
            <p aria-live="polite" className="tabular-nums">
              <span className="sr-only">
                {slide.name}, {at + 1} of {slides.length}
              </span>
              <span aria-hidden>
                {at + 1} / {slides.length}
              </span>
            </p>
            <IconButton
              size="sm"
              label="Next"
              disabled={at === slides.length - 1}
              onClick={step(1)}
            >
              <ChevronRight aria-hidden />
            </IconButton>
          </div>
        ) : null
      }
    >
      {children}
    </StageFrame>
  );
}
