import { LayoutGrid, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs } from "@/components/ui/tabs";
import { siteConfig } from "@/config/site";
import { ProfileGuides } from "@/features/guides/components/profile-guides";
import { ProfileMaps } from "@/features/maps/components/profile-maps";
import { ProfileHeader, ProfileHeaderSkeleton } from "@/features/profile/components/profile-header";
import { BlockedProfile } from "@/features/safety/components/blocked-people";
import { SafetyMenu } from "@/features/safety/components/safety-menu";
import { listBlocked } from "@/features/safety/data";
import { FollowButton } from "@/features/social/components/follow-button";
import { ProfileRecommendations } from "@/features/social/components/profile-recommendations";
import { ProfileStats } from "@/features/social/components/profile-stats";
import { ShareProfileButton } from "@/features/social/components/share-profile-button";
import { TasteBoard } from "@/features/social/components/taste-board";
import { FollowsYou } from "@/features/social/components/user-card";
import { connectionsPath, profilePath } from "@/features/social/people";
import { readPublicProfile } from "@/features/social/profile-reads";

function usernameFrom(value: string) {
  return decodeURIComponent(value).toLowerCase();
}

export async function generateMetadata({ params }: PageProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  const profile = (await readPublicProfile(usernameFrom(username)))?.profile;
  if (!profile) return { title: "Profile not found", robots: { index: false } };
  const title = `${profile.displayName} (@${profile.username})`;
  const description = profile.bio ?? `${profile.displayName}'s profile on ${siteConfig.name}.`;
  return {
    title,
    description,
    alternates: { canonical: profilePath(profile.username) },
    openGraph: {
      type: "profile",
      url: profilePath(profile.username),
      title,
      description,
      siteName: siteConfig.name,
      username: profile.username,
      images: profile.avatarUrl
        ? [{ url: profile.avatarUrl, alt: profile.displayName }]
        : undefined,
    },
    twitter: { card: "summary", title, description },
  };
}

/**
 * Public profile: visible to anyone, signed in or not. Shows only public
 * profile fields, real counts, the Taste Board the owner chose, their posts,
 * and their public collections and maps. Nothing private from anyone's library.
 */
export default function PublicProfilePage({ params }: PageProps<"/u/[username]">) {
  return (
    <PageContainer>
      <Arriving fallback={<ProfileHeaderSkeleton />}>
        <PublicProfile params={params} />
      </Arriving>
    </PageContainer>
  );
}

async function PublicProfile({ params }: Pick<PageProps<"/u/[username]">, "params">) {
  const username = usernameFrom((await params).username);
  const shown = await readPublicProfile(username);
  if (!shown) {
    // Someone the viewer blocked. (The other way round looks like any missing profile.)
    const [blocked] = await listBlocked(username);
    if (blocked) return <BlockedProfile person={blocked} />;
    notFound();
  }

  const { profile, counts, status, signedIn, isOwner, board } = shown;
  const recommendations = shown.page.recommendations;
  // Opens on the first tab with something in it.
  const opens = board.length
    ? "taste"
    : recommendations.length
      ? "recommendations"
      : shown.guideCount
        ? "collections"
        : shown.mapCount
          ? "maps"
          : "taste";

  return (
    <>
      {isOwner ? (
        <p className="mb-5 text-[0.8125rem] text-ink-muted">
          This is how everyone sees your profile.
        </p>
      ) : null}
      <ProfileHeader
        profile={profile}
        note={status?.followsYou ? <FollowsYou /> : null}
        actions={
          isOwner ? (
            <>
              <Link href="/profile/edit" className={buttonClasses({ variant: "secondary" })}>
                Edit profile
              </Link>
              <ShareProfileButton username={profile.username} />
            </>
          ) : (
            <>
              <FollowButton
                profileId={profile.id}
                name={profile.displayName}
                following={status?.isFollowing ?? false}
                followers={counts.followers}
                signedIn={signedIn}
                prominent
              />
              <ShareProfileButton username={profile.username} iconOnly />
              <SafetyMenu
                target={{ type: "profile", id: profile.id, name: profile.displayName }}
                person={profile}
                signedIn={signedIn}
                variant="secondary"
              />
            </>
          )
        }
        stats={
          <ProfileStats
            profileId={profile.id}
            counts={counts}
            followersHref={connectionsPath(profile.username, "followers")}
            followingHref={connectionsPath(profile.username, "following")}
          />
        }
      />

      <Tabs
        className="mt-8"
        label="Profile sections"
        defaultValue={opens}
        items={[
          {
            value: "taste",
            label: "Taste Board",
            content: board.length ? (
              <TasteBoard items={board} />
            ) : (
              <EmptyState
                icon={LayoutGrid}
                title="No Taste Board yet"
                description={
                  isOwner
                    ? "Feature your favourite posts from your own profile page."
                    : `@${profile.username} hasn't featured anything yet.`
                }
              />
            ),
          },
          {
            value: "recommendations",
            label: "Posts",
            count: counts.recommendations,
            content: recommendations.length ? (
              <ProfileRecommendations
                username={profile.username}
                types={shown.types}
                initial={recommendations}
                hasMore={shown.page.hasMore}
                likedIds={shown.likedIds}
                signedIn={signedIn}
              />
            ) : (
              <EmptyState
                icon={Sparkles}
                title="Nothing shared yet"
                description={`What @${profile.username} shares will appear here.`}
              />
            ),
          },
          {
            value: "collections",
            label: "Collections",
            count: shown.guideCount,
            content: <ProfileGuides username={profile.username} page={shown.guides} />,
          },
          {
            value: "maps",
            label: "Maps",
            count: shown.mapCount,
            content: <ProfileMaps username={profile.username} page={shown.maps} />,
          },
        ]}
      />
    </>
  );
}
