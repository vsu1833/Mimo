"use client";

import { Sparkles } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { applySuggestedType } from "@/features/enrichment/actions";
import { itemInsights } from "@/features/library/details";
import { isItemType, itemTypeMeta, type ItemType } from "@/features/library/item-types";
import type { LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";

/** What something seems to be, if that's not how it was saved: a screenshot of a recipe is a recipe. */
export function suggestedType(item: LibraryItem): ItemType | null {
  const { suggestedType: type, confidence } = itemInsights(item);
  return isItemType(type) &&
    type !== item.type &&
    !item.lockedFields.includes("type") &&
    (confidence ?? 0) >= 0.6
    ? type
    : null;
}

/** Offers to keep it as that instead. */
export function TypeSuggestion({ item, type }: { item: LibraryItem; type: ItemType }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const { label, plural } = itemTypeMeta[type];
  const move = () =>
    start(async () => {
      const result = await callSave(() => applySuggestedType(item.id, type));
      toast(
        result.ok
          ? { title: `Moved to ${plural}`, tone: "success" }
          : { title: "That didn't work", description: result.error, tone: "error" },
      );
    });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control border border-line bg-surface p-3 text-sm">
      <Sparkles className="size-4 shrink-0 text-ink-subtle" aria-hidden />
      <p className="min-w-0 flex-1 text-ink-muted">
        This looks like {/^[aeiou]/i.test(label) ? "an" : "a"}{" "}
        <span className="font-medium text-ink">
          {/^(TV|PDF)/.test(label) ? label : label.toLowerCase()}
        </span>
        .
      </p>
      <Button variant="secondary" size="sm" disabled={pending} onClick={move}>
        Move to {plural}
      </Button>
    </div>
  );
}
