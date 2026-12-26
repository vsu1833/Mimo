import {
  REPORT_REASONS,
  TARGET_TYPES,
  type ReportReason,
  type RestrictionLevel,
  type TargetType,
} from "@/features/safety/types";

export const MODERATION_PATH = "/admin/moderation";
export const QUEUE_PAGE = 25;
export const HISTORY_PAGE = 50;
export const NOTE_MAX = 2000;
export const OWNER_MESSAGE_MAX = 500;

export const VIEWS = ["reports", "reviews", "history"] as const;
export type ModerationView = (typeof VIEWS)[number];

export const REPORT_STATES = ["pending", "under_review", "resolved", "dismissed"] as const;
export type ReportState = (typeof REPORT_STATES)[number];
export const reportStateLabel: Record<ReportState, string> = {
  pending: "Pending",
  under_review: "Under review",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

export const STATUS_FILTERS = ["open", ...REPORT_STATES, "all"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];
export const statusFilterLabel: Record<StatusFilter, string> = {
  open: "Open",
  ...reportStateLabel,
  all: "All",
};

export const QUEUE_SORTS = ["priority", "newest", "oldest"] as const;
export type QueueSort = (typeof QUEUE_SORTS)[number];
export const queueSortLabel: Record<QueueSort, string> = {
  priority: "Priority",
  newest: "Newest",
  oldest: "Oldest",
};

export const priorityLabel: Record<number, string> = { 3: "High", 2: "Medium", 1: "Low" };

export interface QueueFilters {
  view: ModerationView;
  status: StatusFilter;
  reason: ReportReason | null;
  type: TargetType | null;
  sort: QueueSort;
  page: number;
}

type Params = Record<string, string | string[] | undefined>;

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return allowed.includes(value as T) ? (value as T) : null;
}

/** Filters from the address. Anything unknown falls back to the default. */
export function parseQueueFilters(params: Params): QueueFilters {
  const page = Number(params.page);
  return {
    view: oneOf(params.view, VIEWS) ?? "reports",
    status: oneOf(params.status, STATUS_FILTERS) ?? "open",
    reason: oneOf(
      params.reason,
      REPORT_REASONS.map((reason) => reason.id),
    ),
    type: oneOf(params.type, TARGET_TYPES),
    sort: oneOf(params.sort, QUEUE_SORTS) ?? "priority",
    page: Number.isInteger(page) && page > 0 && page <= 400 ? page : 1,
  };
}

/** The address for a set of filters, leaving out defaults. */
export function queueHref(filters: Partial<QueueFilters>) {
  const params = new URLSearchParams();
  if (filters.view && filters.view !== "reports") params.set("view", filters.view);
  if (filters.status && filters.status !== "open") params.set("status", filters.status);
  if (filters.reason) params.set("reason", filters.reason);
  if (filters.type) params.set("type", filters.type);
  if (filters.sort && filters.sort !== "priority") params.set("sort", filters.sort);
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  const query = params.toString();
  return query ? `${MODERATION_PATH}?${query}` : MODERATION_PATH;
}

/** A state from the database, in words. */
const stateLabels: Record<string, string> = {
  published: "Public",
  visible: "Public",
  // Collections are switched to private; posts and maps are taken back.
  unpublished: "Not public",
  in_collection: "Only in public collections",
  under_review: "Hidden for review",
  removed: "Removed",
  active: "Active",
  restricted: "Restricted",
  suspended: "Suspended",
  pending: "Pending",
  resolved: "Resolved",
  dismissed: "Dismissed",
};
export const stateLabel = (state: string | null) =>
  state ? (stateLabels[state] ?? state) : "Gone";

const actionLabels: Record<string, string> = {
  under_review: "Hid it for review",
  removed: "Removed it",
  restricted: "Restricted the account",
  suspended: "Suspended the account",
  lifted: "Lifted the restriction",
  review_declined: "Turned down a review request",
  note: "Added a note",
  report_pending: "Reopened the report",
  report_under_review: "Started looking at the report",
  report_resolved: "Resolved the report",
  report_dismissed: "Dismissed the report",
};
export const actionLabel = (action: string) => actionLabels[action] ?? action;

