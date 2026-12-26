import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { OnStage } from "@/components/layout/on-stage";
import { PageBar } from "@/components/layout/page-header";
import { StageFrame } from "@/components/layout/stage-frame";
import { Day } from "@/components/ui/day";
import { Skeleton } from "@/components/ui/skeleton";
import type { LibraryItem } from "@/features/library/types";
import { RestoreButton } from "./tracker-controls";

/** Shown instead of the page while the item is in Trash. */
export function TrashedNotice({
  item,
  noun,
  back,
}: {
  item: LibraryItem;
  noun: string;
  back: ReactNode;
}) {
  return (
    <>
      <PageBar back={back} />
      <div className="mt-4 flex max-w-xl flex-col items-start gap-4 rounded-card border border-line bg-surface p-5 sm:p-6">
        <span className="flex size-10 items-center justify-center rounded-card bg-surface-muted text-ink-muted">
          <Trash2 className="size-5" strokeWidth={1.75} aria-hidden />
        </span>
        <div>
          <h1 className="text-display-sm break-words">{item.title}</h1>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            This {noun} is in Trash
            {item.deletedAt ? (
              <>
                {" "}
                since <Day at={item.deletedAt} />
              </>
            ) : null}
            . Restore it to view and edit it again.
          </p>
        </div>
        <RestoreButton item={item} />
      </div>
    </>
  );
}

/** A page about one thing before it's there: the same stage and panel, in gray. */
export function DetailSkeleton({
  back,
  ratio = 4 / 3,
}: {
  back: ReactNode;
  /** The shape its picture usually has. */
  ratio?: number;
}) {
  return (
    <div role="status" aria-label="Loading">
      <StageFrame
        bar={<PageBar back={back} />}
        picture={
          <OnStage ratio={ratio} className="animate-shimmer">
            {null}
          </OnStage>
        }
      >
        <div className="grid gap-4 lg:pt-9">
          <Skeleton className="h-7 w-3/4" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-[1.875rem] w-20 rounded-full" />
            <Skeleton className="h-4 w-40" />
          </div>
          <Skeleton className="mt-3 h-8 w-72 max-w-full" />
          <div className="mt-6 grid gap-2.5 border-t border-line pt-7">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </StageFrame>
    </div>
  );
}
