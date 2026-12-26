import { Folder } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { PanelGroup, panelLink } from "@/components/layout/panel";
import { CardGrid } from "@/components/ui/card-grid";
import { guidePath } from "@/features/guides/types";
import { RecommendationTile } from "@/features/publishing/components/recommendation-grid";
import type { PublicRecommendation } from "@/features/publishing/types";
import { pluralize } from "@/lib/format";
import { attempt } from "../attempt";
import { readRelated } from "../reads";

/**
 * More to discover around a post. It's extra to its page, so what can't be
 * loaded is simply left out.
 */

/** Under it, on one wall: similar posts by other people, and more by the same person. */
export async function RelatedToRecommendation({
  recommendation: rec,
  signedIn,
}: {
  recommendation: PublicRecommendation;
  signedIn: boolean;
}) {
  const related = await attempt("related recommendations", () => readRelated(rec.id));
  const posts = related ? [...related.similar, ...related.fromAuthor] : [];
  if (!related || !posts.length) return null;
  const { likedIds } = related;
  return (
    <section aria-labelledby="alike" className="mt-8 animate-fade-in">
      <h2 id="alike" className="sr-only">
        More like this
      </h2>
      <CardGrid layout="masonry">
        {posts.map((post) => (
          <RecommendationTile
            key={post.id}
            recommendation={post}
            engagement={{ likedIds, signedIn }}
            showAuthor
            wall="masonry"
          />
        ))}
      </CardGrid>
    </section>
  );
}

/** In its panel: the public collections it's in, whoever made them. */
export async function InPublicCollections({ id }: { id: string }) {
  const related = await attempt("collections with a post", () => readRelated(id));
  if (!related?.collections.length) return null;
  return (
    <PanelGroup id="in-collections" label="In collections">
      <ul className="flex flex-wrap gap-2">
        {related.collections.map(({ id: key, slug, title, author, count }) => (
          <li key={key} className="max-w-full min-w-0">
            <Link
              href={guidePath(slug) as Route}
              title={`By ${author.displayName}, ${pluralize(count, "item")}`}
              className={panelLink}
            >
              <Folder className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </PanelGroup>
  );
}
