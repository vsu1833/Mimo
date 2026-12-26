"use client";

import { Ban, Flag, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { panelCard, panelLabel } from "@/components/layout/panel";
import { Avatar } from "@/components/ui/avatar";
import { Button, iconButtonClasses, textLinkClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Day } from "@/components/ui/day";
import { Textarea } from "@/components/ui/input";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { recommendationPath } from "@/features/publishing/types";
import { BlockDialog } from "@/features/safety/components/block-dialog";
import { ReportDialog } from "@/features/safety/components/report-dialog";
import { callAction } from "@/lib/call-action";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";
import { addComment, deleteComment, editComment, loadComments } from "../actions";
import { commentChanged, commentCounts, withOwnChanges } from "../stores";
import {
  COMMENT_MAX,
  commentLength,
  commentProblem,
  type CommentPage,
  type PublicComment,
} from "../types";

export interface CommentViewer {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  onboarded: boolean;
}

/** Characters left, shown once someone gets close to the limit. */
function Counter({ length }: { length: number }) {
  if (length < COMMENT_MAX * 0.8) return <span />;
  const left = COMMENT_MAX - length;
  return (
    <span className={cn("text-xs tabular-nums", left < 0 ? "text-danger" : "text-ink-subtle")}>
      {left < 0 ? `${-left} over the limit` : `${left} left`}
    </span>
  );
}

/** Ctrl/Cmd + Enter submits. */
function submitOnShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
}

/**
 * The conversation under a recommendation. Anyone can read it; people with a
 * finished profile can comment, edit or delete their own comments, and the
 * recommendation's owner can remove any comment on it. Comment text is
 * rendered as plain text, never HTML.
 */
