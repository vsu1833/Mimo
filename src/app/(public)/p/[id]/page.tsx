import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, PageContainer } from "@/components/layout/page-header";
import { panelLabel } from "@/components/layout/panel";
import { Arriving } from "@/components/ui/arriving";
import { Skeleton } from "@/components/ui/skeleton";
import { siteConfig } from "@/config/site";
import { PUBLIC_EXPLORE_PATH } from "@/features/auth/routes";
import { KeepButton } from "@/features/community/components/keep-button";
import { OthersSay } from "@/features/community/components/others-say";
import { COMMUNITY_PATH } from "@/features/community/paths";
import { DetailSkeleton } from "@/features/library/components/tracker-page";
import { isLibraryType, itemTypeMeta } from "@/features/library/item-types";
import { OwnPostMenu } from "@/features/publishing/components/own-post-menu";
import { RecommendationView } from "@/features/publishing/components/recommendation-view";
import { PublicLocation } from "@/features/publishing/components/public-location";
import { readRecommendation } from "@/features/publishing/reads";
import {
  InPublicCollections,
  RelatedToRecommendation,
} from "@/features/discovery/components/related";
import {
  CommentsSection,
  type CommentViewer,
} from "@/features/engagement/components/comments-section";
import { EngagementBar } from "@/features/engagement/components/engagement-bar";
import { readComments } from "@/features/engagement/reads";
import { SafetyMenu } from "@/features/safety/components/safety-menu";
import { FollowButton } from "@/features/social/components/follow-button";
import { recommendationPath, type PublicRecommendation } from "@/features/publishing/types";

function summary(text: string | null, fallback: string) {
  const value = (text ?? "").replace(/\s+/g, " ").trim();
  if (!value) return fallback;
  return value.length > 200 ? `${value.slice(0, 197).trimEnd()}…` : value;
}

export async function generateMetadata({ params }: PageProps<"/p/[id]">): Promise<Metadata> {
  const { id } = await params;
  const rec = (await readRecommendation(id))?.recommendation;
  if (!rec) return { title: "Post not found", robots: { index: false } };

  const kind = itemTypeMeta[rec.type].label.toLowerCase();
  const by = rec.caption || rec.rating ? "reviewed" : "shared";
  const title = `${rec.title}, ${by} by ${rec.author.displayName}`;
  const description = summary(
    rec.caption ?? rec.description,
    `A ${kind} ${by} by ${rec.author.displayName} (@${rec.author.username}) on ${siteConfig.name}.`,
  );
  const images = rec.cover
    ? [
        {
          url: rec.cover.src,
          ...(rec.cover.width && rec.cover.height
            ? { width: rec.cover.width, height: rec.cover.height }
            : {}),
          alt: rec.title,
        },
      ]
    : undefined;

  return {
    title,
    description,
    alternates: { canonical: recommendationPath(rec.id) },
    openGraph: {
      type: "article",
      url: recommendationPath(rec.id),
      title,
      description,
      siteName: siteConfig.name,
      publishedTime: rec.publishedAt ?? undefined,
      images,
    },
    twitter: {
      card: rec.cover ? "summary_large_image" : "summary",
      title,
      description,
      images: images?.map((image) => image.url),
    },
  };
}

/** A post: anyone can open it, signed in or not. */
export default function RecommendationPage({ params }: PageProps<"/p/[id]">) {
  return (
    <PageContainer>
      <Arriving fallback={<DetailSkeleton back={null} />}>
        <Recommendation params={params} />
      </Arriving>
    </PageContainer>
  );
}

async function Recommendation({ params }: Pick<PageProps<"/p/[id]">, "params">) {
  const { id } = await params;
  // Asked for along with the post, and waited for (or failed) where it's shown.
  const talk = readComments(id);
  talk.catch(() => {});
  const read = await readRecommendation(id);
  if (!read) notFound();
  const { recommendation: rec, viewer, isOwner } = read;
  const signedIn = Boolean(viewer);
  return (
    <>
      <RecommendationView
        recommendation={rec}
        back={
          signedIn ? (
            <BackLink href={COMMUNITY_PATH}>Community</BackLink>
          ) : (
            <BackLink href={PUBLIC_EXPLORE_PATH}>Explore</BackLink>
          )
        }
        keep={
          isOwner ? undefined : (
            <KeepButton
              post={rec}
              copy={read.copy}
              asOf={read.at}
              signedIn={signedIn}
              size="md"
              // For something that's elsewhere, opening it comes first.
              variant={isLibraryType(rec.type) || !rec.sourceUrl ? "primary" : "secondary"}
            />
          )
        }
        location={
          rec.type === "place" ? (
            <PublicLocation recommendation={rec} location={read.location} isOwner={isOwner} />
          ) : undefined
        }
        engagement={
          <EngagementBar
            id={rec.id}
            title={rec.title}
            likes={rec.likes}
            comments={rec.comments}
            liked={read.liked}
            signedIn={signedIn}
            size="md"
          />
        }
        menu={
          read.own ? (
            <OwnPostMenu {...read.own} />
          ) : isOwner ? undefined : (
            <SafetyMenu
              target={{ type: "recommendation", id: rec.id, name: rec.title }}
              person={rec.author}
              signedIn={signedIn}
              afterBlock="profile"
            />
          )
        }
        comments={
          <Arriving fallback={<CommentsSkeleton />}>
            <Comments recommendation={rec} talk={talk} viewer={viewer} isOwner={isOwner} />
          </Arriving>
        }
        follow={
          isOwner || !read.authorId ? undefined : (
            <FollowButton
              profileId={read.authorId}
              name={rec.author.displayName}
              following={read.following}
              signedIn={signedIn}
            />
          )
        }
        collections={
          <Suspense fallback={null}>
            <InPublicCollections id={rec.id} />
          </Suspense>
        }
        others={
          <Suspense fallback={null}>
            <OthersSay
              subject={{
                type: rec.type,
                title: rec.title,
                details: rec.details,
                url: rec.sourceUrl,
              }}
              except={rec.id}
            />
          </Suspense>
        }
      />
      <Suspense fallback={null}>
        <RelatedToRecommendation recommendation={rec} signedIn={signedIn} />
      </Suspense>
    </>
  );
}

async function Comments({
  recommendation: { id, title, comments: count },
  talk,
  viewer,
  isOwner,
}: {
  recommendation: PublicRecommendation;
  talk: ReturnType<typeof readComments>;
  viewer: CommentViewer | null;
  isOwner: boolean;
}) {
  const page = await talk;
  return (
    <CommentsSection
      publicationId={id}
      title={title}
      initial={page}
      count={Math.max(count, page.comments.length)}
      isOwner={isOwner}
      viewer={
        viewer
          ? {
              username: viewer.username,
              displayName: viewer.displayName,
              avatarUrl: viewer.avatarUrl,
              onboarded: viewer.onboarded,
            }
          : null
      }
    />
  );
}

function CommentsSkeleton() {
  return (
    <div>
      <h2 className={panelLabel}>Comments</h2>
      <Skeleton className="mt-3.5 h-10 w-full" />
    </div>
  );
}
