import { CalendarDays, Link2, MapPin } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { formatMonthYear } from "@/lib/format";
import { getInterest } from "../interests";
import { displayUrl, type Profile } from "../types";

/** Cover image, or a soft placeholder when none has been uploaded. */
export function ProfileCover({ url, alt }: { url: string | null; alt: string }) {
  return (
    <div className="relative aspect-[5/2] overflow-hidden rounded-panel bg-surface-muted sm:aspect-[4/1]">
      {url ? (
        <Image src={url} alt={alt} fill unoptimized preload className="object-cover" />
      ) : (
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(circle_at_18%_30%,var(--accent-soft),transparent_55%),radial-gradient(circle_at_82%_70%,var(--sage-soft),transparent_50%)]"
        />
      )}
    </div>
  );
}

/**
 * Public-facing profile header. Renders only public fields, so it's safe for
 * both the owner's view and other people's.
 */
export function ProfileHeader({ profile, actions }: { profile: Profile; actions?: ReactNode }) {
  const links = [profile.website, ...profile.socialLinks].filter((link): link is string =>
    Boolean(link),
  );

  return (
    <>
      <ProfileCover url={profile.coverUrl} alt={`${profile.displayName}'s cover image`} />

      <header className="relative px-1 sm:px-6">
        <Avatar
          name={profile.displayName}
          src={profile.avatarUrl}
          size="xl"
          className="-mt-12 ring-4 ring-canvas sm:-mt-14"
        />
        <div className="mt-4 flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="max-w-xl min-w-0">
            <h1 className="font-display text-display-md break-words sm:text-display-lg">
              {profile.displayName}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
              <span>@{profile.username}</span>
              {profile.location ? (
                <>
                  <span aria-hidden className="text-ink-subtle">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" aria-hidden />
                    {profile.location}
                  </span>
                </>
              ) : null}
              <span aria-hidden className="text-ink-subtle">
                ·
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="size-3.5" aria-hidden />
                Joined {formatMonthYear(profile.createdAt)}
              </span>
            </p>

            {profile.bio ? (
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-pretty whitespace-pre-line text-ink">
                {profile.bio}
              </p>
            ) : null}

            {links.length > 0 ? (
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
                {links.map((link) => (
                  <li key={link} className="min-w-0">
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer nofollow ugc"
                      className="inline-flex max-w-full items-center gap-1.5 font-medium text-ink underline-offset-4 hover:text-accent hover:underline"
                    >
                      <Link2 className="size-3.5 shrink-0 text-ink-subtle" aria-hidden />
                      <span className="truncate">{displayUrl(link)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}

            {profile.interests.length > 0 ? (
              <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Interests">
                {profile.interests.map((id) => {
                  const interest = getInterest(id);
                  if (!interest) return null;
                  const Icon = interest.icon;
                  return (
                    <li
                      key={id}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium text-ink-muted"
                    >
                      <Icon className="size-3.5" aria-hidden />
                      {interest.label}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
        </div>
      </header>
    </>
  );
}

export function ProfileHeaderSkeleton() {
  return (
    <div aria-hidden>
      <div className="aspect-[5/2] animate-shimmer rounded-panel bg-surface-muted sm:aspect-[4/1]" />
      <div className="px-1 sm:px-6">
        <div className="-mt-12 size-24 animate-shimmer rounded-full bg-surface-muted ring-4 ring-canvas sm:-mt-14 sm:size-28" />
        <div className="mt-5 h-10 w-64 animate-shimmer rounded-lg bg-surface-muted" />
        <div className="mt-3 h-4 w-48 animate-shimmer rounded bg-surface-muted" />
        <div className="mt-4 h-4 w-full max-w-md animate-shimmer rounded bg-surface-muted" />
      </div>
    </div>
  );
}
