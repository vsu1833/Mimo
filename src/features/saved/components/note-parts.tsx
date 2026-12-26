import { Info } from "lucide-react";
import type { Route } from "next";
import type { ReactNode } from "react";
import { ChipLink } from "@/components/ui/chip";
import { EVERYTHING_PATH } from "@/features/library/paths";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The shapes notes come in, whether a model or the page itself wrote them. */

export function NotePart({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <h3 className="mb-2 text-sm font-semibold text-ink">{title}</h3>
      {children}
    </div>
  );
}

/** One plain sentence about how things stand, and what can be done about it. */
export function StateLine({
  icon,
  action,
  children,
}: {
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <p className="flex min-w-56 flex-1 items-start gap-2 text-sm leading-relaxed text-ink-muted [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-subtle">
        {icon ?? <Info aria-hidden />}
        <span className="min-w-0">{children}</span>
      </p>
      {action}
    </div>
  );
}

export function Points({ points }: { points: string[] }) {
  return (
    <ul className="grid list-disc gap-2 pl-5 text-[0.9375rem] leading-relaxed text-ink marker:text-ink-subtle">
      {points.map((point) => (
        <li key={point} className="pl-0.5 break-words">
          {point}
        </li>
      ))}
    </ul>
  );
}

/** "4:30": plays the video from there, where it can be played here. */
export function Moment({ at, onPlay }: { at: number; onPlay?: (at: number) => void }) {
  const time = formatDuration(at);
  return onPlay ? (
    <button
      type="button"
      onClick={() => onPlay(at)}
      aria-label={`Play from ${time}`}
      className="rounded-control bg-surface-muted px-1.5 py-0.5 text-[0.8125rem] font-medium text-ink tabular-nums transition-colors hover:bg-surface-sunken pointer-coarse:px-2 pointer-coarse:py-1"
    >
      {time}
    </button>
  ) : (
    <span className="text-[0.8125rem] text-ink-muted tabular-nums">{time}</span>
  );
}

/** What it's about. Each leads to everything of one's own that's about the same. */
export function Topics({ topics }: { topics: string[] }) {
  if (!topics.length) return null;
  return (
    <NotePart title="Topics">
      <div className="flex flex-wrap gap-1.5">
        {topics.map((topic) => (
          <ChipLink
            key={topic}
            href={`${EVERYTHING_PATH}?q=${encodeURIComponent(topic)}` as Route}
            title={`Everything of yours about ${topic}`}
          >
            {topic}
          </ChipLink>
        ))}
      </div>
    </NotePart>
  );
}
