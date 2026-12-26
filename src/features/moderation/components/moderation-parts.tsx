import { ExternalLink } from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { textLinkClasses } from "@/components/ui/button";
import { publicMediaUrl } from "@/features/publishing/types";
import { reasonLabel, targetNames, type TargetType } from "@/features/safety/types";
import { cn } from "@/lib/utils";
import {
  actionLabel,
  changeLabel,
  priorityLabel,
  publicHref,
  reportStateLabel,
  type HistoryEntry,
  type ReportedContent,
  type ReportState,
} from "../types";

const timeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

/** Exact times, in UTC, so moderators anywhere read the same record. */
export function Moment({ at, className }: { at: string; className?: string }) {
  return (
    <time dateTime={at} className={className}>
      {timeFormatter.format(new Date(at))} UTC
    </time>
  );
}

const stateTones: Record<ReportState, BadgeTone> = {
  pending: "accent",
  under_review: "outline",
  resolved: "sage",
  dismissed: "neutral",
};

export function ReportStateBadge({ state }: { state: ReportState }) {
  return <Badge tone={stateTones[state]}>{reportStateLabel[state]}</Badge>;
}

export function PriorityLabel({ priority }: { priority: number }) {
  return (
    <span className={cn("text-xs font-medium", priority === 3 ? "text-danger" : "text-ink-muted")}>
      {priorityLabel[priority] ?? "Low"} priority
    </span>
  );
}

/** Reported content as plain text, with a way to see it in place when it's public. */
export function ContentPreview({
  type,
  id,
  content,
  linked,
}: {
  type: TargetType;
  id: string;
  content: ReportedContent;
  linked: boolean;
}) {
  const href = linked ? publicHref(type, id, content) : null;
  const text = type === "comment" ? content.body : content.caption;
  return (
    <div className="grid gap-2 text-sm break-words text-ink">
      {type === "comment" ? null : <p className="font-medium">{content.label}</p>}
      {text ? <p className="leading-relaxed whitespace-pre-line">{text}</p> : null}
      {content.description ? (
        <p className="leading-relaxed whitespace-pre-line text-ink-muted">{content.description}</p>
      ) : null}
      {content.destination ? <p className="text-ink-muted">{content.destination}</p> : null}
      {/* Shown, not linked: it may be the reason for the report. */}
      {content.url ? (
        <p className="text-xs break-all text-ink-subtle">Links to {content.url}</p>
      ) : null}
      {linked && content.cover_id ? (
        <Image
          src={publicMediaUrl(content.cover_id)}
          alt="Its image"
          width={320}
          height={240}
          unoptimized
          className="mt-1 max-h-60 w-auto max-w-full rounded-control object-contain"
        />
      ) : null}
      <p className="text-xs text-ink-muted">
        {type === "profile" ? "" : "By "}
        {content.author_name} (@{content.author_username})
        {type === "comment" && content.publication_title
          ? `, on “${content.publication_title}”`
          : ""}
      </p>
      {href ? (
        <Link
          href={href as Route}
          target="_blank"
          className={cn(textLinkClasses, "inline-flex w-fit items-center gap-1.5 text-[0.8125rem]")}
        >
          <ExternalLink className="size-3.5" aria-hidden />
          See it in place
        </Link>
      ) : null}
    </div>
  );
}

/** Who did what, when and why. */
export function HistoryList({
  entries,
  empty,
  showTarget = false,
}: {
  entries: HistoryEntry[];
  empty: string;
  showTarget?: boolean;
}) {
  if (!entries.length) return <p className="text-sm text-ink-muted">{empty}</p>;
  return (
    <ol className="divide-y divide-line border-y border-line">
      {entries.map((entry) => (
        <li key={entry.id} className="grid gap-1 py-3.5 text-sm">
          <p className="break-words text-ink">
            <span className="font-medium">@{entry.administrator}</span>{" "}
            <span className="text-ink-muted">{actionLabel(entry.action)}</span>
            {changeLabel(entry) ? (
              <span className="text-ink-muted"> ({changeLabel(entry)})</span>
            ) : null}
          </p>
          {showTarget ? (
            <p className="line-clamp-2 break-words text-ink-muted">
              <span className="capitalize">{targetNames[entry.type]}</span>: {entry.label}
            </p>
          ) : null}
          {entry.reason ? (
            <p className="text-xs text-ink-muted">Reason: {reasonLabel(entry.reason)}</p>
          ) : null}
          {entry.note ? (
            <p className="border-l-2 border-line-strong pl-3 break-words whitespace-pre-line text-ink">
              {entry.note}
            </p>
          ) : null}
          <p className="flex flex-wrap gap-x-3 text-xs text-ink-subtle">
            <Moment at={entry.createdAt} />
            {showTarget && entry.reportId ? (
              <Link
                href={`/admin/moderation/${entry.reportId}`}
                className="font-medium text-ink-muted hover:text-ink"
              >
                Open report
              </Link>
            ) : null}
          </p>
        </li>
      ))}
    </ol>
  );
}
