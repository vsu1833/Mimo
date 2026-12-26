"use client";

import { ChevronDown, Loader2 } from "lucide-react";
import { useTransition } from "react";
import { Button, textLinkClasses } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/menu";
import { useShare } from "@/components/ui/share-button";
import { useToast } from "@/components/ui/toast";
import { useAudience } from "@/features/guides/components/audience";
import { guidePath } from "@/features/guides/types";
import type { CollectionSummary } from "@/features/library/data";
import { setCollectionVisibility } from "@/features/library/organize-actions";
import { VISIBILITIES, type Visibility } from "@/features/library/visibility";
import { callSave } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { visibilityWords } from "./visibility-mark";

type Switched = Pick<CollectionSummary, "id" | "name" | "slug">;

/**
 * Makes a collection public or private, and says what that did. One that was
 * just opened up asks what others may see of what's private in it, unless
 * that's what the page is for (`asks`).
 */
export function useSwitchVisibility({ id, name, slug }: Switched, asks = true) {
  const toast = useToast();
  const { copy } = useShare();
  const { choose } = useAudience();

  return async (to: Visibility) => {
    const result = await callSave(() => setCollectionVisibility(id, to));
    if (!result.ok) {
      toast({
        title: `Couldn't make it ${visibilityWords[to].label.toLowerCase()}`,
        description: result.error,
        tone: "error",
      });
    } else if (to === "private") {
      toast({
        title: `${name} is private now`,
        description: "It's off your profile, and only you can open it. Everything in it is kept.",
        tone: "success",
      });
    } else if (result.decide && asks) {
      choose({ id, name }, true);
    } else {
      toast({
        title: `${name} is public now`,
        description: "It's on your profile, and anyone can open it.",
        tone: "success",
        action: { label: "Copy link", onClick: () => void copy(guidePath(slug)) },
      });
    }
  };
}

/**
 * Says who can see a collection, and changes it. While that's being saved it
 * says how things still are: "Private" only shows once nobody else gets in.
 */
export function VisibilityControl({
  collection,
  asks,
}: {
  collection: Switched & Pick<CollectionSummary, "visibility">;
  asks?: boolean;
}) {
  const { visibility } = collection;
  const change = useSwitchVisibility(collection, asks);
  const [busy, startTransition] = useTransition();
  const { label, icon: Icon, who } = visibilityWords[visibility];

  const pick = (to: Visibility) => {
    if (to === visibility || busy) return;
    startTransition(() => change(to));
  };

  return (
    <DropdownMenu
      label="Who can see it"
      align="start"
      items={VISIBILITIES.map((value) => ({
        label: visibilityWords[value].label,
        icon: visibilityWords[value].icon,
        hint: visibilityWords[value].who,
        checked: value === visibility,
        onSelect: () => pick(value),
      }))}
      renderTrigger={(props) => (
        <Button
          {...props}
          variant="secondary"
          size="sm"
          aria-busy={busy}
          aria-label={`${label}: ${who.toLowerCase()} can see it. Change`}
        >
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Icon aria-hidden />}
          {label}
          <ChevronDown aria-hidden />
        </Button>
      )}
    />
  );
}

/** In a public collection: how much of it others see, and the way to change that. */
export function SeenByOthers({
  collection: { id, name, kind, itemCount },
  seen,
}: {
  collection: Pick<CollectionSummary, "id" | "name" | "kind" | "itemCount">;
  /** How many things others see in it. */
  seen: number;
}) {
  const { choose } = useAudience();
  if (!itemCount && !seen) return null;
  return (
    <p className="text-[0.8125rem] text-ink-muted">
      {!seen
        ? "Others don't see anything in it yet."
        : kind === "manual" && seen >= itemCount
          ? "Others see everything in it."
          : kind === "manual"
            ? `Others see ${seen} of ${pluralize(itemCount, "thing")}.`
            : `Others see ${pluralize(seen, "thing")} in it.`}{" "}
      <button type="button" className={textLinkClasses} onClick={() => choose({ id, name })}>
        Choose what others see
      </button>
    </p>
  );
}
