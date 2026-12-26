"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Day } from "@/components/ui/day";
import { Dialog } from "@/components/ui/dialog";
import { Photo } from "@/components/ui/photo";
import { itemInsights } from "@/features/library/details";
import { itemFacts } from "@/features/library/item-facts";
import { itemTypeMeta } from "@/features/library/item-types";
import { itemImage, originalFile, type LibraryItem } from "@/features/library/types";
import type { ItemMenuHandlers } from "./item-menu";

/** What something in Trash was, to decide whether to bring it back. */
export function TrashedItemDialog({
  item,
  onClose,
  handlers,
}: {
  item: LibraryItem | null;
  onClose: () => void;
  handlers: Pick<ItemMenuHandlers, "restore" | "confirmDeleteForever">;
}) {
  if (!item) return null;
  const words = item.description?.trim() || itemInsights(item).summary;
  const image = itemImage(item);
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={item.title}
      description={
        <>
          {[itemTypeMeta[item.type].label, ...itemFacts(item), originalFile(item)?.fileName]
            .filter(Boolean)
            .join(" · ")}
          {item.deletedAt ? (
            <>
              {" "}
              · Moved to Trash <Day at={item.deletedAt} />
            </>
          ) : null}
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={() => handlers.confirmDeleteForever(item)}>
            Delete forever
          </Button>
          <Button onClick={() => handlers.restore(item)}>
            <RotateCcw aria-hidden />
            Restore
          </Button>
        </>
      }
    >
      {image || words ? (
        <div className="grid gap-4 sm:flex sm:items-start">
          <Photo
            src={image}
            width={320}
            height={240}
            className="h-auto max-h-64 w-full shrink-0 rounded-card object-cover sm:w-56"
          />
          {words ? (
            <p className="max-h-80 min-w-0 flex-1 overflow-y-auto text-sm leading-relaxed break-words whitespace-pre-wrap text-ink-muted">
              {words}
            </p>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
