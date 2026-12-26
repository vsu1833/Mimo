"use client";

import { CardGrid } from "@/components/ui/card-grid";
import { EngagementBar } from "@/features/engagement/components/engagement-bar";
import { naturalWallFor, type Wall } from "@/features/library/wall";
import { recommendationPath, type PublicRecommendation } from "../types";
import { RecommendationCard } from "./recommendation-card";

/** Which recommendations the viewer likes, and whether they're signed in. */
export interface Engagement {
  likedIds: string[];
  signedIn: boolean;
}

/** One recommendation with Like and its comments beside whoever shared it. */
export function RecommendationTile({
  recommendation: rec,
  engagement,
  showAuthor,
  wall,
  priority,
  className,
}: {
  recommendation: PublicRecommendation;
  engagement?: Engagement;
  showAuthor?: boolean;
  /** The kind of cards it stands among. */
  wall?: Wall;
  priority?: boolean;
  className?: string;
}) {
  return (
    <RecommendationCard
      recommendation={rec}
      href={recommendationPath(rec.id)}
      showAuthor={showAuthor}
      wall={wall}
      priority={priority}
      className={className}
      footer={
        engagement ? (
          <EngagementBar
            id={rec.id}
            title={rec.title}
            likes={rec.likes}
            comments={rec.comments}
            liked={engagement.likedIds.includes(rec.id)}
            signedIn={engagement.signedIn}
            quiet
            className={showAuthor ? undefined : "-ml-2"}
          />
        ) : null
      }
    />
  );
}

/** Published recommendations on a wall, like the library. */
export function RecommendationGrid({
  recommendations,
  showAuthor,
  engagement,
  className,
}: {
  recommendations: PublicRecommendation[];
  showAuthor?: boolean;
  engagement?: Engagement;
  className?: string;
}) {
  const wall = naturalWallFor(recommendations.map(({ type }) => type));
  return (
    <CardGrid layout={wall} className={className}>
      {recommendations.map((rec, index) => (
        <RecommendationTile
          key={rec.id}
          recommendation={rec}
          showAuthor={showAuthor}
          engagement={engagement}
          wall={wall}
          priority={index < 6}
        />
      ))}
    </CardGrid>
  );
}
