import { connection } from "next/server";
import { attempt } from "@/features/discovery/attempt";
import { NO_FILTERS } from "@/features/discovery/filters";
import { readRecommendations } from "@/features/discovery/reads";
import { listAlike } from "@/features/library/data";
import type { LibraryItem } from "@/features/library/types";
import { AlikeWall } from "./alike-wall";

const POSTS_MAX = 18;

/**
 * The wall under something saved: what else of theirs goes with it, and what
 * others shared of the same kind. It comes after the page and only once
 * someone is on it; if it can't be read, the page is whole without it.
 */
export async function MoreLikeThis({ item }: { item: LibraryItem }) {
  await connection();
  const [saves, shared] = await Promise.all([
    attempt("saves like this", () => listAlike(item)),
    attempt("posts like this", () =>
      readRecommendations("popular", { ...NO_FILTERS, types: [item.type] }, { limit: POSTS_MAX }),
    ),
  ]);
  // What's said about this very thing is in the panel already, and one post
  // about each of the others is enough.
  const seen = new Set([item.title.toLowerCase()]);
  const posts = (shared?.recommendations ?? []).filter(({ title }) => {
    const name = title.toLowerCase();
    return !seen.has(name) && Boolean(seen.add(name));
  });
  if (!saves?.length && !posts.length) return null;
  return <AlikeWall items={saves ?? []} posts={posts} likedIds={shared?.likedIds ?? []} />;
}
