import { LayoutGrid, Library, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs } from "@/components/ui/tabs";
import { ProfileGuides } from "@/features/guides/components/profile-guides";
import { ProfileMaps } from "@/features/maps/components/profile-maps";
import { ProfileHeader, ProfileHeaderSkeleton } from "@/features/profile/components/profile-header";
import { OwnerBar } from "@/features/social/components/owner-bar";
import { ProfileRecommendations } from "@/features/social/components/profile-recommendations";
import { ProfileStats } from "@/features/social/components/profile-stats";
import { TasteBoard } from "@/features/social/components/taste-board";
import { TasteBoardEditor } from "@/features/social/components/taste-board-editor";
import { connectionsPath } from "@/features/social/people";
import { readOwnProfile } from "@/features/social/profile-reads";
import { ProfileActions } from "./profile-actions";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <PageContainer>
      <Arriving fallback={<ProfileHeaderSkeleton />}>
        <OwnProfile />
      </Arriving>
    </PageContainer>
  );
}

/**
 * The signed-in user's profile. The Taste Board, Recommendations, Collections and Maps show
 * exactly what visitors see on the public profile, plus ways to manage them.
 */
async function OwnProfile() {
  const { viewer, counts, board, boardIds, options, ...shown } = await readOwnProfile();
  const recommendations = shown.page.recommendations;
  const total = shown.types.reduce((sum, entry) => sum + entry.total, 0);
  const editor = <TasteBoardEditor options={options} boardIds={boardIds} />;

  return (
    <>
      <ProfileHeader
        profile={viewer}
        actions={<ProfileActions username={viewer.username} />}
        stats={
          <ProfileStats
            profileId={viewer.id}
            counts={counts}
            followersHref={connectionsPath(null, "followers")}
            followingHref={connectionsPath(null, "following")}
            recommendationsHref="/community/yours"
          />
        }
      />

      <Tabs
        className="mt-8"
        label="Profile sections"
        defaultValue={board.length || !recommendations.length ? "taste" : "recommendations"}
        items={[
          {
            value: "taste",
            label: "Taste Board",
            content: board.length ? (
              <>
                <OwnerBar action={editor}>What people see first on your profile.</OwnerBar>
                <TasteBoard items={board} />
              </>
            ) : (
              <EmptyState
                icon={LayoutGrid}
                title="Build your Taste Board"
                description={
                  options.length
                    ? "Pick the posts that say the most about you: a favourite restaurant, film, book or quote. They come first on your profile."
                    : "Your favourite posts come first on your profile. Share something from your library, then feature it here."
                }
                action={
                  options.length ? (
                    editor
                  ) : (
                    <Link href="/library" className={buttonClasses({ variant: "secondary" })}>
                      <Library aria-hidden />
                      Go to your library
                    </Link>
                  )
                }
              />
            ),
          },
          {
            value: "recommendations",
            label: "Posts",
            count: total,
            content: recommendations.length ? (
              <ProfileRecommendations
                username={viewer.username}
                types={shown.types}
                initial={recommendations}
                hasMore={shown.page.hasMore}
                likedIds={shown.likedIds}
                signedIn
                action={
                  <Link
                    href="/community/yours"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    Manage
                  </Link>
                }
              />
            ) : (
              <EmptyState
                icon={Sparkles}
                title="Share what you love"
                description="Open anything in your library and choose Share. Nothing you save is public until you say so."
              />
            ),
          },
          {
            value: "collections",
            label: "Collections",
            count: shown.guideCount,
            content: <ProfileGuides own username={viewer.username} page={shown.guides} />,
          },
          {
            value: "maps",
            label: "Maps",
            count: shown.mapCount,
            content: <ProfileMaps own username={viewer.username} page={shown.maps} />,
          },
        ]}
      />
    </>
  );
}
