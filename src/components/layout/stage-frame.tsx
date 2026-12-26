import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

/**
 * How a page about one thing is laid out. From a laptop up it stands on a stage
 * at the left, and everything about it is in a panel beside it, which scrolls by
 * itself, so that the thing stays in sight and what's related peeks out below.
 * On anything smaller they follow one another, and only the page scrolls.
 */
export function StageFrame({
  as: Tag = "div",
  bar,
  picture,
  pictureRef,
  pager,
  label,
  children,
}: {
  as?: "article" | "div";
  bar: ReactNode;
  picture: ReactNode;
  pictureRef?: Ref<HTMLDivElement>;
  pager?: ReactNode;
  /** What the panel is about, read out. Without one, there's nothing in it yet. */
  label?: string;
  children: ReactNode;
}) {
  return (
    <Tag className="lg:grid lg:h-stage lg:grid-cols-[minmax(0,1fr)_clamp(22rem,38%,30rem)] lg:border-b lg:border-line">
      <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:pr-4 lg:pb-3">
        {bar}
        <div
          ref={pictureRef}
          className={cn(
            "stage flex min-h-0 flex-1 scroll-mt-20 items-center justify-center lg:px-6",
            // As much room below as the bar takes above, so it stands in the middle.
            pager ? null : "lg:mb-9",
          )}
        >
          {picture}
        </div>
        {pager}
      </div>
      <div
        {...(label && { role: "region", "aria-label": label })}
        className="min-w-0 scrollbar-thin max-lg:mx-auto max-lg:max-w-2xl max-lg:pt-6 lg:overflow-y-auto lg:border-l lg:border-line lg:px-8"
      >
        {children}
      </div>
    </Tag>
  );
}