export function CommentsSection({
  publicationId,
  title,
  initial,
  count: initialCount,
  viewer,
  isOwner,
}: {
  publicationId: string;
  title: string;
  /** The first of them, and when they were read. */
  initial: CommentPage & { at: number };
  count: number;
  /** The signed-in viewer, or null for visitors. */
  viewer: CommentViewer | null;
  /** Whether the viewer owns the recommendation (and may remove comments). */
  isOwner: boolean;
}) {
  const toast = useToast();
  const composerId = useId();
  const errorId = useId();
  const [comments, setComments] = useState(() =>
    withOwnChanges(publicationId, initial.comments, initial.at),
  );
  const [next, setNext] = useState(initial.next);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string; error: string | null } | null>(
    null,
  );
  const [confirming, setConfirming] = useState<PublicComment | null>(null);
  const [safety, setSafety] = useState<{
    kind: "report" | "block";
    comment: PublicComment;
  } | null>(null);
  const router = useRouter();
  const signInHref = `/login?next=${encodeURIComponent(recommendationPath(publicationId))}`;
  const [posting, startPosting] = useTransition();
  const [saving, startSaving] = useTransition();
  const [loading, startLoading] = useTransition();
  const count = commentCounts.useCount(publicationId, initialCount);

  const setCount = (value: number | null, delta: number) =>
    commentCounts.set(publicationId, value ?? count + delta);

  const post = (event: FormEvent) => {
    event.preventDefault();
    const problem = commentProblem(draft);
    if (problem) {
      setError(problem);
      return;
    }
    startPosting(async () => {
      const result = await callAction(() => addComment(publicationId, draft));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setDraft("");
      commentChanged(publicationId, result.comment.id, result.comment, result.at);
      setComments((current) => [
        ...current.filter((c) => c.id !== result.comment.id),
        result.comment,
      ]);
      setCount(result.count, 1);
    });
  };

  const saveEdit = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const problem = commentProblem(editing.text);
    if (problem) {
      setEditing({ ...editing, error: problem });
      return;
    }
    startSaving(async () => {
      const result = await callAction(() => editComment(editing.id, editing.text));
      if (!result.ok) {
        setEditing((current) => current && { ...current, error: result.error });
        return;
      }
      const before = comments.find((c) => c.id === editing.id);
      if (before) {
        const now = { ...before, body: result.body, editedAt: result.editedAt };
        commentChanged(publicationId, now.id, now, result.at);
        setComments((current) => current.map((c) => (c.id === now.id ? now : c)));
      }
      setEditing(null);
      toast({ title: "Comment updated", tone: "success" });
    });
  };

  const remove = (comment: PublicComment) =>
    startSaving(async () => {
      const result = await callAction(() => deleteComment(comment.id));
      setConfirming(null);
      if (!result.ok) {
        toast({ title: "That didn't work", description: result.error, tone: "error" });
        return;
      }
      commentChanged(publicationId, comment.id, null, result.at);
      setComments((current) => current.filter((c) => c.id !== comment.id));
      setCount(result.count, -1);
      toast({
        title: comment.author.username === viewer?.username ? "Comment deleted" : "Comment removed",
      });
    });

  const loadMore = () =>
    startLoading(async () => {
      const result = await callAction(() => loadComments(publicationId, next));
      if (!result.ok) {
        toast({ title: "Couldn't load more", description: result.error, tone: "error" });
        return;
      }
      setComments((current) => {
        const seen = new Set(current.map((c) => c.id));
        return [...current, ...result.comments.filter((c) => !seen.has(c.id))];
      });
      setNext(result.next);
    });

  // A link to one comment (from a notification) may point past the first page:
  // load up to it, then go there.
  const linked = useRef(false);
  useEffect(() => {
    const id = /^#comment-([0-9a-f-]{36})$/.exec(window.location.hash)?.[1];
    if (linked.current || !id) return;
    linked.current = true;
    if (initial.comments.some((comment) => comment.id === id)) return;
    void (async () => {
      const found = [...initial.comments];
      let cursor = initial.next;
      for (let page = 0; cursor && page < 10 && !found.some((c) => c.id === id); page++) {
        const result = await callAction(() => loadComments(publicationId, cursor));
        if (!result.ok) return;
        found.push(...result.comments);
        cursor = result.next;
      }
      if (!found.some((comment) => comment.id === id)) return;
      setComments((current) => {
        const known = new Set(found.map((comment) => comment.id));
        return [...found, ...current.filter((comment) => !known.has(comment.id))];
      });
      setNext(cursor);
      requestAnimationFrame(() =>
        document.getElementById(`comment-${id}`)?.scrollIntoView({ block: "center" }),
      );
    })();
  }, [initial, publicationId]);

  const menuFor = (comment: PublicComment): MenuEntry[] => {
    const own = comment.author.username === viewer?.username;
    if (own) {
      return [
        {
          label: "Edit",
          icon: Pencil,
          onSelect: () => setEditing({ id: comment.id, text: comment.body, error: null }),
        },
        { label: "Delete", icon: Trash2, tone: "danger", onSelect: () => setConfirming(comment) },
      ];
    }
    const report: MenuEntry = {
      label: "Report comment",
      icon: Flag,
      onSelect: () =>
        viewer ? setSafety({ kind: "report", comment }) : router.push(signInHref as Route),
    };
    if (!viewer) return [report];
    return [
      report,
      {
        label: `Block @${comment.author.username}`,
        icon: Ban,
        onSelect: () => setSafety({ kind: "block", comment }),
      },
      ...(isOwner
        ? ([
            {
              label: "Remove comment",
              icon: Trash2,
              tone: "danger",
              onSelect: () => setConfirming(comment),
            },
          ] satisfies MenuEntry[])
        : []),
    ];
  };

  return (
    <section
      id="comments"
      aria-labelledby="comments-heading"
      className="min-w-0 scroll-mt-20 lg:scroll-mt-6"
    >
      <h2 id="comments-heading" className={cn(panelLabel, "flex min-h-7 items-center gap-1.5")}>
        Comments
        {count > 0 ? (
          <span className="font-normal text-ink-subtle tabular-nums">{formatCount(count)}</span>
        ) : null}
      </h2>

      {viewer?.onboarded ? (
        <form onSubmit={post} className="mt-2 flex gap-3" aria-label="Add a comment">
          <Avatar name={viewer.displayName} src={viewer.avatarUrl} size="sm" className="mt-1" />
          <div className="min-w-0 flex-1">
            <label htmlFor={composerId} className="sr-only">
              Add a comment on {title}
            </label>
            <Textarea
              id={composerId}
              rows={1}
              value={draft}
              placeholder="Add a comment…"
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? errorId : undefined}
              onChange={(event) => {
                setDraft(event.target.value);
                if (error) setError(null);
              }}
              onKeyDown={submitOnShortcut}
              className="field-sizing-content max-h-72 min-h-10 resize-none py-2 pointer-coarse:min-h-11"
            />
            {error ? (
              <p id={errorId} role="alert" className="mt-1.5 text-sm text-danger">
                {error}
              </p>
            ) : null}
            {draft.trim() ? (
              <div className="mt-2 flex items-center justify-between gap-3">
                <Counter length={commentLength(draft)} />
                <Button type="submit" size="sm" disabled={posting}>
                  {posting ? "Posting…" : "Post"}
                </Button>
              </div>
            ) : null}
          </div>
        </form>
      ) : (
        <p className="mt-2 text-sm text-ink-muted">
          {viewer ? (
            <>
              <Link href="/onboarding" className={textLinkClasses}>
                Finish setting up your profile
              </Link>{" "}
              to join in.
            </>
          ) : (
            <>
              <Link href={signInHref as Route} className={textLinkClasses}>
                Log in
              </Link>{" "}
              to join in.
            </>
          )}
        </p>
      )}

      {comments.length ? (
        <ol className="mt-4 grid gap-2" aria-label="Comments">
          {comments.map((comment) => {
            const items = menuFor(comment);
            const profileHref = `/u/${comment.author.username}` as Route;
            const isEditing = editing?.id === comment.id;
            return (
              <li
                key={comment.id}
                id={`comment-${comment.id}`}
                className={cn(
                  panelCard,
                  "flex min-w-0 scroll-mt-20 gap-3 target:bg-surface-muted lg:scroll-mt-6",
                )}
                data-comment={comment.id}
              >
                <Link href={profileHref} tabIndex={-1} aria-hidden className="mt-0.5 shrink-0">
                  <Avatar
                    name={comment.author.displayName}
                    src={comment.author.avatarUrl}
                    size="sm"
                  />
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
                    <Link
                      href={profileHref}
                      className="font-bold text-ink underline-offset-4 hover:underline"
                    >
                      {comment.author.displayName}
                    </Link>
                    <span className="min-w-0 text-xs break-words text-ink-subtle">
                      @{comment.author.username} · <Day at={comment.createdAt} />
                      {comment.editedAt ? " · edited" : null}
                    </span>
                  </div>
                  {isEditing ? (
                    <form onSubmit={saveEdit} className="mt-2" aria-label="Edit comment">
                      <label htmlFor={`${composerId}-edit`} className="sr-only">
                        Edit your comment
                      </label>
                      <Textarea
                        id={`${composerId}-edit`}
                        rows={3}
                        value={editing.text}
                        autoFocus
                        aria-invalid={Boolean(editing.error) || undefined}
                        onChange={(event) =>
                          setEditing({ ...editing, text: event.target.value, error: null })
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Escape") setEditing(null);
                          submitOnShortcut(event);
                        }}
                      />
                      {editing.error ? (
                        <p role="alert" className="mt-1.5 text-sm text-danger">
                          {editing.error}
                        </p>
                      ) : null}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <Counter length={commentLength(editing.text)} />
                        <span className="flex gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditing(null)}
                          >
                            Cancel
                          </Button>
                          <Button type="submit" size="sm" disabled={saving || !editing.text.trim()}>
                            {saving ? "Saving…" : "Save"}
                          </Button>
                        </span>
                      </div>
                    </form>
                  ) : (
                    <p className="mt-1 text-sm leading-relaxed break-words whitespace-pre-line text-ink-muted">
                      {comment.body}
                    </p>
                  )}
                </div>
                {items.length && !isEditing ? (
                  <DropdownMenu
                    label={`Options for ${comment.author.displayName}'s comment`}
                    items={items}
                    renderTrigger={(props) => (
                      <button
                        type="button"
                        {...props}
                        aria-label={`Options for ${comment.author.displayName}'s comment`}
                        className={cn(
                          iconButtonClasses({ size: "sm", variant: "ghost" }),
                          "-mt-1 shrink-0",
                        )}
                      >
                        <MoreHorizontal aria-hidden />
                      </button>
                    )}
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-ink-muted">Nobody has said anything yet.</p>
      )}

      {next ? (
        <div className="mt-6">
          <Button variant="secondary" size="sm" onClick={loadMore} disabled={loading}>
            {loading ? "Loading…" : "Show more comments"}
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        onConfirm={() => confirming && remove(confirming)}
        title={
          confirming && confirming.author.username !== viewer?.username
            ? "Remove this comment?"
            : "Delete your comment?"
        }
        description={
          confirming && confirming.author.username !== viewer?.username
            ? `It will be removed from your post for everyone. ${confirming.author.displayName} won't be notified.`
            : "It will be removed for everyone. This can't be undone."
        }
        confirmLabel={
          confirming && confirming.author.username !== viewer?.username ? "Remove" : "Delete"
        }
        tone="danger"
      />
      {safety ? (
        <>
          <ReportDialog
            open={safety.kind === "report"}
            onClose={() => setSafety(null)}
            target={{ type: "comment", id: safety.comment.id, name: safety.comment.body }}
          />
          <BlockDialog
            open={safety.kind === "block"}
            onClose={() => setSafety(null)}
            person={safety.comment.author}
            onBlocked={() => {
              const { username } = safety.comment.author;
              setComments((current) => current.filter((c) => c.author.username !== username));
            }}
          />
        </>
      ) : null}
    </section>
  );
}
