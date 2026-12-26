"use client";

import dynamic from "next/dynamic";
import { DialogPanel, DialogSurface } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { PublishTarget } from "./publish-form";

const TITLE = "Share with Community";

function Waiting() {
  return (
    <DialogPanel
      title={TITLE}
      description="Only what you see here becomes public. What you saved stays private."
    >
      <div role="status" aria-label="Getting it ready" className="grid gap-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    </DialogPanel>
  );
}

// A large form most visits never open.
const PublishSteps = dynamic(() => import("./publish-form").then((m) => m.PublishSteps), {
  loading: Waiting,
});

export type { PublishTarget };

/**
 * Share a saved item with Community, or edit the post. The owner sees exactly
 * what will be public (live preview) and picks each part; nothing is public
 * until they press Share.
 */
export function PublishDialog({
  target,
  onClose,
}: {
  target: PublishTarget | null;
  onClose: () => void;
}) {
  const key = target ? ("itemId" in target ? target.itemId : target.publicationId) : "closed";
  return (
    <DialogSurface open={Boolean(target)} onClose={onClose} size="lg" described>
      {target ? (
        <PublishSteps key={key} target={target} onClose={onClose} waiting={<Waiting />} />
      ) : null}
    </DialogSurface>
  );
}
