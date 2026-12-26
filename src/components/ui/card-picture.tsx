"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";
import { naturalRatio } from "./wall";

/** Narrower than this, a wide card would show only a strip of a picture. */
const WIDE_ENOUGH = 1.25;

/**
 * The picture of a card. Photos fill it. The covers of films, books and games
 * are never cropped much: they stand whole on a mat among photos, and fill the
 * card where everything beside them is a cover too. So do upright pictures
 * among wide ones.
 */
export function CardPicture({
  src,
  title,
  size,
  cover = false,
  shape = "frame",
  tall = true,
  sizes = "(min-width: 1024px) 18vw, (min-width: 640px) 32vw, 48vw",
  priority,
  onBroken,
  className,
  children,
}: {
  src: string | null;
  /** Set in type where there's no picture. */
  title: string;
  size?: { width: number; height: number } | null;
  /** A cover or poster rather than a photo. */
  cover?: boolean;
  /** In even rows, wide or upright, as covers among covers, or as tall as the picture itself. */
  shape?: "frame" | "wide" | "cover" | "natural";
  /** Covers of books and films are taller than those of games. */
  tall?: boolean;
  /** How wide it's shown, so that no more is loaded than that takes. */
  sizes?: string;
  priority?: boolean;
  /** Called when the picture couldn't be loaded; the title is shown instead. */
  onBroken?: () => void;
  className?: string;
  children?: ReactNode;
}) {
  // A picture on another site may be gone by now.
  const [broken, setBroken] = useState<string | null>(null);
  const picture = src && src !== broken ? src : null;
  const upright = size ? size.width / size.height < WIDE_ENOUGH : cover;
  const matted = shape === "wide" ? upright : cover && shape === "frame";
  const aspect =
    shape === "natural"
      ? size
        ? undefined
        : cover
          ? "aspect-[2/3]"
          : "aspect-[4/3]"
      : shape === "cover"
        ? tall
          ? "aspect-[2/3]"
          : "aspect-[3/4]"
        : shape === "wide"
          ? "aspect-video"
          : "aspect-[4/5]";
  const onError = () => {
    setBroken(src);
    onBroken?.();
  };

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-card bg-surface-muted",
        matted && "flex items-center justify-center",
        aspect,
        className,
      )}
      style={aspect ? undefined : { aspectRatio: naturalRatio(size, cover) }}
    >
      {!picture ? (
        <span
          aria-hidden
          className="flex h-full items-center justify-center p-4 text-center font-serif text-xl leading-tight text-balance text-ink-muted"
        >
          <span className="line-clamp-5">{title}</span>
        </span>
      ) : matted ? (
        <Photo
          src={picture}
          width={size?.width ?? 200}
          height={size?.height ?? 300}
          preload={priority}
          onError={onError}
          className={cn(
            "rounded-[0.3rem] object-contain shadow-2",
            shape === "frame" && size && size.width > size.height * 0.84
              ? "h-auto w-[82%]"
              : "h-[84%] w-auto max-w-[84%]",
          )}
        />
      ) : (
        <>
          <Photo
            src={picture}
            fill
            sizes={sizes}
            preload={priority}
            onError={onError}
            className="object-cover"
          />
          <span
            aria-hidden
            className="absolute inset-0 rounded-card ring-1 ring-black/[0.06] ring-inset dark:ring-white/[0.08]"
          />
        </>
      )}
      {children}
    </div>
  );
}
