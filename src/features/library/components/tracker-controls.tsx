"use client";

import {
  Archive,
  ArchiveRestore,
  Camera,
  Heart,
  Loader2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  RotateCcw,
  Shapes,
  Trash2,
} from "lucide-react";
import type { Route } from "next";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { OnStage, PictureEdge } from "@/components/layout/on-stage";
import { Button, buttonClasses, iconButtonClasses, textLinkClasses } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/menu";
import { Photo } from "@/components/ui/photo";
import { useToast } from "@/components/ui/toast";
import {
  moveToTrash,
  restoreFromTrash,
  setArchived,
  setFavorite,
} from "@/features/library/actions";
import { itemLinkInfo } from "@/features/library/details";
import { isLibraryType } from "@/features/library/item-types";
import { youtubeId } from "@/features/library/links";
import {
  newItemCoverPath,
  setItemCover,
  setProgress,
  setRating,
} from "@/features/library/tracker-actions";
import { itemImage, thumbnailSize, type LibraryItem } from "@/features/library/types";
import { useEnrichmentRefresh } from "@/features/library/use-enrichment-refresh";
import { useReadAgain } from "@/features/library/use-read-again";
import { COVER_MAX, readImage, uploadToPath } from "@/features/library/upload";
import { ShareButton } from "@/features/publishing/components/share-button";
import type { Progress } from "@/features/reviews/components/your-take";
import { callSave } from "@/lib/call-action";
import { cn } from "@/lib/utils";
import { CollectionPicker } from "./collection-picker";
import { ItemCollections } from "./item-collections";
import { canReadAgain } from "./item-menu";
import { CreditOnPicture } from "./photo-credit";
import { TagEditor } from "./tag-editor";
import { usePlayer, VideoPlayer } from "./video-player";

const EditItemDialog = dynamic(() => import("./edit-item-dialog").then((m) => m.EditItemDialog));

/**
 * What the pages of saved recipes, places, films, shows, books and games have
 * in common: status, date and rating, favorite, picture, tags and collections.
 * Changes show at once and are confirmed by the server; a failure puts them
 * back.
 */

interface TrackerState extends Progress {
  favorite: boolean;
}

export function useTracker(item: LibraryItem) {
  const toast = useToast();
  useEnrichmentRefresh([item]);
  const [state, apply] = useOptimistic(
    {
      favorite: item.favorite,
      rating: item.rating,
      status: item.status,
      completedOn: item.completedOn,
    } satisfies TrackerState,
    (current: TrackerState, patch: Partial<TrackerState>) => ({ ...current, ...patch }),
  );

  const run = (
    patch: Partial<TrackerState>,
    action: () => Promise<{ ok: boolean; error?: string }>,
    success?: string,
  ) =>
    startTransition(async () => {
      apply(patch);
      const result = await callSave(action);
      if (!result.ok) {
        toast({ title: "That didn't save", description: result.error, tone: "error" });
      } else if (success) {
        toast({ title: success });
      }
    });

  return {
    ...state,
    setFavorite: (favorite: boolean) =>
      run(
        { favorite },
        () => setFavorite(item.id, favorite),
        favorite ? "Added to favorites" : undefined,
      ),
    /** Where they are with it, the day they finished it, or their rating. */
    change: (next: Partial<Progress>) => {
      if (next.rating !== undefined) {
        const { rating } = next;
        run({ rating }, () => setRating(item.id, rating));
      }
      if (next.status !== undefined || next.completedOn !== undefined) {
        const status = next.status ?? state.status;
        const completedOn = status === "completed" ? (next.completedOn ?? null) : null;
        run({ status, completedOn }, () =>
          setProgress(item.id, status === "completed" ? { status, completedOn } : { status }),
        );
      }
    },
  };
}

export type Tracker = ReturnType<typeof useTracker>;

const MAX_COVER_INPUT = 20 * 1024 * 1024;

