"use server";

import { z } from "zod";
import { reportReasonIds, TARGET_TYPES } from "@/features/safety/types";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { isAdministrator } from "./data";
import { NOTE_MAX, OWNER_MESSAGE_MAX, REPORT_STATES } from "./types";

/**
 * Moderators' decisions. Checked here and again by the database, which also
 * applies the restriction, tells the owner and writes the audit trail in one
 * transaction: none of those can happen without the others.
 */

export type ModerationResult = { ok: true } | { ok: false; error: string };

const DENIED: ModerationResult = { ok: false, error: "Only administrators can do that." };
const INVALID: ModerationResult = { ok: false, error: "Check the form and try again." };

function explain(action: string, error: { code?: string; message: string }): ModerationResult {
  // Written for moderators by the database.
  if (["42501", "22023", "P0002", "PT409"].includes(error.code ?? "")) {
    return { ok: false, error: error.message };
  }
  logger.error(`Moderation: ${action} failed`, { code: error.code });
  return { ok: false, error: "Something went wrong on our side. Nothing was changed." };
}

const note = z.string().trim().max(NOTE_MAX).optional();

const reportSchema = z.object({
  id: z.uuid(),
  status: z.enum(REPORT_STATES).nullable(),
  note,
});

/** Moves a report along, adds an internal note to it, or both. */
export async function updateReport(input: z.input<typeof reportSchema>): Promise<ModerationResult> {
  if (!(await isAdministrator())) return DENIED;
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const supabase = await createClient();
  const { error } = await supabase.rpc("moderate_report", {
    p_id: parsed.data.id,
    p_status: parsed.data.status ?? undefined,
    p_note: parsed.data.note || undefined,
  });
  if (error) return explain("updating a report", error);
  viewerDataChanged();
  return { ok: true };
}

const decisionSchema = z.object({
  type: z.enum(TARGET_TYPES),
  id: z.uuid(),
  level: z.enum(["under_review", "removed", "restricted", "suspended", "none"]),
  /** The state the moderator was looking at. */
  from: z.string().max(40),
  reason: z.enum(reportReasonIds),
  message: z.string().trim().max(OWNER_MESSAGE_MAX).optional(),
  note,
  reportId: z.uuid().nullable(),
});

/** Restricts content or an account, changes a restriction, or lifts it. */
export async function decide(input: z.input<typeof decisionSchema>): Promise<ModerationResult> {
  if (!(await isAdministrator())) return DENIED;
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const values = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("moderate_target", {
    p_type: values.type,
    p_id: values.id,
    p_level: values.level,
    p_from: values.from,
    p_reason: values.reason,
    p_message: values.message || undefined,
    p_note: values.note || undefined,
    p_report: values.reportId ?? undefined,
  });
  if (error) return explain("a decision", error);
  viewerDataChanged();
  return { ok: true };
}

const declineSchema = z.object({ type: z.enum(TARGET_TYPES), id: z.uuid(), note });

/** Answers a review request with "the decision stays". */
export async function declineReview(
  input: z.input<typeof declineSchema>,
): Promise<ModerationResult> {
  if (!(await isAdministrator())) return DENIED;
  const parsed = declineSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const supabase = await createClient();
  const { error } = await supabase.rpc("decline_review", {
    p_type: parsed.data.type,
    p_id: parsed.data.id,
    p_note: parsed.data.note || undefined,
  });
  if (error) return explain("a review", error);
  viewerDataChanged();
  return { ok: true };
}
