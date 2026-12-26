import type { Route } from "next";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Photo } from "@/components/ui/photo";
import { Skeleton } from "@/components/ui/skeleton";
import { wholeCard } from "@/components/ui/whole-card";
import { getInterest, type InterestId } from "@/features/profile/interests";
import { SafetyMenu } from "@/features/safety/components/safety-menu";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { profilePath, type PersonSummary } from "../people";
import { FollowButton, LiveFollowerCount } from "./follow-button";

/** "Follows you", shown when someone follows the viewer. */
export function FollowsYou() {
  return (
    <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-surface-muted px-2 text-[0.6875rem] font-medium text-ink-muted">
      Follows you
    </span>
  );
}

/** What the viewer and this person have in common: "You both like Travel and Film". */
export function sharedInterests(ids: InterestId[], max = 3) {
  const names = ids.flatMap((id) => getInterest(id)?.label ?? []);
  if (!names.length) return null;
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  const last = rest ? `${rest} more` : shown.pop();
  return `You both like ${shown.length ? `${shown.join(", ")} and ${last}` : last}`;
}

/**
 * A real person to discover or follow. All of the card leads to their
 * profile; Follow and the menu sit above that link. `viewerId` is the
 * signed-in user, or null for signed-out visitors.
 */
export function PersonCard({
  person,
  viewerId,
  variant = "card",
  className,
}: {
  person: PersonSummary;
  viewerId: string | null;
  /** `card` for discovery (with a taste of what they share), `row` for lists. */
  variant?: "card" | "row";
  className?: string;
}) {
  const isViewer = viewerId === person.id;
  const followers = (
    <LiveFollowerCount profileId={person.id} followers={person.followers} withLabel />
  );
  const inCommon = sharedInterests(person.sharedInterests);
  const followButton = isViewer ? (
    <span className="relative z-10 inline-flex h-8 items-center px-2 text-sm text-ink-muted">
      You
    </span>
  ) : (
    <FollowButton
      profileId={person.id}
      name={person.displayName}
      following={person.isFollowing}
      followers={person.followers}
      signedIn={viewerId !== null}
      className="relative z-10"
    />
  );
  // Above the link that covers the card, and above the next card when it's open.
  const safetyMenu =
    isViewer || viewerId === null ? null : (
      <SafetyMenu
        target={{ type: "profile", id: person.id, name: person.displayName }}
        person={person}
        signedIn
        size="sm"
        className="z-10 has-aria-expanded:z-20"
      />
    );
  const who = (
    <div className="min-w-0 flex-1">
      <div className="flex min-w-0 items-center gap-2">
        <h3 className="min-w-0 truncate text-sm font-medium text-ink">
          <Link href={profilePath(person.username) as Route} className={wholeCard}>
            {person.displayName}
          </Link>
        </h3>
        {person.followsYou && !isViewer ? <FollowsYou /> : null}
      </div>
      <p className="truncate text-[0.8125rem] text-ink-muted">
        @{person.username}
        {variant === "row" ? (
          <>
            <span aria-hidden> · </span>
            <span className="tabular-nums">{followers}</span>
          </>
        ) : null}
      </p>
    </div>
  );
  const bio = person.bio ? (
    <p className="line-clamp-2 text-[0.8125rem] leading-relaxed break-words text-ink-muted">
      {person.bio}
    </p>
  ) : null;
  const common = inCommon ? (
    <p className="line-clamp-2 text-[0.8125rem] text-ink">{inCommon}</p>
  ) : null;

  if (variant === "row") {
    return (
      <article
        className={cn(
          "relative flex items-start gap-3 rounded-card border border-line bg-surface p-3.5 transition-colors duration-150 hover:border-line-strong sm:p-4",
          className,
        )}
      >
        <Avatar name={person.displayName} src={person.avatarUrl} size="md" />
        <div className="grid min-w-0 flex-1 gap-1.5">
          <div className="flex min-w-0 items-center gap-1">
            {who}
            {followButton}
            {safetyMenu}
          </div>
          {bio}
          {common}
        </div>
      </article>
    );
  }

  return (
    <article
      className={cn(
        "relative flex flex-col gap-3 rounded-card border border-line bg-surface p-4 transition-colors duration-150 hover:border-line-strong",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <Avatar name={person.displayName} src={person.avatarUrl} size="md" />
        {who}
        {safetyMenu ? <div className="-mr-2 self-start">{safetyMenu}</div> : null}
      </div>
      {bio}
      {common}
      {person.previews.length ? (
        <div className="grid grid-cols-3 gap-1.5" aria-hidden>
          {person.previews.slice(0, 3).map((image) => (
            <div
              key={image.src}
              className="relative aspect-square overflow-hidden rounded-lg bg-surface-muted"
            >
              <Photo src={image.src} fill sizes="6rem" className="object-cover" />
            </div>
          ))}
        </div>
      ) : null}
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <p className="min-w-0 text-[0.8125rem] leading-snug text-ink-muted tabular-nums">
          {person.recommendations ? (
            <span className="block truncate">{pluralize(person.recommendations, "post")}</span>
          ) : null}
          <span className="block truncate">{followers}</span>
        </p>
        {followButton}
      </div>
    </article>
  );
}

export function PersonCardSkeleton({ variant = "card" }: { variant?: "card" | "row" }) {
  return (
    <div aria-hidden className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-full" />
        <div className="grid flex-1 gap-2">
          <Skeleton className="h-3.5 w-1/2" />
          <Skeleton className="h-3 w-2/3" />
        </div>
        {variant === "row" ? <Skeleton className="h-8 w-26 rounded-control" /> : null}
      </div>
      <Skeleton className="h-3 w-full" />
      {variant === "card" ? (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            <Skeleton className="aspect-square rounded-lg" />
            <Skeleton className="aspect-square rounded-lg" />
            <Skeleton className="aspect-square rounded-lg" />
          </div>
          <Skeleton className="h-8 w-26 self-end rounded-control" />
        </>
      ) : null}
    </div>
  );
}