/** What a decision changed: "Public → Removed". Null when it changed nothing. */
export function changeLabel({ action, from, to }: Pick<HistoryEntry, "action" | "from" | "to">) {
  if (!from && !to) return null;
  // A report under review is being looked at; content under review is hidden.
  const inWords = (state: string | null) =>
    action.startsWith("report_") && state
      ? (reportStateLabel[state as ReportState] ?? state)
      : stateLabel(state);
  return `${inWords(from)} → ${inWords(to)}`;
}

export type Decision = RestrictionLevel | "none";

export interface DecisionOption {
  level: Decision;
  label: string;
  /** What it does, shown before confirming. */
  effect: string;
}

/** What a moderator can do from here, given the state of the thing. */
export function decisionsFor(type: TargetType, state: string | null): DecisionOption[] {
  if (!state) return [];
  if (type === "profile") {
    const options: DecisionOption[] = [
      {
        level: "restricted",
        label: "Restrict account",
        effect:
          "They won't be able to follow, like, comment or publish. What they've already shared stays up.",
      },
      {
        level: "suspended",
        label: "Suspend account",
        effect:
          "Their profile and everything they've shared will be hidden from everyone, and they won't be able to take part. They can still use their private library.",
      },
      {
        level: "none",
        label: "Lift restriction",
        effect: "Their account goes back to normal straight away.",
      },
    ];
    return options.filter((option) =>
      option.level === "none" ? state !== "active" : option.level !== state,
    );
  }
  const restricted = state === "under_review" || state === "removed";
  const options: DecisionOption[] = [
    {
      level: "under_review",
      label: "Hide for review",
      effect: "It'll be hidden from everyone but its owner while you decide.",
    },
    {
      level: "removed",
      label: "Remove from public view",
      effect: "It'll be hidden from everyone but its owner, who won't be able to share it again.",
    },
    {
      level: "none",
      label: "Put it back",
      effect: "It goes back to how it was before it was restricted.",
    },
  ];
  return options.filter((option) =>
    option.level === "none" ? restricted : option.level !== state,
  );
}

export interface ReportedContent {
  label?: string;
  kind?: string;
  caption?: string | null;
  description?: string | null;
  body?: string;
  url?: string | null;
  slug?: string;
  destination?: string | null;
  publication_id?: string;
  publication_title?: string;
  cover_id?: string | null;
  avatar_path?: string | null;
  author_username?: string;
  author_name?: string;
}

/** Where the public can see it. Null for things that aren't public. */
export function publicHref(type: TargetType, id: string, content: ReportedContent | null) {
  if (!content) return null;
  switch (type) {
    case "recommendation":
      return `/p/${id}`;
    case "comment":
      return content.publication_id ? `/p/${content.publication_id}#comment-${id}` : null;
    case "collection":
      return content.slug ? `/collections/${content.slug}` : null;
    case "map":
      return content.slug ? `/maps/${content.slug}` : null;
    case "profile":
      return content.author_username ? `/u/${content.author_username}` : null;
  }
}

export interface QueuedReport {
  id: string;
  type: TargetType;
  reason: string;
  details: string | null;
  status: ReportState;
  priority: number;
  createdAt: string;
  label: string;
  author: string | null;
  openReports: number;
  restriction: RestrictionLevel | null;
}

export interface HistoryEntry {
  id: number;
  action: string;
  type: TargetType;
  label: string | null;
  administrator: string;
  reason: string | null;
  note: string | null;
  from: string | null;
  to: string | null;
  reportId: string | null;
  createdAt: string;
}

export interface ReportDetails {
  id: string;
  type: TargetType;
  targetId: string;
  reason: string;
  details: string | null;
  status: ReportState;
  priority: number;
  createdAt: string;
  /** As it was when it was reported. */
  snapshot: ReportedContent;
  /** As it is now, while moderators may see it. */
  content: ReportedContent | null;
  exists: boolean;
  isPublic: boolean;
  state: string | null;
  owner: { id: string; username: string; state: string; administrator: boolean } | null;
  restriction: {
    level: RestrictionLevel;
    reason: string;
    message: string | null;
    appeal: string | null;
    appealStatus: "pending" | "declined" | null;
  } | null;
  otherReports: {
    id: string;
    reason: string;
    details: string | null;
    status: ReportState;
    createdAt: string;
  }[];
  history: HistoryEntry[];
}

export interface ReviewRequest {
  type: TargetType;
  id: string;
  level: RestrictionLevel;
  reason: string;
  message: string | null;
  label: string;
  owner: string;
  createdAt: string;
  appeal: string;
  appealedAt: string;
  content: ReportedContent | null;
}
