import {
  BookOpen,
  Clapperboard,
  Globe,
  Image as ImageIcon,
  MapPin,
  ShoppingBag,
  StickyNote,
} from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import {
  itemSourceName,
  itemSourcePlatform,
  type SourcePlatform,
} from "@/features/content/content-meta";
import type { ContentItem, MediaImage } from "@/features/content/types";
import { cn } from "@/lib/utils";

/** Responsive `sizes` for cards in 2–5 column masonry/grid layouts. */
export const CARD_SIZES =
  "(min-width: 1280px) 19vw, (min-width: 1024px) 24vw, (min-width: 768px) 32vw, 48vw";

/**
 * Image frame that reserves its space up front (no layout shift). Uses the
 * image's intrinsic ratio unless `aspect` is given.
 */
export function CardMedia({
  image,
  aspect,
  sizes = CARD_SIZES,
  className,
  imageClassName,
  priority,
  children,
}: {
  image: MediaImage;
  /** Tailwind aspect class, e.g. "aspect-[4/5]". Defaults to intrinsic ratio. */
  aspect?: string;
  sizes?: string;
  className?: string;
  imageClassName?: string;
  priority?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-card bg-surface-muted ring-1 ring-black/[0.06] ring-inset dark:ring-white/[0.07]",
        aspect,
        className,
      )}
      style={aspect ? undefined : { aspectRatio: `${image.width} / ${image.height}` }}
    >
      <Image
        src={image.src}
        alt={image.alt}
        fill
        sizes={sizes}
        preload={priority}
        // Saved thumbnails come from other sites: load them directly, without
        // sending which page they're shown on.
        unoptimized={isRemote(image.src)}
        referrerPolicy={isRemote(image.src) ? "no-referrer" : undefined}
        className={cn(
          "object-cover transition-transform duration-500 ease-out-soft group-hover/card:scale-[1.03]",
          imageClassName,
        )}
      />
      {children}
    </div>
  );
}

/** "Source · 7 min read" style row used in list rows and detail views. */
export function MetaRow({ parts, className }: { parts: ReactNode[]; className?: string }) {
  return (
    <p
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-1.5 text-[0.8125rem] text-ink-muted",
        className,
      )}
    >
      {parts.filter(Boolean).map((part, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {i > 0 ? (
            <span aria-hidden className="text-ink-subtle">
              ·
            </span>
          ) : null}
          {part}
        </span>
      ))}
    </p>
  );
}

/**
 * Images that must be loaded directly rather than through the image optimizer:
 * saved thumbnails hosted elsewhere, and the user's private files, which are
 * served by an app route that checks who is asking.
 */
export function isRemote(src: string) {
  return /^https?:\/\//.test(src) || src.startsWith("/api/");
}

/** Minimal platform/source glyph displayed cleanly alongside the card title. */
export function SourceIndicator({ item, className }: { item: ContentItem; className?: string }) {
  return (
    <SourceGlyph
      platform={itemSourcePlatform(item)}
      label={itemSourceName(item)}
      className={className}
    />
  );
}

export function SourceGlyph({
  platform,
  label,
  className,
}: {
  platform: SourcePlatform;
  label: string;
  className?: string;
}) {
  return (
    <span
      title={label}
      aria-label={`Source: ${label}`}
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-md text-ink-subtle transition-colors group-hover/card:text-ink-muted",
        className,
      )}
    >
      <PlatformGlyph platform={platform} />
    </span>
  );
}

function PlatformGlyph({ platform }: { platform: SourcePlatform }) {
  switch (platform) {
    case "youtube":
      return (
        <svg viewBox="0 0 18 18" className="size-3.5" fill="none" aria-hidden>
          <rect
            x="1.75"
            y="3.5"
            width="14.5"
            height="11"
            rx="3"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path d="M7.5 6.75 11.75 9 7.5 11.25V6.75Z" fill="currentColor" />
        </svg>
      );
    case "instagram":
      return (
        <svg viewBox="0 0 18 18" className="size-3.5" fill="none" aria-hidden>
          <rect
            x="2.25"
            y="2.25"
            width="13.5"
            height="13.5"
            rx="3.75"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="12.75" cy="5.25" r="0.9" fill="currentColor" />
        </svg>
      );
    case "place":
      return <MapPin className="size-3.5" strokeWidth={1.75} aria-hidden />;
    case "book":
      return <BookOpen className="size-3.5" strokeWidth={1.75} aria-hidden />;
    case "film":
      return <Clapperboard className="size-3.5" strokeWidth={1.75} aria-hidden />;
    case "product":
      return <ShoppingBag className="size-3.5" strokeWidth={1.75} aria-hidden />;
    case "image":
      return <ImageIcon className="size-3.5" strokeWidth={1.75} aria-hidden />;
    case "note":
      return <StickyNote className="size-3.5" strokeWidth={1.75} aria-hidden />;
    case "web":
      return <Globe className="size-3.5" strokeWidth={1.75} aria-hidden />;
  }
}
