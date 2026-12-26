import { profileImageUrl } from "@/features/profile/types";
import { recommendationPath } from "@/features/publishing/types";
import { targetNames, type TargetType } from "@/features/safety/types";
import type { Tables } from "@/lib/supabase/database.types";

export const NOTIFICATIONS_PAGE = 20;
export const NOTIFICATIONS_PREVIEW = 6;
export const NOTIFICATIONS_PATH = "/notifications";

export type NotificationKind = "follow" | "like" | "comment" | "discussion" | "moderation";

export interface Notification {
  id: string;
  kind: NotificationKind;
  /** As the database sent it, so "everything up to here" is exact. */
  createdAt: string;
  read: boolean;
  /** Null for moderators' decisions, which nobody signs. */
  actor: { username: string; displayName: string; avatarUrl: string | null } | null;
  /** What happened, following the actor's name. */
  text: string;
  /** What it happened to, shown with emphasis. */
  subject: string | null;
  /** The start of a comment. */
  excerpt: string | null;
  href: string;
}

/** What the browser asks about now and then, to notice what changed elsewhere. */
export interface Current {
  /** How many notifications are unread. */
  unread: number;
  /** A mark that's a different one whenever something of the person's own is. */
  library: string;
}

export interface NotificationsPage {
  notifications: Notification[];
  next: string | null;
  unread: number;
  /** When this was read, for relative times. */
  now: number;
}

const moderationText: Record<string, { text: string; account: string }> = {
  under_review: { text: "is hidden while moderators look at it", account: "is under review" },
  removed: { text: "was taken down by moderators", account: "was limited by moderators" },
  restricted: { text: "is limited", account: "can't post, follow or comment for now" },
  suspended: { text: "is hidden", account: "is suspended and hidden from other people" },
  lifted: { text: "is no longer restricted", account: "is no longer restricted" },
  review_declined: {
    text: "was reviewed again, and the decision stays the same",
    account: "was reviewed again, and the decision stays the same",
  },
};

export type NotificationRow = Tables<"own_notifications">;

/** A row as the UI shows it, or null if it isn't one this version understands. */
export function toNotification(row: NotificationRow): Notification | null {
  if (!row.id || !row.created_at || !row.kind) return null;
  const base = { id: row.id, createdAt: row.created_at, read: row.read_at !== null };

  if (row.kind === "moderation") {
    const detail = (row.detail ?? {}) as { event?: string; target_type?: string; label?: string };
    const words = moderationText[detail.event ?? ""];
    const type = detail.target_type as TargetType | undefined;
    if (!words || !type || !(type in targetNames)) return null;
    const account = type === "profile";
    return {
      ...base,
      kind: "moderation",
      actor: null,
      subject: account ? null : (detail.label ?? null),
      text: account ? `Your account ${words.account}.` : `Your ${targetNames[type]} ${words.text}.`,
      excerpt: null,
      href: "/settings#restrictions",
    };
  }

  if (!row.actor_username || !row.actor_display_name) return null;
  const actor = {
    username: row.actor_username,
    displayName: row.actor_display_name,
    avatarUrl: profileImageUrl(row.actor_avatar_path),
  };
  if (row.kind === "follow") {
    return {
      ...base,
      kind: "follow",
      actor,
      text: "started following you",
      subject: null,
      excerpt: null,
      href: `/u/${actor.username}`,
    };
  }
  if (!row.publication_id) return null;
  const subject = row.publication_title;
  const path = recommendationPath(row.publication_id);
  if (row.kind === "like") {
    return { ...base, kind: "like", actor, text: "liked", subject, excerpt: null, href: path };
  }
  if ((row.kind === "comment" || row.kind === "discussion") && row.comment_id) {
    return {
      ...base,
      kind: row.kind,
      actor,
      text: row.kind === "comment" ? "commented on" : "also commented on",
      subject,
      excerpt: row.comment_excerpt?.replace(/\s+/g, " ").trim() || null,
      href: `${path}#comment-${row.comment_id}`,
    };
  }
  return null;
}

/** "9+" style badge text, or null when there's nothing unread. */
export function badgeText(unread: number) {
  if (unread <= 0) return null;
  return unread > 99 ? "99+" : String(unread);
}
