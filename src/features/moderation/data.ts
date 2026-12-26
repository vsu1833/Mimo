import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getSessionUser, requireViewer } from "@/features/profile/data";
import type { RestrictionLevel, TargetType } from "@/features/safety/types";
import { createClient } from "@/lib/supabase/server";
import {
  HISTORY_PAGE,
  QUEUE_PAGE,
  type HistoryEntry,
  type QueuedReport,
  type QueueFilters,
  type ReportDetails,
  type ReportedContent,
  type ReportState,
  type ReviewRequest,
} from "./types";

/**
 * Reads for moderators. The pages check first, so that everyone else sees a
 * page that doesn't exist; every database function checks again.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isAdministrator = cache(async (): Promise<boolean> => {
  if (!(await getSessionUser())) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("is_administrator");
  if (error) throw new Error(`Couldn't check your role: ${error.message}`);
  return data === true;
});

/** For moderation pages: an administrator, or "not found". */
export async function requireAdministrator() {
  const viewer = await requireViewer();
  if (!(await isAdministrator())) notFound();
  return viewer;
}

export async function getModerationCounts() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("moderation_counts").single();
  if (error) throw new Error(`Couldn't count reports: ${error.message}`);
  return { reports: Number(data.open_reports) || 0, reviews: Number(data.reviews) || 0 };
}

export async function listReports(
  filters: QueueFilters,
): Promise<{ reports: QueuedReport[]; hasMore: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("moderation_queue", {
    p_status: filters.status,
    p_reason: filters.reason ?? undefined,
    p_type: filters.type ?? undefined,
    p_sort: filters.sort,
    p_limit: QUEUE_PAGE + 1,
    p_offset: (filters.page - 1) * QUEUE_PAGE,
  });
  if (error) throw new Error(`Couldn't load reports: ${error.message}`);
  return {
    reports: data.slice(0, QUEUE_PAGE).map((row) => ({
      id: row.id,
      type: row.target_type as TargetType,
      reason: row.reason,
      details: row.details,
      status: row.status as ReportState,
      priority: row.priority,
      createdAt: row.created_at,
      label: row.label ?? "Untitled",
      author: row.author_username,
      openReports: Number(row.open_reports) || 0,
      restriction: row.restriction as RestrictionLevel | null,
    })),
    hasMore: data.length > QUEUE_PAGE,
  };
}

/** The shape `moderation_report` builds. */
interface ReportJson {
  id: string;
  target_type: TargetType;
  target_id: string;
  reason: string;
  details: string | null;
  status: ReportState;
  priority: number;
  created_at: string;
  snapshot: ReportedContent;
  content: ReportedContent | null;
  exists: boolean;
  is_public: boolean;
  state: string | null;
  owner_id: string | null;
  owner_username: string | null;
  owner_state: string | null;
  owner_is_administrator: boolean;
  restriction: {
    level: RestrictionLevel;
    reason: string;
    message: string | null;
    appeal_message: string | null;
    appeal_status: "pending" | "declined" | null;
  } | null;
  other_reports: {
    id: string;
    reason: string;
    details: string | null;
    status: ReportState;
    created_at: string;
  }[];
  history: {
    id: number;
    action: string;
    target_type: TargetType;
    administrator: string;
    reason: string | null;
    note: string | null;
    previous_state: string | null;
    new_state: string | null;
    created_at: string;
  }[];
}

export async function getReport(id: string): Promise<ReportDetails | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("moderation_report", { p_id: id });
  if (error?.code === "P0002") return null;
  if (error) throw new Error(`Couldn't load that report: ${error.message}`);
  const row = data as unknown as ReportJson;
  return {
    id: row.id,
    type: row.target_type,
    targetId: row.target_id,
    reason: row.reason,
    details: row.details,
    status: row.status,
    priority: row.priority,
    createdAt: row.created_at,
    snapshot: row.snapshot,
    content: row.content,
    exists: row.exists,
    isPublic: row.is_public,
    state: row.state,
    owner:
      row.owner_id && row.owner_username
        ? {
            id: row.owner_id,
            username: row.owner_username,
            state: row.owner_state ?? "active",
            administrator: row.owner_is_administrator,
          }
        : null,
    restriction: row.restriction && {
      level: row.restriction.level,
      reason: row.restriction.reason,
      message: row.restriction.message,
      appeal: row.restriction.appeal_message,
      appealStatus: row.restriction.appeal_status,
    },
    otherReports: row.other_reports.map((report) => ({
      id: report.id,
      reason: report.reason,
      details: report.details,
      status: report.status,
      createdAt: report.created_at,
    })),
    history: row.history.map((entry) => ({
      id: entry.id,
      action: entry.action,
      type: entry.target_type,
      label: null,
      administrator: entry.administrator,
      reason: entry.reason,
      note: entry.note,
      from: entry.previous_state,
      to: entry.new_state,
      reportId: null,
      createdAt: entry.created_at,
    })),
  };
}

export async function listReviews(
  page: number,
): Promise<{ reviews: ReviewRequest[]; hasMore: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("moderation_reviews", {
    p_limit: QUEUE_PAGE + 1,
    p_offset: (page - 1) * QUEUE_PAGE,
  });
  if (error) throw new Error(`Couldn't load review requests: ${error.message}`);
  return {
    reviews: data.slice(0, QUEUE_PAGE).map((row) => ({
      type: row.target_type as TargetType,
      id: row.target_id,
      level: row.level as RestrictionLevel,
      reason: row.reason,
      message: row.message,
      label: row.label,
      owner: row.owner_username,
      createdAt: row.created_at,
      appeal: row.appeal_message,
      appealedAt: row.appealed_at,
      content: row.content as ReportedContent | null,
    })),
    hasMore: data.length > QUEUE_PAGE,
  };
}

/** The audit trail, newest first. `before` is the last id already shown. */
export async function listHistory(
  before: number | null,
): Promise<{ entries: HistoryEntry[]; next: number | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("moderation_history", {
    p_before: before ?? undefined,
    p_limit: HISTORY_PAGE + 1,
  });
  if (error) throw new Error(`Couldn't load the history: ${error.message}`);
  const rows = data.slice(0, HISTORY_PAGE);
  return {
    entries: rows.map((row) => ({
      id: row.id,
      action: row.action,
      type: row.target_type as TargetType,
      label: row.target_label,
      administrator: row.administrator_username,
      reason: row.reason,
      note: row.note,
      from: row.previous_state,
      to: row.new_state,
      reportId: row.report_id,
      createdAt: row.created_at,
    })),
    next: data.length > HISTORY_PAGE ? (rows.at(-1)?.id ?? null) : null,
  };
}