/** Upload a new cover photo; it replaces the current preview. */
export function useCoverUpload(item: LibraryItem) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    if (
      !/^image\/(jpeg|png|webp|gif|heic|heif|avif)$/.test(file.type) ||
      file.size > MAX_COVER_INPUT
    ) {
      toast({
        title: "That image can't be used",
        description: "Choose a JPEG, PNG or WebP photo under 20 MB.",
        tone: "error",
      });
      return;
    }
    setBusy(true);
    try {
      const image = await readImage(file, COVER_MAX);
      if (!image?.thumbnail) throw new Error("This image couldn't be read. Try a JPEG or PNG.");
      const ext = image.thumbnail.type === "image/webp" ? "webp" : "jpg";
      const target = await newItemCoverPath(item.id, ext);
      if (!target.ok) throw new Error(target.error);
      await uploadToPath(target.path, image.thumbnail);
      const result = await setItemCover(item.id, target.path, {
        width: image.width,
        height: image.height,
      });
      if (!result.ok) throw new Error(result.error);
      toast({ title: "Cover photo updated" });
    } catch (error) {
      toast({
        title: "Couldn't use that picture",
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const field = (
    <input
      ref={input}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void upload(file);
      }}
    />
  );
  return { busy, choose: () => input.current?.click(), field };
}

/** Pictures are shown on the stage at most this many times larger than they are. */
const ENLARGED_MAX = 1.6;

/**
 * The picture on the stage of the page. Without one, its place offers to add
 * one; the menu changes it afterwards. Of a video, like a recipe that's cooked
 * in one, it plays.
 */
export function DetailPicture({
  item,
  cover,
  alt = "",
  ratio,
  sizes = "(min-width: 1024px) 55vw, 100vw",
  credit,
  placeholder,
}: {
  item: LibraryItem;
  cover: ReturnType<typeof useCoverUpload>;
  alt?: string;
  ratio: number;
  sizes?: string;
  /** Whose photo it is, where that has to be said. */
  credit?: { text: string; url: string | null } | null;
  /** What stands in for it. */
  placeholder: ReactNode;
}) {
  const image = itemImage(item);
  // A picture on another site may be gone by now.
  const [broken, setBroken] = useState<string | null>(null);
  const { playing, play } = usePlayer();
  const address = item.canonicalUrl ?? item.originalUrl;
  const video = address && ratio > 1 ? youtubeId(address) : null;
  if (video && !cover.busy) {
    return (
      <VideoPlayer
        id={video}
        title={item.title}
        picture={<Photo src={image} fill preload sizes={sizes} className="object-cover" />}
        startsAt={itemLinkInfo(item).startSeconds ?? 0}
        playing={playing}
        onPlay={play}
      />
    );
  }
  const size = thumbnailSize(item);
  return (
    <OnStage ratio={ratio} widest={size ? `${size.width * ENLARGED_MAX}px` : undefined}>
      {image && image !== broken ? (
        <>
          <Photo
            src={image}
            alt={alt}
            fill
            preload
            sizes={sizes}
            onError={() => setBroken(image)}
            className="object-cover"
          />
          <PictureEdge />
          {credit ? <CreditOnPicture credit={credit} /> : null}
        </>
      ) : (
        <button
          type="button"
          onClick={cover.choose}
          disabled={cover.busy}
          className="flex size-full flex-col items-center justify-center gap-2 p-4 text-center text-ink-muted transition-colors hover:text-ink"
        >
          {placeholder}
          <span className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium">
            <Camera className="size-4" aria-hidden />
            Add a picture
          </span>
        </button>
      )}
      {cover.busy ? (
        <span
          role="status"
          className="absolute inset-0 flex items-center justify-center gap-2 bg-canvas/80 text-sm font-medium text-ink"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Uploading…
        </span>
      ) : null}
    </OnStage>
  );
}

/** A part of the page that has nothing in it yet, and the way to fill it. */
export function EmptyPart({
  text,
  action,
  onAction,
}: {
  text: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <p className="mt-3 text-sm leading-relaxed text-ink-muted">
      {text}{" "}
      <button type="button" onClick={onAction} className={textLinkClasses}>
        {action}
      </button>
    </p>
  );
}

/** The collections it's in, and its tags. */
export function OrganizeSection({ item }: { item: LibraryItem }) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <ItemCollections item={item} onAdd={() => setPicking(true)} />
      <TagEditor item={item} />
      <CollectionPicker item={picking ? item : null} onClose={() => setPicking(false)} />
    </>
  );
}

