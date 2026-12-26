"use client";

import type { Route } from "next";
import Link from "next/link";
import { formatCount } from "@/lib/format";
import { useFollowEntry } from "../follow-store";
import type { ProfileCounts } from "../people";

/**
 * Followers, following and recommendation counts on a profile. The follower
 * count updates the moment the viewer follows or unfollows. Counts come from
 * real follows and published recommendations only.
 */
export function ProfileStats({
  profileId,
  counts,
  followersHref,
  followingHref,
  recommendationsHref,
}: {
  profileId: string;
  counts: ProfileCounts;
  followersHref: string;
  followingHref: string;
  recommendationsHref?: string;
}) {
  const entry = useFollowEntry(profileId);
  const followers = entry?.followers ?? counts.followers;

  const items = [
    {
      key: "followers",
      value: followers,
      label: followers === 1 ? "follower" : "followers",
      href: followersHref,
    },
    { key: "following", value: counts.following, label: "following", href: followingHref },
    {
      key: "recommendations",
      value: counts.recommendations,
      label: counts.recommendations === 1 ? "post" : "posts",
      href: recommendationsHref,
    },
  ];

  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm" aria-label="Profile stats">
      {items.map((item) => {
        const body = (
          <>
            <span className="font-semibold text-ink tabular-nums">{formatCount(item.value)}</span>{" "}
            <span className="text-ink-muted transition-colors group-hover:text-ink">
              {item.label}
            </span>
          </>
        );
        return (
          <li key={item.key} data-stat={item.key}>
            {item.href ? (
              <Link
                href={item.href as Route}
                className="group rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}
