import { Compass, MessagesSquare, Users } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Arriving } from "@/components/ui/arriving";
import { buttonClasses, textLinkClasses } from "@/components/ui/button";
import { ChipLink } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollRow } from "@/components/ui/scroll-row";
import { Skeleton } from "@/components/ui/skeleton";
import { attempt } from "@/features/discovery/attempt";
import { SectionError } from "@/features/discovery/components/parts";
import { readFacets } from "@/features/discovery/reads";
import { itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { readOwner } from "@/features/profile/reads";
import { COMMUNITY_PATH } from "../paths";
import { readDiscover, readFollowing } from "../reads";
import { PostCardSkeleton } from "./post-card";
import { PostList } from "./post-list";
import { PeopleToFollow, PeopleToFollowSkeleton, PeopleToStartWith } from "./people-to-follow";
import { ShareReviewButton } from "./share-review-button";

/** The posts, and beside them on a wide screen a few people who write them. */
export function CommunityColumns({ children }: { children: ReactNode }) {
  return (
    <div className="mt-5 grid items-start gap-x-12 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="min-w-0">{children}</div>
      <aside aria-label="People to follow" className="sticky top-20 pt-1 max-lg:hidden">
        <Suspense fallback={<PeopleToFollowSkeleton />}>
          <PeopleToFollow />
        </Suspense>
      </aside>
    </div>
  );
}

export function PostsSkeleton() {
  return (
    <div role="status" aria-label="Loading posts" className="grid gap-4 sm:gap-5">
      <PostCardSkeleton />
      <PostCardSkeleton />
    </div>
  );
}

// ----- Discover ----------------------------------------------------------------

const discoverHref = (type: ItemType | null) =>
  type ? { pathname: COMMUNITY_PATH, query: { type } } : COMMUNITY_PATH;

/** What everyone shares, of every kind or of one. */
export function Discover({ type }: { type: ItemType | null }) {
  return (
    <>
      <Suspense fallback={<KindsSkeleton />}>
        <Kinds chosen={type} />
      </Suspense>
      {/* Another kind says that it's loading, rather than showing the last one. */}
      <Arriving key={type ?? "all"} fallback={<PostsSkeleton />}>
        <DiscoverPosts type={type} />
      </Arriving>
    </>
  );
}

/** The kinds of things there are posts about, most first. */
async function Kinds({ chosen }: { chosen: ItemType | null }) {
  const facets = await attempt("kinds of posts", () => readFacets({}));
  // The page works without these.
  if (!facets) return null;
  const kinds = facets.types.map((facet) => facet.type);
  if (chosen && !kinds.includes(chosen)) kinds.push(chosen);
  if (kinds.length < 2) return null;
  return (
    <ScrollRow
      as="nav"
      aria-label="Kinds of posts"
      className="-mx-4 mb-5 gap-2 px-4 sm:mx-0 sm:px-0"
    >
      <ChipLink href={discoverHref(null)} scroll={false} active={!chosen}>
        Everything
      </ChipLink>
      {kinds.map((kind) => (
        <ChipLink key={kind} href={discoverHref(kind)} scroll={false} active={kind === chosen}>
          {itemTypeMeta[kind].plural}
        </ChipLink>
      ))}
    </ScrollRow>
  );
}

function KindsSkeleton() {
  return (
    <div aria-hidden className="mb-5 flex gap-2 overflow-hidden">
      {["w-24", "w-20", "w-20", "w-20", "w-22"].map((width, index) => (
        <Skeleton key={index} className={`h-8 shrink-0 rounded-full ${width}`} />
      ))}
    </div>
  );
}

async function DiscoverPosts({ type }: { type: ItemType | null }) {
  const page = await attempt("Discover", () => readDiscover(type));
  if (!page) return <SectionError what="posts" />;
  if (!page.posts.length) {
    return type ? (
      <EmptyState
        icon={itemTypeMeta[type].icon}
        title={`No posts about ${itemTypeMeta[type].plural.toLowerCase()} yet`}
        description="Nobody else has shared any so far. Yours could be the first."
        action={
          <Link href={COMMUNITY_PATH} className={buttonClasses({ variant: "secondary" })}>
            See everything
          </Link>
        }
      />
    ) : (
      <EmptyState
        icon={MessagesSquare}
        title="It starts with you"
        description="Nobody else has shared anything yet. Review something you've watched, read, played, visited or cooked, and it appears here for everyone."
        action={<ShareReviewButton variant="primary" />}
      />
    );
  }
  return (
    <PostList
      which={{ list: "discover", type }}
      initial={page}
      label={
        type ? `Posts about ${itemTypeMeta[type].plural.toLowerCase()}` : "Posts from everyone"
      }
      end="That's everything for now."
    />
  );
}

// ----- Following ---------------------------------------------------------------

/** What the people someone follows share, newest first. */
export async function Following() {
  const [viewer, read] = await Promise.all([
    readOwner(),
    attempt("posts from people you follow", readFollowing),
  ]);
  if (!read) return <SectionError what="posts" />;
  const { page, following } = read;

  if (!following) {
    return (
      <div className="mt-6">
        <h2 className="text-base">Follow people whose taste you like</h2>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-pretty text-ink-muted">
          What they share appears here, newest first. A few people to start with, or{" "}
          <Link href={COMMUNITY_PATH} className={textLinkClasses}>
            read what everyone shares
          </Link>
          .
        </p>
        <div className="mt-5">
          <PeopleToStartWith viewerId={viewer.id} />
        </div>
      </div>
    );
  }

  const discover = (
    <Link href={COMMUNITY_PATH} className={buttonClasses({ variant: "secondary" })}>
      <Compass aria-hidden />
      Read what everyone shares
    </Link>
  );
  return (
    <CommunityColumns>
      {page.posts.length ? (
        <PostList
          which={{ list: "following" }}
          initial={page}
          label="Posts from people you follow"
          end={
            <>
              That&apos;s everything from the people you follow.{" "}
              <Link href={COMMUNITY_PATH} className={textLinkClasses}>
                See what others share
              </Link>
            </>
          }
        />
      ) : (
        <EmptyState
          icon={Users}
          title="Nothing from them yet"
          description="The people you follow haven't shared anything so far. When they do, you'll find it here."
          action={discover}
        />
      )}
    </CommunityColumns>
  );
}
