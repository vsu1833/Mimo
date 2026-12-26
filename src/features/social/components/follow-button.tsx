"use client";

import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useSignInHref } from "@/features/auth/use-sign-in-href";
import { formatCount, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requestFollow, useFollowEntry } from "../follow-store";

/**
 * Follow / Following toggle. Following someone takes one click; unfollowing
 * is one click too (the button reads "Unfollow" on hover), with Undo in the
 * confirmation, so there's no extra dialog. Signed-out visitors get a link to
 * sign in that brings them back here.
 */
export function FollowButton({
  profileId,
  name,
  following: initialFollowing,
  followers = null,
  signedIn = true,
  prominent = false,
  quiet = false,
  className,
}: {
  profileId: string;
  /** Display name, for labels and messages. */
  name: string;
  /** Whether the viewer followed them when the page rendered. */
  following: boolean;
  /** Their follower count when the page rendered, if shown nearby. */
  followers?: number | null;
  signedIn?: boolean;
  /** The main thing to do on the page (their profile), rather than one of many in a list. */
  prominent?: boolean;
  /** Only the word, where there's one beside every name. */
  quiet?: boolean;
  className?: string;
}) {
  const toast = useToast();
  const signIn = useSignInHref();
  const entry = useFollowEntry(profileId);
  const following = entry?.following ?? initialFollowing;
  const known = { following: initialFollowing, followers };
  const look = quiet
    ? buttonClasses({ size: "sm", variant: "ghost", className: following ? undefined : "text-ink" })
    : cn(
        buttonClasses({
          size: prominent ? "md" : "sm",
          variant: prominent && !following ? "primary" : "secondary",
        }),
        "min-w-[6.5rem]",
      );

  if (!signedIn) {
    return (
      <Link href={signIn} aria-label={`Follow ${name}`} className={cn(look, className)}>
        {quiet ? null : <Plus aria-hidden />}
        Follow
      </Link>
    );
  }

  const set = async (follow: boolean) => {
    const outcome = await requestFollow(profileId, follow, known);
    if (outcome && !outcome.ok) {
      toast({ title: "That didn't work", description: outcome.error, tone: "error" });
    }
  };

  const onClick = () => {
    if (following) {
      void set(false);
      toast({
        title: `Unfollowed ${name}`,
        action: { label: "Undo", onClick: () => void set(true) },
      });
    } else {
      void set(true);
    }
  };

  return (
    <button
      type="button"
      aria-pressed={following}
      aria-label={`${following ? "Following" : "Follow"} ${name}`}
      aria-busy={entry?.pending || undefined}
      onClick={onClick}
      className={cn(
        look,
        "group/follow",
        following && "hover:text-danger",
        following && !quiet && "border-transparent bg-surface-muted text-ink-muted",
        className,
      )}
    >
      {following ? (
        <>
          {quiet ? null : <Check className="group-hover/follow:hidden" aria-hidden />}
          <span className="group-hover/follow:hidden">Following</span>
          <span className="hidden group-hover/follow:inline">Unfollow</span>
        </>
      ) : (
        <>
          {quiet ? null : <Plus aria-hidden />}
          Follow
        </>
      )}
    </button>
  );
}

/** Someone's follower count that updates as soon as the viewer (un)follows them. */
export function LiveFollowerCount({
  profileId,
  followers,
  withLabel = false,
}: {
  profileId: string;
  followers: number;
  /** "12 followers" instead of "12". */
  withLabel?: boolean;
}) {
  const entry = useFollowEntry(profileId);
  const count = entry?.followers ?? followers;
  return <>{withLabel ? pluralize(count, "follower") : formatCount(count)}</>;
}
