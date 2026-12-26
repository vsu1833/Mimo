"use client";

import { ShieldAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Day } from "@/components/ui/day";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { unreachable } from "@/lib/call-action";
import { requestReview } from "../actions";
import { reasonLabel, REVIEW_MESSAGE_MAX, restrictionText, type Restriction } from "../types";

/** What moderators have limited, why, and how to ask for another look. */
export function Restrictions({ restrictions }: { restrictions: Restriction[] }) {
  return (
    <ul className="grid gap-3">
      {restrictions.map((restriction) => (
        <li key={`${restriction.type}-${restriction.id}`}>
          <RestrictionCard restriction={restriction} />
        </li>
      ))}
    </ul>
  );
}

function RestrictionCard({ restriction }: { restriction: Restriction }) {
  const [asking, setAsking] = useState(false);
  return (
    <article className="rounded-card border border-line p-4">
      <div className="flex gap-3">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium break-words text-ink">
            {restriction.type === "profile" ? "Your account" : restriction.label}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            {restrictionText(restriction.type, restriction.level)}
          </p>
          <p className="mt-2 text-sm text-ink">
            <span className="text-ink-muted">Reason:</span> {reasonLabel(restriction.reason)}
          </p>
          {restriction.message ? (
            <p className="mt-1 text-sm break-words whitespace-pre-line text-ink">
              {restriction.message}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[0.8125rem] text-ink-muted">
              <Day at={restriction.createdAt} />
            </p>
            {restriction.review === "available" ? (
              <Button variant="secondary" size="sm" onClick={() => setAsking(true)}>
                Ask for a review
              </Button>
            ) : (
              <p className="text-[0.8125rem] font-medium text-ink-muted">
                {restriction.review === "pending"
                  ? "Review requested"
                  : "Reviewed again: the decision stays"}
              </p>
            )}
          </div>
        </div>
      </div>
      {asking ? <ReviewDialog restriction={restriction} onClose={() => setAsking(false)} /> : null}
    </article>
  );
}

function ReviewDialog({ restriction, onClose }: { restriction: Restriction; onClose: () => void }) {
  const toast = useToast();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();
  const [sending, startSending] = useTransition();
  const send = () => {
    if (!message.trim()) {
      setError("Tell us why you think this should change.");
      return;
    }
    startSending(async () => {
      const result = await requestReview({
        type: restriction.type,
        id: restriction.id,
        message,
      }).catch(unreachable);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast({ title: "Review requested", tone: "success" });
      onClose();
    });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Ask for a review"
      description="A moderator will look at this again. You can ask once, so include anything that helps. We'll let you know what they decide."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={send} disabled={sending}>
            {sending ? "Sending…" : "Send"}
          </Button>
        </>
      }
    >
      <Field label="Why should this change?" error={error}>
        {(props) => (
          <Textarea
            {...props}
            rows={4}
            data-autofocus
            maxLength={REVIEW_MESSAGE_MAX}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              setError(undefined);
            }}
          />
        )}
      </Field>
    </Dialog>
  );
}
