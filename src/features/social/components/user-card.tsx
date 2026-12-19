import Image from "next/image";
import { Avatar } from "@/components/ui/avatar";
import type { MediaImage } from "@/features/content/types";
import type { UserProfile } from "@/features/social/types";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FollowButton } from "./follow-button";

/** Person preview for discovery: identity, a taste strip and follow action. */
export function UserCard({
  user,
  previews = [],
  className,
}: {
  user: UserProfile;
  previews?: MediaImage[];
  className?: string;
}) {
  return (
    <article
      className={cn(
        "flex flex-col rounded-panel border border-line bg-surface p-5 shadow-1",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <Avatar name={user.name} image={user.avatar} size="lg" />
        <div className="min-w-0 flex-1 pt-1">
          <h3 className="truncate font-medium text-ink">{user.name}</h3>
          <p className="truncate text-sm text-ink-muted">@{user.username}</p>
        </div>
      </div>
      {user.bio ? (
        <p className="mt-4 line-clamp-2 text-sm leading-relaxed text-ink-muted">{user.bio}</p>
      ) : null}
      {previews.length ? (
        <div className="mt-4 grid grid-cols-3 gap-1.5">
          {previews.slice(0, 3).map((image) => (
            <div
              key={image.src}
              className="relative aspect-square overflow-hidden rounded-lg bg-surface-muted"
            >
              <Image src={image.src} alt="" fill sizes="96px" className="object-cover" />
            </div>
          ))}
        </div>
      ) : null}
      <div className="mt-auto flex items-center justify-between gap-3 pt-5">
        <p className="text-xs text-ink-muted">
          <span className="font-medium text-ink tabular-nums">
            {formatCount(user.stats.followers)}
          </span>{" "}
          followers
        </p>
        <FollowButton name={user.name} />
      </div>
    </article>
  );
}
