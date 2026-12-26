import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Skeleton } from "./skeleton";
import { pictureHeight, tall } from "./wall";

/**
 * How a wall of cards is laid out, by the room it has rather than by the size
 * of the screen: two across on a phone, six beside the sidebar of a laptop.
 */
const layouts = {
  /** Even rows. */
  grid: "grid grid-cols-2 gap-x-2 gap-y-5 @xl:grid-cols-3 @xl:gap-y-6 @3xl:grid-cols-4 @5xl:grid-cols-5 @6xl:grid-cols-6 @min-[92rem]:grid-cols-7",
  /** Even rows of wide cards: what's saved from the internet comes with wide pictures. */
  wide: "grid grid-cols-2 gap-x-2 gap-y-5 @xl:gap-y-6 @2xl:grid-cols-3 @4xl:grid-cols-4 @6xl:grid-cols-5 @min-[92rem]:grid-cols-6",
  /** Even rows of covers, which are narrower. */
  covers:
    "grid grid-cols-2 gap-x-2 gap-y-5 @lg:grid-cols-3 @xl:gap-y-6 @2xl:grid-cols-4 @4xl:grid-cols-5 @5xl:grid-cols-6 @min-[92rem]:grid-cols-7",
  /** Every card as tall as what it shows, which it says itself (see `tall`). */
  masonry:
    "wall [--across:2] @xl:[--across:3] @3xl:[--across:4] @5xl:[--across:5] @6xl:[--across:6] @min-[92rem]:[--across:7]",
  /** Wide tiles: collections, maps. */
  tiles: "grid grid-cols-2 gap-x-2 gap-y-6 @2xl:grid-cols-3 @2xl:gap-y-7 @5xl:grid-cols-4",
  /** Cards with a few lines about someone. */
  people: "grid gap-2 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4",
  /** Wide, low cards, such as people in a list. */
  rows: "grid gap-2 @3xl:grid-cols-2",
} as const;

export type CardGridLayout = keyof typeof layouts;

export function CardGrid({
  layout = "grid",
  list = false,
  heading,
  className,
  children,
  ...props
}: Omit<ComponentProps<"div">, "ref"> & {
  layout?: CardGridLayout;
  /** Its children are `<li>`s, maybe in an order someone gave them. */
  list?: boolean | "ordered";
  /** Read out only, for cards that come right after the page's title. */
  heading?: string;
  children: ReactNode;
}) {
  const Tag = (list === "ordered" ? "ol" : list ? "ul" : "div") as "div";
  return (
    <div className="@container">
      {heading ? <h2 className="sr-only">{heading}</h2> : null}
      <Tag className={cn(layouts[layout], className)} {...props}>
        {children}
      </Tag>
    </div>
  );
}

const aspects: Record<CardGridLayout, string> = {
  grid: "aspect-[4/5]",
  wide: "aspect-video",
  covers: "aspect-[2/3]",
  masonry: "aspect-[4/5]",
  tiles: "aspect-[4/3]",
  people: "aspect-[4/3]",
  rows: "aspect-[4/1]",
};

/** What the pictures on a wall may be shaped like, before any of them is there. */
const SHAPES = [2 / 3, 16 / 9, 4 / 3, 1, 4 / 3, 2 / 3, 1, 16 / 9];

/** The same wall before its cards are there. */
export function CardGridSkeleton({
  layout = "grid",
  count = 10,
  label = "Loading",
  className,
}: {
  layout?: CardGridLayout;
  count?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div role="status" aria-label={label}>
      <CardGrid layout={layout} className={className}>
        {Array.from({ length: count }, (_, index) => {
          const ratio = layout === "masonry" ? SHAPES[index % SHAPES.length] : null;
          return (
            <div key={index} style={ratio ? tall(pictureHeight(ratio), 44) : undefined}>
              <Skeleton
                className={cn("w-full rounded-card", ratio ? null : aspects[layout])}
                style={ratio ? { aspectRatio: ratio } : undefined}
              />
              <Skeleton className="mt-2.5 h-3.5 w-4/5" />
              <Skeleton className="mt-2 h-3 w-2/5" />
            </div>
          );
        })}
      </CardGrid>
    </div>
  );
}
