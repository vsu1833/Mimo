"use client";

import { Plus } from "lucide-react";
import { usePreviewNotice } from "@/components/feedback/use-preview-notice";

export function NewCollectionTile() {
  const notify = usePreviewNotice();
  return (
    <button
      type="button"
      onClick={() => notify("Creating collections")}
      className="group flex aspect-[4/3] flex-col items-center justify-center gap-3 rounded-card border border-dashed border-line-strong text-ink-muted transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-accent"
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-surface-muted transition-colors group-hover:bg-accent group-hover:text-accent-ink">
        <Plus className="size-5" aria-hidden />
      </span>
      <span className="text-sm font-medium">New collection</span>
    </button>
  );
}
