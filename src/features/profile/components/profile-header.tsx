import { Link2 } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Photo } from "@/components/ui/photo";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMonthYear } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getInterest } from "../interests";
import { displayUrl, type Profile } from "../types";

/** A picture beside the name and what's known about them, with what can be done at the end. */
const layout =
  "grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-4 sm:gap-x-7 md:grid-cols-[auto_minmax(0,1fr)_auto]";

/**
 * The top of someone's profile. Renders only public fields, so it's safe for
 * both the owner's view and other people's.
 */
export function ProfileHeader({
  profile,
  note,
  actions,
  stats,
}: {
  profile: Profile;
  /** Beside their username, e.g. that they follow the viewer. */
  note?: ReactNode;
  actions?: ReactNode;
  /** Followers, following and recommendation counts. */
  stats?: ReactNode;
}) {
  const links = [profile.website, ...profile.socialLinks].filter((link): link is string =>
    Boolean(link),
  );
  const interests = profile.interests.flatMap((id) => getInterest(id) ?? []);
  const cover = profile.coverUrl;

  return (
    <>
      {cover ? (
        <div className="relative aspect-[5/2] overflow-hidden rounded-panel bg-surface-muted sm:aspect-[9/2]">
          <Photo
            src={cover}
            alt={`${profile.displayName}'s cover image`}
            fill
            preload
            className="object-cover"
          />
        </div>
      ) : null}

      <header className={cn(layout, cover ? "mt-4" : "sm:mt-2")}>
        <Avatar
          name={profile.displayName}
          src={profile.avatarUrl}
          size="xl"
          className={cn(
            "sm:row-span-2",
            cover && "relative -mt-10 ml-2 ring-4 ring-canvas sm:-mt-14 sm:ml-5",
          )}
        />

        <div className="min-w-0 self-center sm:self-start">
          <h1 className="text-display-md leading-tight break-words sm:text-display-lg sm:leading-tight">
            {profile.displayName}
          </h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted sm:mt-1">
            <span className="min-w-0 break-words">
              @{profile.username}
              {profile.location ? ` · ${profile.location}` : null}
            </span>
            {note}
          </p>
        </div>

        <div className="col-span-2 grid gap-3 sm:col-span-1 sm:col-start-2 md:col-span-2">
          {profile.bio ? (
            <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-pretty break-words whitespace-pre-line text-ink">
              {profile.bio}
            </p>
          ) : null}
          {stats}
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem] text-ink-muted">
            {links.map((link) => (
              <li key={link} className="min-w-0">
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="inline-flex max-w-full items-center gap-1.5 text-ink underline-offset-4 hover:underline"
                >
                  <Link2 className="size-3.5 shrink-0 text-ink-subtle" aria-hidden />
                  <span className="truncate">{displayUrl(link)}</span>
                </a>
              </li>
            ))}
            {interests.length ? (
              <li>
                <span className="sr-only">Interests: </span>
                {interests.map((interest) => interest.label).join(", ")}
              </li>
            ) : null}
            <li>Joined {formatMonthYear(profile.createdAt)}</li>
          </ul>
        </div>

        {actions ? (
          <div className="col-span-2 flex flex-wrap items-start gap-2 sm:col-span-1 sm:col-start-2 md:col-start-3 md:row-start-1">
            {actions}
          </div>
        ) : null}
      </header>
    </>
  );
}

export function ProfileHeaderSkeleton() {
  return (
    <div role="status" aria-label="Loading profile">
      <div className={cn(layout, "sm:mt-2")}>
        <Skeleton className="size-20 rounded-full sm:row-span-2 sm:size-28" />
        <div className="self-center sm:self-start">
          <Skeleton className="h-8 w-52 max-w-full" />
          <Skeleton className="mt-2.5 h-4 w-32" />
        </div>
        <div className="col-span-2 grid gap-3 sm:col-span-1 sm:col-start-2 md:col-span-2">
          <Skeleton className="h-4 w-full max-w-md" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      </div>
      <Skeleton className="mt-9 h-9 w-full max-w-sm" />
    </div>
  );
}
