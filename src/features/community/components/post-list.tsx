"use client";

import { ArrowUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { callAction } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { getJson } from "@/lib/own-api";
import { loadNewer, loadPosts, type PostList as Which } from "../actions";
import type { PostPage, PostsContext } from "../types";
import { PostCard } from "./post-card";

/** How often to look for new posts while the page is in front of someone. */
const CHECK_EVERY_MS = 60_000;

const together = (first: PostsContext, second: PostsContext): PostsContext => ({
  likedIds: [...new Set([...first.likedIds, ...second.likedIds])],
  copies: { ...first.copies, ...second.copies },
  authors: { ...first.authors, ...second.authors },
});

/**
 * Posts one below the other. "Load more" goes on where the last one ended.
 * Following also looks for new posts while it's open and offers to show them,
 * so nobody has to reload.
 */
export function PostList({
  which,
  initial,
  label,
  end,
}: {
  which: Which;
  initial: PostPage;
  /** What the list is called for someone who can't see the tabs. */
  label: string;
  /** Under the last one, once there's nothing more to load. */
  end: ReactNode;
}) {
  const toast = useToast();
  const [page, setPage] = useState(initial);
  const [fresh, setFresh] = useState(0);
  const [loading, startLoading] = useTransition();
  const [showing, startShowing] = useTransition();
  const topRef = useRef<HTMLDivElement>(null);
  const { posts, next } = page;
  const following = which.list === "following";
  const newest = following ? (posts[0]?.publishedAt ?? null) : null;

  // The page was read again (someone was just blocked, say): start over.
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setPage(initial);
    setFresh(0);
  }

  const check = useCallback(async () => {
    if (!newest || document.visibilityState !== "visible") return;
    // Being offline is no reason to interrupt; the next check may get through.
    const found = await getJson<{ count: number }>(
      `/api/community/newer?since=${encodeURIComponent(newest)}`,
    ).catch(() => null);
    if (found) setFresh(found.count);
  }, [newest]);

  useEffect(() => {
    if (!following) return;
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [following, check]);

  const more = () =>
    startLoading(async () => {
      const result = await callAction(() => loadPosts(which, next));
      if (!result.ok) {
        toast({ title: "Couldn't load more", description: result.error, tone: "error" });
        return;
      }
      setPage((current) => {
        const seen = new Set(current.posts.map(({ id }) => id));
        return {
          ...together(current, result),
          posts: [...current.posts, ...result.posts.filter(({ id }) => !seen.has(id))],
          next: result.next,
          at: current.at,
        };
      });
    });

  const showNew = () =>
    startShowing(async () => {
      if (!newest) return;
      const result = await callAction(() => loadNewer(newest));
      if (!result.ok) {
        toast({ title: "Couldn't load new posts", description: result.error, tone: "error" });
        return;
      }
      setPage((current) => {
        // One that was shared again moves up from where it was.
        const moved = new Set(result.posts.map(({ id }) => id));
        return {
          ...together(current, result),
          // More than fit at once: go on from these, or the rest would be skipped.
          posts: result.next
            ? result.posts
            : [...result.posts, ...current.posts.filter(({ id }) => !moved.has(id))],
          next: result.next ?? current.next,
          at: result.at,
        };
      });
      setFresh(0);
      topRef.current?.scrollIntoView({ block: "start" });
    });

  return (
    <div ref={topRef} className="scroll-mt-24">
      {fresh > 0 ? (
        <div className="sticky top-3 z-20 mb-4 flex justify-center md:top-20">
          <Button size="sm" onClick={showNew} disabled={showing} className="shadow-2">
            <ArrowUp aria-hidden />
            {showing ? "Loading…" : `Show ${pluralize(fresh, "new post")}`}
          </Button>
        </div>
      ) : null}

      <ol className="grid gap-4 sm:gap-5" aria-label={label}>
        {posts.map((post, index) => (
          <li key={post.id} className="min-w-0">
            <PostCard
              post={post}
              now={page.at}
              liked={page.likedIds.includes(post.id)}
              copy={page.copies[post.id]}
              author={page.authors[post.author.username]}
              priority={index < 2}
            />
          </li>
        ))}
      </ol>

      <div className="mt-8 text-center text-sm text-ink-muted">
        {next ? (
          <Button variant="secondary" onClick={more} disabled={loading}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        ) : (
          end
        )}
      </div>
    </div>
  );
}
