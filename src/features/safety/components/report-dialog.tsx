"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { unreachable } from "@/lib/call-action";
import { pagesOutdated } from "@/lib/kept-pages";
import { cn } from "@/lib/utils";
import { submitReport } from "../actions";
import {
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  reportProblem,
  targetNames,
  type ReportReason,
  type ReportTarget,
} from "../types";

/** Reports one thing: pick a reason, add anything useful, send. */
export function ReportDialog({
  target,
  open,
  onClose,
}: {
  target: ReportTarget;
  open: boolean;
  onClose: () => void;
}) {
  // Remounted each time it opens, so it never starts with an old report in it.
  return open ? <OpenReportDialog target={target} onClose={onClose} /> : null;
}

function OpenReportDialog({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const groupId = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<"new" | "duplicate" | null>(null);
  const [sending, startSending] = useTransition();
  const name = targetNames[target.type];

  const send = () => {
    const problem = reportProblem(reason, details);
    if (problem || !reason) {
      setError(problem);
      return;
    }
    setError(null);
    startSending(async () => {
      const result = await submitReport({
        type: target.type,
        id: target.id,
        reason,
        details,
      }).catch(unreachable);
      if (result.ok) {
        setSent(result.duplicate ? "duplicate" : "new");
        pagesOutdated();
      } else setError(result.error);
    });
  };

  if (sent) {
    return (
      <Dialog
        open
        onClose={onClose}
        size="sm"
        title={sent === "new" ? "Thanks for telling us" : "You've already reported this"}
        footer={<Button onClick={onClose}>Done</Button>}
      >
        <p className="text-sm leading-relaxed text-ink-muted">
          {sent === "new"
            ? "A person will look at your report and decide what to do. "
            : "Your earlier report is still open, so there's no need to send another. "}
          You can see where it is in Settings, under Your reports. We never tell anyone who reported
          them.
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Report this ${name}`}
      description={
        <>
          <span className="line-clamp-2 break-words">{target.name}</span>
          <span className="mt-1 block">
            {target.type === "profile" ? "They" : "The person who shared it"} won&rsquo;t know it
            was you.
          </span>
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={send} disabled={sending}>
            {sending ? "Sending…" : "Send report"}
          </Button>
        </>
      }
    >
      <fieldset className="grid">
        <legend className="mb-2 text-sm font-medium text-ink">What&rsquo;s wrong?</legend>
        {REPORT_REASONS.map((option) => (
          <label
            key={option.id}
            className={cn(
              "-mx-3 flex cursor-pointer items-start gap-3 rounded-control px-3 py-2 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-ink",
              reason === option.id ? "bg-surface-muted" : "hover:bg-surface-muted/60",
            )}
          >
            <input
              type="radio"
              name={`${groupId}-reason`}
              value={option.id}
              checked={reason === option.id}
              onChange={() => {
                setReason(option.id);
                setError(null);
              }}
              className="mt-0.5 size-4 shrink-0 accent-ink"
            />
            <span className="min-w-0">
              <span className="block text-sm text-ink">{option.label}</span>
              <span className="block text-[0.8125rem] text-ink-muted">{option.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Field
        className="mt-5"
        label={reason === "other" ? "What's wrong?" : "Anything else we should know? (optional)"}
        hint={
          details.length > REPORT_DETAILS_MAX * 0.8
            ? `${REPORT_DETAILS_MAX - details.length} characters left`
            : undefined
        }
      >
        {(props) => (
          <Textarea
            {...props}
            rows={3}
            maxLength={REPORT_DETAILS_MAX}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
          />
        )}
      </Field>
      <p className="mt-3 text-[0.8125rem] leading-relaxed text-ink-muted">
        Reports are read by a person. Sending one doesn&rsquo;t remove anything by itself.
      </p>
      {error ? (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      ) : null}
    </Dialog>
  );
}
