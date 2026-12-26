import type { Route } from "next";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { CardGrid } from "@/components/ui/card-grid";
import { Skeleton } from "@/components/ui/skeleton";
import { EXPLORE_PATH } from "@/features/auth/routes";
import { attempt } from "@/features/discovery/attempt";
import { exploreHref } from "@/features/discovery/filters";
import { readPeople } from "@/features/discovery/reads";
import { FollowButton } from "@/features/social/components/follow-button";
import { PersonCard, sharedInterests } from "@/features/social/components/user-card";
import { profilePath } from "@/features/social/people";
import { pluralize } from "@/lib/format";

const ALL_PEOPLE = exploreHref(EXPLORE_PATH, { view: "people" }) as Route;

/** Real people worth following: close to the reader's interests first, and none they follow. */
async function suggested(count: number) {
  const page = await attempt("people to follow", () =>
    readPeople({ sort: "suggested", limit: 12 }),
  );
  return (page?.people ?? []).filter((person) => !person.isFollowing).slice(0, count);
}

/** A few of them beside the posts. */
export async function PeopleToFollow() {
  const people = await suggested(5);
  if (!people.length) return null;
  return (
    <section aria-labelledby="people-to-follow">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="people-to-follow" className="text-sm">
          People to follow
        </h2>
        <Link
          href={ALL_PEOPLE}
          className="text-[0.8125rem] text-ink-muted underline-offset-4 hover:text-ink hover:underline"
        >
          See all
        </Link>
      </div>
      <ul className="mt-2.5 grid gap-1">
        {people.map((person) => (
          <li key={person.id} className="flex items-center gap-2.5 py-1">
            <Link href={profilePath(person.username) as Route} tabIndex={-1} aria-hidden>
              <Avatar name={person.displayName} src={person.avatarUrl} size="sm" />
            </Link>
            <div className="min-w-0 flex-1">
              <Link
                href={profilePath(person.username) as Route}
                className="block truncate text-[0.8125rem] leading-snug font-medium text-ink underline-offset-4 hover:underline"
              >
                {person.displayName}
              </Link>
              <p className="truncate text-xs text-ink-muted">
                {sharedInterests(person.sharedInterests, 2) ??
                  (person.recommendations
                    ? pluralize(person.recommendations, "post")
                    : `@${person.username}`)}
              </p>
            </div>
            <FollowButton
              quiet
              profileId={person.id}
              name={person.displayName}
              following={false}
              className="-mr-2"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PeopleToFollowSkeleton() {
  return (
    <div aria-hidden className="grid gap-3.5">
      <Skeleton className="h-3.5 w-28" />
      {[24, 20, 28].map((width) => (
        <div key={width} className="flex items-center gap-2.5">
          <Skeleton className="size-8 rounded-full" />
          <Skeleton className="h-3" style={{ width: `${width * 0.25}rem` }} />
        </div>
      ))}
    </div>
  );
}

/** More of them, with what they've shared, for someone who follows nobody yet. */
export async function PeopleToStartWith({ viewerId }: { viewerId: string }) {
  const people = await suggested(6);
  if (!people.length) return null;
  return (
    <CardGrid layout="people">
      {people.map((person) => (
        <PersonCard key={person.id} person={person} viewerId={viewerId} />
      ))}
    </CardGrid>
  );
}
