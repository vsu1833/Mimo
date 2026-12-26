/** Reporting, blocking and restrictions: the words and shapes shared by the UI and the server. */

export const TARGET_TYPES = ["recommendation", "comment", "collection", "map", "profile"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

export const targetNames: Record<TargetType, string> = {
  recommendation: "post",
  comment: "comment",
  collection: "collection",
  map: "map",
  profile: "profile",
};

export const REPORT_REASONS = [
  { id: "spam", label: "Spam", hint: "Repetitive, misleading or selling something" },
  { id: "harassment", label: "Harassment or bullying", hint: "Targeting or threatening someone" },
  { id: "hate", label: "Hate or abuse", hint: "Attacks on people for who they are" },
  { id: "sexual", label: "Sexual or inappropriate", hint: "Content that doesn't belong here" },
  {
    id: "dangerous",
    label: "Dangerous or misleading",
    hint: "False information, or somewhere unsafe to go",
  },
  { id: "impersonation", label: "Impersonation", hint: "Pretending to be someone else" },
  {
    id: "privacy",
    label: "Shares private information",
    hint: "Someone's address, number or photos",
  },
  { id: "copyright", label: "Copyright", hint: "Uses work without permission" },
  { id: "other", label: "Something else", hint: "Tell us what's wrong" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["id"];
export const reportReasonIds = REPORT_REASONS.map((reason) => reason.id) as [
  ReportReason,
  ...ReportReason[],
];

export function reasonLabel(id: string | null) {
  return REPORT_REASONS.find((reason) => reason.id === id)?.label ?? "Other";
}

export const REPORT_DETAILS_MAX = 1000;
export const REVIEW_MESSAGE_MAX = 1000;

export interface ReportTarget {
  type: TargetType;
  id: string;
  /** Its title, or the person's name. */
  name: string;
}

/** What's missing from a report, or null when it can be sent. */
export function reportProblem(reason: string | null, details: string): string | null {
  if (!reason || !reportReasonIds.includes(reason as ReportReason)) return "Choose a reason.";
  if (reason === "other" && !details.trim()) return "Tell us what's wrong.";
  if (details.trim().length > REPORT_DETAILS_MAX) {
    return `Keep it under ${REPORT_DETAILS_MAX} characters.`;
  }
  return null;
}

export type ReportStatus = "pending" | "under_review" | "reviewed";
export const reportStatusLabel: Record<ReportStatus, string> = {
  pending: "Received",
  under_review: "Being looked at",
  reviewed: "Reviewed",
};

export interface OwnReport {
  id: string;
  type: TargetType;
  label: string;
  reason: string;
  details: string | null;
  status: ReportStatus;
  createdAt: string;
}

export interface BlockedPerson {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  blockedAt: string;
}

export type RestrictionLevel = "under_review" | "removed" | "restricted" | "suspended";

export interface Restriction {
  type: TargetType;
  id: string;
  level: RestrictionLevel;
  reason: string;
  message: string | null;
  label: string;
  createdAt: string;
  review: "available" | "pending" | "declined";
}

/** What a restriction means for its owner, in full sentences. */
export function restrictionText(type: TargetType, level: RestrictionLevel) {
  const name = targetNames[type];
  switch (level) {
    case "under_review":
      return `Moderators are looking at this ${name}. It's hidden from everyone else until they've decided.`;
    case "removed":
      return `Moderators took this ${name} down. Nobody else can see it, and it can't be shared again while this is in place.`;
    case "restricted":
      return "You can't follow, like, comment or publish for now. What you've already shared stays up, and your library works as usual.";
    case "suspended":
      return "Your profile and everything you've shared are hidden from other people, and you can't follow, like, comment or publish. Your private library works as usual.";
  }
}

export interface Preferences {
  notifyFollowers: boolean;
  notifyLikes: boolean;
  notifyComments: boolean;
  suggestProfile: boolean;
}

/** What applies until someone changes something. */
export const DEFAULT_PREFERENCES: Preferences = {
  notifyFollowers: true,
  notifyLikes: true,
  notifyComments: true,
  suggestProfile: true,
};

export const RESTRICTED_ACCOUNT =
  "Your account can't do this right now. See Settings for why, and how to ask for a review.";

/** Explains a publish or edit that a moderator's restriction stopped, or null. */
export function moderationRefusal(error: { code?: string; hint?: string | null }): string | null {
  if (error.code !== "23514") return null;
  if (error.hint === "moderated") {
    return "Moderators have taken this down, so it can't be shared. See Settings for why, and how to ask for a review.";
  }
  return error.hint === "restricted" ? RESTRICTED_ACCOUNT : null;
}
