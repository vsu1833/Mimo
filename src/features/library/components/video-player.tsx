"use client";

import { Play } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { OnStage, PictureEdge } from "@/components/layout/on-stage";

/** A moment to play from. Asking for the same one again starts it there once more. */
export interface Playing {
  at: number;
  turn: number;
}

/** Playing the video on its page: from the start, or from one of its chapters. */
export function usePlayer() {
  const [playing, setPlaying] = useState<Playing | null>(null);
  return {
    playing,
    play: (at: number) => setPlaying((before) => ({ at, turn: (before?.turn ?? 0) + 1 })),
  };
}

/**
 * A YouTube video on the stage. Until someone presses play there's only its
 * picture; its player, and whatever that keeps about people, isn't loaded.
 */
export function VideoPlayer({
  id,
  title,
  picture,
  startsAt = 0,
  playing,
  onPlay,
}: {
  id: string;
  title: string;
  /** What's seen of it before it plays; fills the space it's given. */
  picture: ReactNode;
  /** The moment the saved link leads to. */
  startsAt?: number;
  playing: Playing | null;
  onPlay: (at: number) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const turn = playing?.turn;
  useEffect(() => {
    // A chapter further down the page was chosen: here is where it plays.
    if (turn) frame.current?.scrollIntoView({ block: "nearest" });
  }, [turn]);

  return (
    <OnStage ratio={16 / 9}>
      <div ref={frame} className="absolute inset-0">
        {playing ? (
          <iframe
            key={playing.turn}
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&start=${playing.at}`}
            title={title}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            // YouTube only plays for pages that say where they are.
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button
            type="button"
            aria-label={`Play ${title}`}
            onClick={() => onPlay(startsAt)}
            className="group/play absolute inset-0 size-full"
          >
            {picture}
            <PictureEdge />
            <span
              aria-hidden
              className="absolute top-1/2 left-1/2 flex size-14 -translate-1/2 items-center justify-center rounded-full bg-black/65 text-white transition-colors duration-150 group-hover/play:bg-black/85"
            >
              <Play className="ml-0.5 size-6" />
            </span>
          </button>
        )}
      </div>
    </OnStage>
  );
}
