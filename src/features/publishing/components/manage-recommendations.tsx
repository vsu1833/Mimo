"use client";

import { Ellipsis, EyeOff, Globe, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { CardGrid } from "@/components/ui/card-grid";
import { buttonClasses, iconButtonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DropdownMenu } from "@/components/ui/menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ShareReviewButton } from "@/features/community/components/share-review-button";
import { naturalWallFor } from "@/features/library/wall";
import { cn } from "@/lib/utils";
import { recommendationPath, type OwnPublication, type PublicRecommendation } from "../types";
import { useOwnPosts } from "./own-post-menu";
import { RecommendationCard } from "./recommendation-card";

type Filter = "all" | "published" | "unpublished";

/**
 * Someone's own posts: view, edit, take back, share again or delete. None of
 * these takes anything away from their library.
 */
export function ManageRecommendations({
  publications,
  author,
}: {
  publications: OwnPublication[];
  author: PublicRecommendation["author"];
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const { entries, dialogs } = useOwnPosts({
    featured: publications.filter((p) => p.featuredPosition !== null).length,
  });

  const counts = {
    all: publications.length,
    published: publications.filter((p) => p.status === "published").length,
    unpublished: publications.filter((p) => p.status === "unpublished").length,
  };
  const shown = publications.filter((p) => filter === "all" || p.status === filter);
  const wall = naturalWallFor(shown.map(({ type }) => type));

  if (!publications.length) {
    return (
      <EmptyState
        icon={Globe}
        title="You haven't shared anything yet"
        description="Say what you think of something you've watched, read, played, visited or cooked. Only what you choose to share becomes public."
        action={
          <>
            <ShareReviewButton variant="primary" />
            <Link href="/library" className={buttonClasses({ variant: "secondary" })}>
              Go to My Library
            </Link>
          </>
        }
      />
    );
  }

  return (
    <>
      <SegmentedControl
        className="mt-5 mb-6"
        label="Show"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: `All (${counts.all})` },
          { value: "published", label: `Shared (${counts.published})` },
          { value: "unpublished", label: `Not shared (${counts.unpublished})` },
        ]}
      />

      {shown.length ? (
        <CardGrid layout={wall} heading="Your posts">
          {shown.map((publication) => (
            <RecommendationCard
              key={publication.id}
              recommendation={{ ...publication, author }}
              wall={wall}
              href={
                publication.status === "published" ? recommendationPath(publication.id) : undefined
              }
              badge={
                publication.status === "unpublished" ? (
                  <Badge tone="overlay">
                    <EyeOff aria-hidden />
                    Not shared
                  </Badge>
                ) : publication.featuredPosition !== null ? (
                  <Badge tone="overlay">
                    <LayoutGrid aria-hidden />
                    Taste Board
                  </Badge>
                ) : null
              }
              actions={
                <DropdownMenu
                  label={`Options for ${publication.title}`}
                  items={entries(publication)}
                  renderTrigger={(props) => (
                    <button
                      {...props}
                      type="button"
                      aria-label={`Options for ${publication.title}`}
                      className={cn(iconButtonClasses({ variant: "ghost", size: "sm" }), "-mr-1.5")}
                    >
                      <Ellipsis aria-hidden />
                    </button>
                  )}
                />
              }
            />
          ))}
        </CardGrid>
      ) : (
        <p className="mt-10 text-center text-sm text-ink-muted">Nothing here.</p>
      )}

      {dialogs}
    </>
  );
}
