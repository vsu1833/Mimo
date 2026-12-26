"use client";

import { RecommendationTile } from "@/features/publishing/components/recommendation-grid";
import type { PublicRecommendation } from "@/features/publishing/types";
import { defaultListParams } from "@/features/library/query";
import type { LibraryItem } from "@/features/library/types";
import { useLibraryItems } from "@/features/library/use-library-items";
import { LibraryGrid } from "./library-grid";

/** Whatever leaves the shelf (archived, in Trash) leaves this wall too. */
const SCOPE = { state: "active" } as const;

/** Someone's own saves, and what others shared, on one wall. */
export function AlikeWall({
  items: saves,
  posts,
  likedIds,
}: {
  items: LibraryItem[];
  posts: PublicRecommendation[];
  likedIds: string[];
}) {
  const { items, handlers } = useLibraryItems(saves, SCOPE, defaultListParams);
  return (
    <section aria-labelledby="alike" className="mt-8 animate-fade-in">
      <h2 id="alike" className="sr-only">
        More to look at
      </h2>
      <LibraryGrid
        items={items}
        handlers={handlers}
        layout="masonry"
        more={posts.map((post) => (
          <RecommendationTile
            key={`post:${post.id}`}
            recommendation={post}
            engagement={{ likedIds, signedIn: true }}
            showAuthor
            wall="masonry"
          />
        ))}
      />
    </section>
  );
}
