import { Quote as QuoteIcon } from "lucide-react";
import Image from "next/image";
import { describeItem } from "@/features/content/content-meta";
import type { ContentItem } from "@/features/content/types";
import { cn } from "@/lib/utils";

export interface TasteBoardTile {
  label: string;
  item: ContentItem;
}

/**
 * Editorial bento grid of someone's defining favorites. The first tile is the
 * hero; quotes render as type, everything else as image-led tiles.
 */
export function TasteBoard({ tiles }: { tiles: TasteBoardTile[] }) {
  return (
    <div className="grid auto-rows-[11rem] grid-cols-2 gap-3 sm:auto-rows-[13rem] sm:gap-4 lg:grid-cols-4">
      {tiles.map((tile, index) => (
        <Tile key={tile.item.id} tile={tile} className={tileLayout(index)} hero={index === 0} />
      ))}
    </div>
  );
}

function tileLayout(index: number) {
  // Hero 2×2, a tall tile, then a balanced rhythm of single and wide tiles.
  return ["col-span-2 row-span-2", "row-span-2", "", "", "col-span-2", "col-span-2"][index] ?? "";
}

function Tile({
  tile,
  hero,
  className,
}: {
  tile: TasteBoardTile;
  hero?: boolean;
  className?: string;
}) {
  const { item, label } = tile;

  if (item.kind === "quote") {
    return (
      <figure
        className={cn(
          "flex flex-col justify-between rounded-panel border border-line bg-surface p-6 text-ink shadow-1",
          className,
        )}
      >
        <figcaption className="text-[0.6875rem] font-medium tracking-[0.18em] text-ink-subtle uppercase">
          {label}
        </figcaption>
        <blockquote className="font-display text-2xl leading-tight text-balance">
          <QuoteIcon
            className="mb-2 size-5 text-accent"
            fill="currentColor"
            strokeWidth={0}
            aria-hidden
          />
          {item.text}
        </blockquote>
        <p className="text-sm text-ink-muted">{item.attribution}</p>
      </figure>
    );
  }

  // Posters and covers carry their own typography, so frame them instead of
  // overlaying a caption on top.
  if ((item.kind === "film" || item.kind === "book") && item.image) {
    return (
      <article
        className={cn(
          "group/card flex flex-col overflow-hidden rounded-panel border border-line bg-surface p-4 shadow-1 sm:p-5",
          className,
        )}
      >
        <div className="relative min-h-0 flex-1">
          <Image
            src={item.image.src}
            alt={item.image.alt}
            fill
            sizes="(min-width: 1024px) 20vw, 45vw"
            className="object-contain drop-shadow-[0_12px_18px_rgb(0_0_0/0.28)] transition-transform duration-700 ease-out-soft group-hover/card:scale-[1.03]"
          />
        </div>
        <div className="pt-3 text-center">
          <p className="text-[0.6875rem] font-medium tracking-[0.18em] text-ink-subtle uppercase">
            {label}
          </p>
          <h3 className="mt-0.5 truncate font-display text-xl leading-tight text-ink">
            {item.title}
          </h3>
        </div>
      </article>
    );
  }

  return (
    <article
      className={cn(
        "group/card relative overflow-hidden rounded-panel bg-surface-muted",
        className,
      )}
    >
      {item.image ? (
        <Image
          src={item.image.src}
          alt={item.image.alt}
          fill
          preload={hero}
          sizes={hero ? "(min-width: 1024px) 40vw, 90vw" : "(min-width: 1024px) 20vw, 45vw"}
          className="object-cover transition-transform duration-700 ease-out-soft group-hover/card:scale-[1.04]"
        />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-4 text-white sm:p-5">
        <p className="text-[0.6875rem] font-medium tracking-[0.18em] text-white/75 uppercase">
          {label}
        </p>
        <h3
          className={cn(
            "mt-1 font-display leading-tight",
            hero ? "text-3xl sm:text-4xl" : "text-xl",
          )}
        >
          {item.title}
        </h3>
        {hero ? (
          <p className="mt-1 text-sm text-white/80">{describeItem(item).join(" · ")}</p>
        ) : null}
      </div>
    </article>
  );
}
