import type { Route } from "next";
import type { ReactNode } from "react";
import { SectionHeader } from "@/components/layout/page-header";
import { CardGrid, CardGridSkeleton } from "@/components/ui/card-grid";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { PersonCardSkeleton } from "@/features/social/components/user-card";
import { cn } from "@/lib/utils";
import { RetryButton } from "./retry-button";

/** The space between two parts of Explore. */
export const PART = "mt-10 sm:mt-12";

/** One titled part of Explore. */
export function ExploreSection({
  id,
  title,
  description,
  href,
  linkLabel,
  className,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  href?: string;
  linkLabel?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn(PART, className)} aria-labelledby={id}>
      <SectionHeader
        id={id}
        title={title}
        description={description}
        href={href as Route | undefined}
        linkLabel={linkLabel}
      />
      {children}
    </section>
  );
}

/** Shown in place of a part that failed; the rest of the page still works. */
export function SectionError({ what, className }: { what: string; className?: string }) {
  return (
    <ErrorState
      title={`Couldn't load ${what}`}
      description="Something went wrong on our side. The rest of the page still works."
      action={<RetryButton />}
      className={className}
    />
  );
}

export function WallSkeleton() {
  return <CardGridSkeleton layout="masonry" count={12} label="Loading posts" />;
}

export function HeadingSkeleton() {
  return (
    <div className="mb-3.5" aria-hidden>
      <Skeleton className="h-5 w-40" />
    </div>
  );
}

export function CollectionsSkeleton() {
  return <CardGridSkeleton layout="tiles" count={4} label="Loading collections" />;
}

export function PeopleSkeleton() {
  return (
    <div role="status" aria-label="Loading people">
      <CardGrid layout="people">
        {Array.from({ length: 4 }, (_, index) => (
          <PersonCardSkeleton key={index} />
        ))}
      </CardGrid>
    </div>
  );
}
