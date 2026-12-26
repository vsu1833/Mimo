"use client";

import { Globe } from "lucide-react";
import { useEffect, useRef } from "react";
import { Field, Textarea } from "@/components/ui/input";
import type { LibraryType } from "@/features/library/item-types";
import { ShareSwitch } from "@/features/reviews/components/share-switch";
import { YourTake } from "@/features/reviews/components/your-take";
import { REVIEW_MAX } from "@/features/reviews/schema";
import { reviewQuestion, whatOthersSee } from "@/features/reviews/words";
import type { TakeState } from "../use-take";

/**
 * Where someone is with what they're adding. Usually it's only for the list,
 * and there's nothing to do here; once they've been through it, they can say
 * what they think in the same go.
 */
export function TakePart({
  type,
  state,
  disabled,
}: {
  type: LibraryType;
  state: TakeState;
  disabled?: boolean;
}) {
  const { take, change } = state;
  const been = take.status !== "saved";
  const part = useRef<HTMLDivElement>(null);
  const asked = useRef(been);
  useEffect(() => {
    // What just appeared may be below the fold of the window.
    if (been && !asked.current) part.current?.scrollIntoView({ block: "nearest" });
    asked.current = been;
  }, [been]);

  return (
    <div ref={part} className="grid scroll-mb-4 gap-4 border-t border-line pt-4">
      <YourTake type={type} value={take} onChange={change} disabled={disabled} />
      {been ? (
        <>
          <Field label="Your review (optional)">
            {(field) => (
              <Textarea
                {...field}
                rows={3}
                maxLength={REVIEW_MAX}
                placeholder={reviewQuestion(type)}
                value={take.review}
                disabled={disabled}
                onChange={(event) => change({ review: event.target.value })}
              />
            )}
          </Field>
          <ShareSwitch
            checked={take.share}
            onChange={(share) => change({ share })}
            sees={whatOthersSee(type, { ...take, review: Boolean(take.review.trim()) })}
            disabled={disabled}
          />
        </>
      ) : null}
    </div>
  );
}

/** What saving does now: "Save movie", or also sharing what they think of it. */
export function takeFooter({ take }: TakeState, noun: string) {
  const shares = take.status !== "saved" && take.share;
  return {
    label: shares ? "Save and share" : `Save ${noun}`,
    pendingLabel: shares ? "Sharing…" : "Saving…",
    // Sharing nothing isn't sharing.
    disabled: shares && !take.rating && !take.review.trim(),
    children: shares ? (
      <p className="flex items-center gap-1.5 text-ink-muted max-sm:hidden">
        <Globe className="size-3.5 shrink-0" aria-hidden />
        Everyone can see what you share.
      </p>
    ) : undefined,
  };
}
