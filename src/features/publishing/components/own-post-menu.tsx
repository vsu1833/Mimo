"use client";

import {
  Copy,
  Ellipsis,
  ExternalLink,
  EyeOff,
  Globe,
  LayoutGrid,
  Library,
  MapPin,
  Pencil,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { IconButton } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { OWN_POSTS_PATH } from "@/features/community/paths";
import { itemHref } from "@/features/library/item-href";
import { isLibraryType } from "@/features/library/item-types";
import { setFeatured } from "@/features/social/actions";
import { TASTE_BOARD_MAX } from "@/features/social/people";
import { callAction } from "@/lib/call-action";
import { deletePublication, setPublicationStatus } from "../actions";
import { recommendationPath, type OwnPublication } from "../types";
import { useShareLink } from "../use-share-link";
import { LocationSharingDialog } from "./location-sharing";
import { PublishDialog } from "./publish-dialog";

/**
 * What someone can do with a post of theirs, from its own page and from the
 * list of them all. None of it takes anything away from their library.
 */
export function useOwnPosts({
  featured,
  onGone,
}: {
  /** How many posts are on their Taste Board. */
  featured: number;
  /** After one was taken back or deleted, where its page can't be shown any more. */
  onGone?: () => void;
}): { entries: (post: OwnPublication, onItsPage?: boolean) => MenuEntry[]; dialogs: ReactNode } {
  const toast = useToast();
  const router = useRouter();
  const { copy } = useShareLink();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<OwnPublication | null>(null);
  const [locating, setLocating] = useState<string | null>(null);
  const [, startAction] = useTransition();

  const change = (
    act: () => Promise<{ ok: true } | { ok: false; error: string }>,
    done: Parameters<typeof toast>[0],
    after?: () => void,
  ) =>
    startAction(async () => {
      const result = await callAction(act);
      if (!result.ok) {
        toast({ title: "That didn't work", description: result.error, tone: "error" });
        return;
      }
      toast(done);
      after?.();
    });

  const setStatus = ({ id }: OwnPublication, status: OwnPublication["status"]) =>
    status === "published"
      ? change(() => setPublicationStatus(id, status), {
          title: "Shared again",
          description: "It's back in Community and on your profile.",
          tone: "success",
        })
      : change(
          () => setPublicationStatus(id, status),
          {
            title: "Removed from Community",
            description: "Nobody else can see it now. Your review is still in your library.",
          },
          onGone,
        );

  const feature = ({ id }: OwnPublication, on: boolean) =>
    change(
      () => setFeatured(id, on),
      on
        ? {
            title: "Added to your Taste Board",
            description: "It's featured on your public profile.",
            tone: "success",
          }
        : { title: "Removed from your Taste Board" },
    );

  function entries(post: OwnPublication, onItsPage = false): MenuEntry[] {
    const live = post.status === "published";
    const onBoard = post.featuredPosition !== null;
    const full = featured >= TASTE_BOARD_MAX;
    const { itemId } = post;
    return [
      ...(live && !onItsPage
        ? [
            {
              label: "View post",
              icon: ExternalLink,
              onSelect: () => router.push(recommendationPath(post.id)),
            },
            { label: "Copy link", icon: Copy, onSelect: () => copy(post.id) },
          ]
        : []),
      { label: "Edit", icon: Pencil, onSelect: () => setEditing(post.id) },
      ...(itemId
        ? [
            {
              label: isLibraryType(post.type) ? "Open in My Library" : "Open in Saved",
              icon: Library,
              onSelect: () => router.push(itemHref(post.type, itemId)),
            },
          ]
        : []),
      ...(post.type === "place"
        ? [{ label: "Map location…", icon: MapPin, onSelect: () => setLocating(post.id) }]
        : []),
      ...(live
        ? [
            onBoard
              ? {
                  label: "Remove from Taste Board",
                  icon: LayoutGrid,
                  onSelect: () => feature(post, false),
                }
              : {
                  label: "Add to Taste Board",
                  icon: LayoutGrid,
                  disabled: full,
                  hint: full ? "Board full" : undefined,
                  onSelect: () => feature(post, true),
                },
          ]
        : []),
      live
        ? {
            label: "Remove from Community",
            icon: EyeOff,
            onSelect: () => setStatus(post, "unpublished"),
          }
        : { label: "Share again", icon: Globe, onSelect: () => setStatus(post, "published") },
      { type: "separator" },
      {
        label: "Delete post",
        icon: Trash2,
        tone: "danger",
        onSelect: () => setDeleting(post),
      },
    ];
  }

  const dialogs = (
    <>
      <PublishDialog
        target={editing ? { publicationId: editing } : null}
        onClose={() => setEditing(null)}
      />
      <LocationSharingDialog publicationId={locating} onClose={() => setLocating(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          change(
            () => deletePublication(deleting.id),
            {
              title: "Post deleted",
              description: "What it was about is still yours, unchanged.",
            },
            onGone,
          )
        }
        title="Delete this post?"
        description={
          deleting
            ? `Your post about “${deleting.title}” is deleted for good, with its likes and comments. What's in your library stays, with your review and rating.`
            : undefined
        }
        confirmLabel="Delete post"
        tone="danger"
      />
    </>
  );

  return { entries, dialogs };
}

/** On the post's own page: everything its author can do with it. */
export function OwnPostMenu({ post, featured }: { post: OwnPublication; featured: number }) {
  const router = useRouter();
  const { entries, dialogs } = useOwnPosts({
    featured,
    onGone: () => router.replace(OWN_POSTS_PATH),
  });
  return (
    <>
      <DropdownMenu
        label="Your post"
        items={entries(post, true)}
        renderTrigger={(props) => (
          <IconButton {...props} label="Options for your post">
            <Ellipsis aria-hidden />
          </IconButton>
        )}
      />
      {dialogs}
    </>
  );
}
