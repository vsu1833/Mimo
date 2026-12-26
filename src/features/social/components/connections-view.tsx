import { Compass, SearchX, Users } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { BackLink, PageBar, PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { TabLinks } from "@/components/ui/tab-links";
import type { Profile } from "@/features/profile/types";
import {
  connectionsPath,
  normalizePeopleQuery,
  profilePath,
  type ConnectionDirection,
} from "../people";
import { readConnections } from "../profile-reads";
import { FollowButton, LiveFollowerCount } from "./follow-button";
import { PeopleList } from "./people-list";
import { PeopleSearch } from "./people-search";
import { ShareProfileButton } from "./share-profile-button";
import { PersonCardSkeleton } from "./user-card";

/** With fewer people than this, looking is quicker than searching. */
const SEARCH_FROM = 8;

/** `?q=` from a page's search params, cleaned. */
export function queryFrom(searchParams: Record<string, string | string[] | undefined>) {
  const value = searchParams.q;
  return normalizePeopleQuery(Array.isArray(value) ? value[0] : value);
}

/**
 * Followers or following of a profile: a switch between the two, a search
 * box and the list itself. `own` is the signed-in user's own lists (under
 * /profile); otherwise the public lists under /u/[username].
 */
export async function ConnectionsView({
  profile,
  direction,
  query,
  own,
}: {
  profile: Profile;
  direction: ConnectionDirection;
  query: string;
  own: boolean;
}) {
  const { id, username } = profile;
  const { viewerId, counts, page, status } = await readConnections(
    { id, username },
    direction,
    query,
  );
  const isOwner = viewerId === profile.id;
  const base = own ? null : profile.username;

  return (
    <>
      <PageBar
        back={
          <BackLink href={(own ? "/profile" : profilePath(profile.username)) as Route}>
            {own ? "Profile" : profile.displayName}
          </BackLink>
        }
      />
      <PageHeader
        className="mt-1"
        title={own ? "Your connections" : `${profile.displayName}'s connections`}
        actions={
          isOwner ? null : (
            <FollowButton
              profileId={profile.id}
              name={profile.displayName}
              following={status?.isFollowing ?? false}
              followers={counts.followers}
              signedIn={Boolean(viewerId)}
              prominent
            />
          )
        }
      />
      <TabLinks
        className="mt-4"
        label={own ? "Your connections" : `${profile.displayName}'s connections`}
        items={[
          {
            href: connectionsPath(base, "followers"),
            label: "Followers",
            active: direction === "followers",
            count: <LiveFollowerCount profileId={profile.id} followers={counts.followers} />,
          },
          {
            href: connectionsPath(base, "following"),
            label: "Following",
            active: direction === "following",
            count: counts.following,
          },
        ]}
      />

      {query || counts[direction] >= SEARCH_FROM ? (
        <PeopleSearch
          query={query}
          label={
            direction === "followers"
              ? `Search ${isOwner ? "your" : `@${profile.username}'s`} followers`
              : `Search people ${isOwner ? "you follow" : `@${profile.username} follows`}`
          }
          placeholder="Search by name or @username"
          className="mt-5 max-w-md"
        />
      ) : null}

      <div className="mt-5">
        <h2 className="sr-only">{direction === "followers" ? "Followers" : "Following"}</h2>
        <PeopleList
          source={{ kind: "connections", username: profile.username, direction, query }}
          initial={page.people}
          hasMore={page.hasMore}
          viewerId={viewerId}
          label={direction === "followers" ? "Followers" : "Following"}
          empty={
            <Nobody
              query={query}
              direction={direction}
              isOwner={isOwner}
              username={profile.username}
            />
          }
        />
      </div>
    </>
  );
}

function Nobody({
  query,
  direction,
  isOwner,
  username,
}: {
  query: string;
  direction: ConnectionDirection;
  isOwner: boolean;
  username: string;
}) {
  if (query) {
    return (
      <EmptyState
        icon={SearchX}
        title={`No one matches “${query}”`}
        description="Try another name or @username."
      />
    );
  }
  if (direction === "followers") {
    return (
      <EmptyState
        icon={Users}
        title="No followers yet"
        description={
          isOwner
            ? "People who follow you show up here. Sharing your profile is a good start."
            : `Nobody follows @${username} yet.`
        }
        action={isOwner ? <ShareProfileButton username={username} /> : undefined}
      />
    );
  }
  return (
    <EmptyState
      icon={Compass}
      title="Not following anyone yet"
      description={
        isOwner
          ? "Find people who love what you love in Explore."
          : `@${username} isn't following anyone yet.`
      }
      action={
        isOwner ? (
          <Link href="/explore?view=people" className={buttonClasses({ variant: "secondary" })}>
            Find people
          </Link>
        ) : undefined
      }
    />
  );
}

export function ConnectionsSkeleton() {
  return (
    <div role="status" aria-label="Loading people">
      <Skeleton className="mt-2 h-4 w-20" />
      <Skeleton className="mt-4 h-8 w-64 max-w-full" />
      <Skeleton className="mt-5 h-9 w-56" />
      <CardGrid layout="rows" className="mt-6">
        {Array.from({ length: 4 }, (_, index) => (
          <PersonCardSkeleton key={index} variant="row" />
        ))}
      </CardGrid>
    </div>
  );
}
