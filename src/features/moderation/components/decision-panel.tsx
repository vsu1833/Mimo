"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import {
  REPORT_REASONS,
  targetNames,
  type ReportReason,
  type TargetType,
} from "@/features/safety/types";
import { unreachable } from "@/lib/call-action";
import { declineReview, decide, updateReport, type ModerationResult } from "../actions";
import {
  decisionsFor,
  NOTE_MAX,
  OWNER_MESSAGE_MAX,
  stateLabel,
  type DecisionOption,
  type ReportState,
} from "../types";

export interface DecisionTarget {
  type: TargetType;
  id: string;
  name: string;
  state: string | null;
}

/** The actions available on a piece of content or an account, each confirmed first. */
export function Decisions({
  target,
  reason,
  reportId,
}: {
  target: DecisionTarget;
  /** Filled in to start with. */
  reason: string;
  reportId: string | null;
}) {
  const [chosen, setChosen] = useState<DecisionOption | null>(null);
  const options = decisionsFor(target.type, target.state);
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Button
          key={option.level}
          size="sm"
          variant="secondary"
          className={
            option.level === "removed" || option.level === "suspended" ? "text-danger" : undefined
          }
          onClick={() => setChosen(option)}
        >
          {option.label}
        </Button>
      ))}
      {chosen ? (
        <DecisionDialog
          target={target}
          option={chosen}
          reason={reason}
          reportId={reportId}
          onClose={() => setChosen(null)}
        />
      ) : null}
    </div>
  );
}

function DecisionDialog({
  target,
  option,
  reason: initialReason,
  reportId,
  onClose,
}: {
  target: DecisionTarget;
  option: DecisionOption;
  reason: string;
  reportId: string | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState(initialReason as ReportReason);
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const lifting = option.level === "none";

  const confirm = () =>
    startSaving(async () => {
      const result = await decide({
        type: target.type,
        id: target.id,
        level: option.level,
        from: target.state ?? "",
        reason,
        message,
        note,
        reportId,
      }).catch(unreachable);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast({ title: `Done: ${option.label.toLowerCase()}`, tone: "success" });
      onClose();
    });

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${option.label}?`}
      description={
        <>
          <span className="line-clamp-2 font-medium break-words text-ink">{target.name}</span>
          <span className="mt-1 block">
            Now: {stateLabel(target.state)}. {option.effect}
          </span>
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={
              option.level === "removed" || option.level === "suspended" ? "danger" : "primary"
            }
            onClick={confirm}
            disabled={saving}
          >
            {saving ? "Saving…" : option.label}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Reason" hint={lifting ? undefined : "The owner sees this."}>
          {(props) => (
            <Select
              {...props}
              value={reason}
              onChange={(event) => setReason(event.target.value as ReportReason)}
            >
              {REPORT_REASONS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {lifting ? null : (
          <Field label="Explanation for the owner (optional)" hint="Don't mention who reported it.">
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                maxLength={OWNER_MESSAGE_MAX}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            )}
          </Field>
        )}
        <Field label="Internal note (optional)" hint="Only administrators see this.">
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <p className="text-xs leading-relaxed text-ink-muted">
          The owner is told, and this is recorded with your name.
          {reportId && !lifting && option.level !== "under_review"
            ? " It also resolves every open report about the thing that was reported."
            : ""}
        </p>
        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>
    </Dialog>
  );
}

/** Moves a report along and keeps internal notes on it. */
export function ReportControls({ id, status }: { id: string; status: ReportState }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const open = status === "pending" || status === "under_review";

  const save = (next: ReportState | null, done: string) =>
    startSaving(async () => {
      const result: ModerationResult = await updateReport({ id, status: next, note }).catch(
        unreachable,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setNote("");
      toast({ title: done, tone: "success" });
    });

  return (
    <div className="grid gap-3">
      <Field
        label="Internal note"
        hint="Saved with whichever button you use. Only administrators see it."
      >
        {(props) => (
          <Textarea
            {...props}
            rows={3}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        {status === "pending" ? (
          <Button
            size="sm"
            disabled={saving}
            onClick={() => save("under_review", "Report under review")}
          >
            Start review
          </Button>
        ) : null}
        {open ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={saving}
              onClick={() => save("resolved", "Report resolved")}
            >
              Resolve
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={saving}
              onClick={() => save("dismissed", "Report dismissed")}
            >
              Dismiss
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            disabled={saving}
            onClick={() => save("under_review", "Report reopened")}
          >
            Reopen
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={saving || !note.trim()}
          onClick={() => save(null, "Note added")}
        >
          Add note only
        </Button>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </div>
  );
}

/** Answers someone who asked for another look. */
export function ReviewControls({ target, reason }: { target: DecisionTarget; reason: string }) {
  const toast = useToast();
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const decline = () =>
    startSaving(async () => {
      const result = await declineReview({ type: target.type, id: target.id, note }).catch(
        unreachable,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast({ title: "The decision stays", tone: "success" });
      setDeclining(false);
    });

  return (
    <div className="flex flex-wrap gap-2">
      <Decisions target={target} reason={reason} reportId={null} />
      <Button size="sm" variant="ghost" onClick={() => setDeclining(true)}>
        Keep the decision
      </Button>
      <Dialog
        open={declining}
        onClose={() => setDeclining(false)}
        title="Keep the decision?"
        description={`The restriction on this ${targetNames[target.type]} stays. The owner is told, and can't ask again.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeclining(false)}>
              Cancel
            </Button>
            <Button onClick={decline} disabled={saving}>
              {saving ? "Saving…" : "Keep it"}
            </Button>
          </>
        }
      >
        <Field label="Internal note (optional)" error={error ?? undefined}>
          {(props) => (
            <Textarea
              {...props}
              rows={3}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      </Dialog>
    </div>
  );
}
