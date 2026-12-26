"use client";

import { Globe, Lock, Pencil, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { panelBlank, panelCard, PanelGroup } from "@/components/layout/panel";
import { Button, textLinkClasses } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { LibraryItem } from "@/features/library/types";
import { PublishDialog } from "@/features/publishing/components/publish-dialog";
import { recommendationPath } from "@/features/publishing/types";
import { callSave } from "@/lib/call-action";
import { useUnsavedWarning } from "@/lib/use-unsaved-warning";
import { saveReview } from "../actions";
import { REVIEW_MAX } from "../schema";
import { reviewQuestion, whatOthersSee } from "../words";
import { ShareSwitch } from "./share-switch";
import type { Progress } from "./your-take";

/**
 * What someone thinks of something in their library, on its own page: theirs
 * alone, or shared with Community. There's one text; what others read is this
 * one, so changing it here changes it there.
 */
export function YourReview({
  item,
  progress = item,
}: {
  item: LibraryItem;
  /** Where they are with it, as the page shows it right now. */
  progress?: Progress;
}) {
  const [writing, setWriting] = useState<{ share: boolean } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const post = item.publication?.status === "published" ? item.publication.id : null;
  const { review } = item;

  // There's nothing to say yet about something that's still on the list.
  if (!writing && !review && !post && progress.status === "saved" && !progress.rating) return null;

  return (
    <PanelGroup
      id="your-review"
      label={
        <>
          Your review
          <span className="inline-flex items-center gap-1 text-xs font-normal text-ink-subtle">
            {post ? (
              <>
                <Globe className="size-3" aria-hidden />
                Shared with Community
              </>
            ) : (
              <>
                <Lock className="size-3" aria-hidden />
                Only you see it
              </>
            )}
          </span>
        </>
      }
      aside={
        writing || !review ? null : (
          <>
            {post ? null : (
              <Button size="sm" variant="ghost" onClick={() => setWriting({ share: true })}>
                <Share2 aria-hidden />
                Share
              </Button>
            )}
            <Button
              ref={opener}
              size="sm"
              variant="ghost"
              onClick={() => setWriting({ share: Boolean(post) })}
              aria-label="Edit your review"
            >
              <Pencil aria-hidden />
              Edit
            </Button>
          </>
        )
      }
    >
      {writing ? (
        <Composer
          item={item}
          progress={progress}
          startShared={writing.share}
          onDone={() => {
            setWriting(null);
            requestAnimationFrame(() => opener.current?.focus());
          }}
        />
      ) : review ? (
        <div className={panelCard}>
          <p className="text-[0.9375rem] leading-relaxed text-pretty break-words whitespace-pre-wrap text-ink">
            {review}
          </p>
        </div>
      ) : (
        <button
          ref={opener}
          type="button"
          onClick={() => setWriting({ share: Boolean(post) })}
          className={panelBlank}
        >
          {reviewQuestion(item.type)}
        </button>
      )}

      {post && !writing ? (
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem]">
          <Link href={recommendationPath(post)} className={textLinkClasses}>
            View post
          </Link>
          <button type="button" onClick={() => setChoosing(true)} className={textLinkClasses}>
            Choose what others see
          </button>
        </p>
      ) : null}
      <PublishDialog
        target={choosing ? { itemId: item.id } : null}
        onClose={() => setChoosing(false)}
      />
    </PanelGroup>
  );
}

function Composer({
  item,
  progress,
  startShared,
  onDone,
}: {
  item: LibraryItem;
  progress: Progress;
  startShared: boolean;
  onDone: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const [text, setText] = useState(item.review ?? "");
  const [share, setShare] = useState(startShared);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const shared = item.publication?.status === "published";
  const written = text.trim();
  const dirty = written !== (item.review ?? "");
  useUnsavedWarning(dirty);

  const sees = whatOthersSee(
    item.type,
    { ...progress, review: Boolean(written) },
    item.publication
      ? { rating: item.publication.showsRating, experience: item.publication.showsExperience }
      : undefined,
  );
  // Taking everything back is always possible; sharing nothing isn't.
  const empty = share && !shared && !sees;

  async function save() {
    if (pending || empty) return;
    if (!dirty && share === shared) return onDone();
    setPending(true);
    setError(undefined);
    const result = await callSave(() => saveReview(item.id, { review: text, share }));
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
    const { post } = result;
    if (result.warning) {
      toast({
        tone: post ? "info" : "error",
        title: post ? "Shared with Community" : "It wasn't shared",
        description: result.warning,
        duration: 9000,
      });
    } else if (post && !shared) {
      toast({
        tone: "success",
        title: "Shared with Community",
        duration: 6000,
        action: { label: "View post", onClick: () => router.push(recommendationPath(post)) },
      });
    } else if (shared && !share) {
      toast({
        title: "Not shared any more",
        description: "Your review and rating are still here, just for you.",
      });
    }
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void save();
        } else if (event.key === "Escape" && !pending) {
          // Closes only this, and only if nothing would be lost.
          event.preventDefault();
          event.stopPropagation();
          if (!dirty) onDone();
        }
      }}
    >
      <Textarea
        autoFocus
        aria-label="Your review"
        rows={5}
        maxLength={REVIEW_MAX}
        placeholder={reviewQuestion(item.type)}
        value={text}
        disabled={pending}
        onChange={(event) => setText(event.target.value)}
        onFocus={(event) => {
          const { length } = event.target.value;
          event.target.setSelectionRange(length, length);
        }}
      />
      <ShareSwitch checked={share} onChange={setShare} sees={sees} disabled={pending} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={empty}
          aria-disabled={pending}
          aria-busy={pending}
        >
          {pending
            ? share && !shared
              ? "Sharing…"
              : "Saving…"
            : share && !shared
              ? "Save and share"
              : "Save"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