/** What can be done to it, in the bar above: favorite, share, edit, and the rest in a menu. */
export function DetailActions({
  tracker,
  ...menu
}: Parameters<typeof DetailMenu>[0] & { tracker: Tracker }) {
  const { item, onEdit } = menu;
  return (
    <>
      <button
        type="button"
        aria-pressed={tracker.favorite}
        aria-label={
          tracker.favorite
            ? `Remove ${item.title} from favorites`
            : `Add ${item.title} to favorites`
        }
        onClick={() => tracker.setFavorite(!tracker.favorite)}
        className={iconButtonClasses()}
      >
        <Heart className={cn(tracker.favorite && "fill-accent text-accent")} aria-hidden />
      </button>
      <ShareButton item={item} />
      <Button variant="ghost" onClick={onEdit} className="max-sm:px-2.5">
        <Pencil className="max-sm:size-[1.125rem]" aria-hidden />
        <span className="max-sm:sr-only">Edit</span>
      </Button>
      <DetailMenu {...menu} />
    </>
  );
}

/** Its picture, reading its page again, archive and trash. */
function DetailMenu({
  item,
  noun,
  backHref,
  onCover,
}: {
  item: LibraryItem;
  noun: string;
  backHref: Route;
  onEdit: () => void;
  /** Where it can have a picture of someone's own choosing. */
  onCover?: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const { readAgain } = useReadAgain(item.id);
  const [, startAction] = useTransition();
  const [refiling, setRefiling] = useState(false);

  const archive = (archived: boolean) =>
    startAction(async () => {
      const result = await callSave(() => setArchived(item.id, archived));
      toast(
        result.ok
          ? { title: archived ? `Archived this ${noun}` : "Out of the archive" }
          : { title: "That didn't work", description: result.error, tone: "error" },
      );
    });

  const trash = () =>
    startAction(async () => {
      const result = await callSave(() => moveToTrash(item.id));
      if (!result.ok) {
        toast({ title: "That didn't work", description: result.error, tone: "error" });
        return;
      }
      toast({ title: "Moved to Trash", description: "You can restore it from Trash." });
      router.push(backHref);
    });

  const menu = (
    <DropdownMenu
      label={`${item.title} options`}
      items={[
        ...(onCover
          ? [
              {
                label: itemImage(item) ? "Change the picture" : "Add a picture",
                icon: Camera,
                onSelect: onCover,
              },
            ]
          : []),
        ...(canReadAgain(item)
          ? [{ label: "Read details again", icon: RefreshCw, onSelect: readAgain }]
          : []),
        // A link that was taken for something it isn't, and is on the wrong shelf now.
        ...(isLibraryType(item.type) && item.origin !== "library"
          ? [{ label: `Not a ${noun}?`, icon: Shapes, onSelect: () => setRefiling(true) }]
          : []),
        item.archivedAt
          ? { label: "Unarchive", icon: ArchiveRestore, onSelect: () => archive(false) }
          : { label: "Archive", icon: Archive, onSelect: () => archive(true) },
        { label: "Move to Trash", icon: Trash2, tone: "danger", onSelect: trash },
      ]}
      renderTrigger={(props) => (
        <button
          {...props}
          type="button"
          aria-label={`More options for ${item.title}`}
          className={iconButtonClasses()}
        >
          <MoreHorizontal aria-hidden />
        </button>
      )}
    />
  );
  return (
    <>
      {menu}
      {refiling ? <EditItemDialog item={item} onClose={() => setRefiling(false)} /> : null}
    </>
  );
}

/** Restore an item from Trash, from its own page. */
export function RestoreButton({ item }: { item: LibraryItem }) {
  const toast = useToast();
  const [pending, startAction] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startAction(async () => {
          const result = await callSave(() => restoreFromTrash(item.id));
          toast(
            result.ok
              ? { title: "Restored", description: "It's back where it was." }
              : { title: "That didn't work", description: result.error, tone: "error" },
          );
        })
      }
      className={buttonClasses({ variant: "primary", size: "md" })}
    >
      <RotateCcw aria-hidden />
      Restore
    </button>
  );
}
