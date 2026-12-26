"use client";

import { Archive, Ellipsis, Eye, FolderPlus, Heart, Pencil, Share } from "lucide-react";
import { usePreviewNotice } from "@/components/feedback/use-preview-notice";
import { iconButtonClasses } from "@/components/ui/button";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { cn } from "@/lib/utils";

/**
 * Compact contextual "..." menu for content cards. Library cards pass their own
 * working `entries`; sample content falls back to preview notices.
 */
export function CardActions({
  title,
  favorite = false,
  tone = "plain",
  onOpenDetail,
  entries,
  className,
}: {
  title: string;
  favorite?: boolean;
  tone?: "overlay" | "plain";
  onOpenDetail?: () => void;
  /** Menu entries that replace the sample-content defaults. */
  entries?: MenuEntry[];
  className?: string;
}) {
  const notify = usePreviewNotice();
  const variant = tone === "overlay" ? "overlay" : "ghost";

  const items: MenuEntry[] = entries ?? [
    ...(onOpenDetail ? [{ label: "View details", icon: Eye, onSelect: onOpenDetail }] : []),
    {
      label: favorite ? "Remove from favorites" : "Add to favorites",
      icon: Heart,
      onSelect: () => notify("Favoriting"),
    },
    { label: "Add to collection", icon: FolderPlus, onSelect: () => notify("Collections") },
    { label: "Share", icon: Share, onSelect: () => notify("Sharing") },
    { label: "Edit details", icon: Pencil, onSelect: () => notify("Editing") },
    { type: "separator" },
    { label: "Archive", icon: Archive, onSelect: () => notify("Archiving") },
  ];

  return (
    <div className={cn("inline-flex items-center", className)}>
      <DropdownMenu
        label={`Actions for ${title}`}
        items={items}
        renderTrigger={(props) => (
          <button
            {...props}
            type="button"
            aria-label={`More actions for ${title}`}
            className={iconButtonClasses({
              variant,
              size: "sm",
              className: "size-6 text-ink-subtle hover:text-ink [&_svg]:size-3.5",
            })}
          >
            <Ellipsis aria-hidden />
          </button>
        )}
      />
    </div>
  );
}

/** Subtle hover heart button overlaid on card imagery. */
export function CardFavoriteButton({
  title,
  favorite = false,
  onToggle,
  className,
}: {
  title: string;
  favorite?: boolean;
  /** Library items toggle for real; sample content shows a preview notice. */
  onToggle?: () => void;
  className?: string;
}) {
  const notify = usePreviewNotice();

  return (
    <button
      type="button"
      aria-label={favorite ? `Remove ${title} from favorites` : `Add ${title} to favorites`}
      aria-pressed={favorite}
      onClick={(event) => {
        event.stopPropagation();
        if (onToggle) onToggle();
        else notify("Favoriting");
      }}
      className={iconButtonClasses({
        variant: "overlay",
        size: "sm",
        className: cn(
          "size-8 transition-opacity duration-200 focus-visible:opacity-100 pointer-coarse:hidden pointer-fine:opacity-0 pointer-fine:group-hover/card:opacity-100",
          // A favorited item keeps its heart visible.
          favorite && onToggle && "pointer-coarse:inline-flex pointer-fine:opacity-100",
          className,
        ),
      })}
    >
      <Heart className={cn("size-3.5", favorite && "fill-accent text-accent")} aria-hidden />
    </button>
  );
}
