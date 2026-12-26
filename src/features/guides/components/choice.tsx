import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { textLinkClasses } from "@/components/ui/button";
import { itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { cn } from "@/lib/utils";
import type { ShareThing } from "../types";
import { RecommendationThumb } from "./recommendation-thumb";

/** One line to tick, in a list of what others may see. */
export function Choice({
  thumb,
  title,
  detail,
  checked,
  onChange,
}: {
  /** What stands for it on the left. */
  thumb: ReactNode;
  title: string;
  detail: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <li>
      <label className="relative flex cursor-pointer items-center gap-3 rounded-control px-2 py-1.5 transition-colors hover:bg-surface-muted/60">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className={cn(
            "flex size-4.5 shrink-0 items-center justify-center rounded-[0.3125rem] border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink",
            checked ? "border-ink bg-ink text-canvas" : "border-line-strong bg-surface",
          )}
        >
          {checked ? <Check className="size-3" strokeWidth={3} /> : null}
        </span>
        {thumb}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink">{title}</span>
          <span className="block truncate text-[0.8125rem] text-ink-muted">{detail}</span>
        </span>
      </label>
    </li>
  );
}

export const ChoiceThumb = ({ type, src }: { type: ItemType; src: string | null }) => (
  <RecommendationThumb type={type} src={src} className="size-10" />
);

/** Something of the person's own, to tick. */
export function ThingChoice({
  thing,
  ...choice
}: {
  thing: ShareThing;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Choice
      thumb={<ChoiceThumb type={thing.type} src={thing.image} />}
      title={thing.title}
      detail={aboutThing(thing)}
      {...choice}
    />
  );
}

/**
 * What a private save is, and what's special about others seeing it. Short
 * enough for a phone, since nobody should tick it without having read that.
 */
export function aboutPrivate({ own, line, type }: Pick<ShareThing, "own" | "line" | "type">) {
  if (own === "note") return "Your own note, shown in full";
  if (own === "file") return "Your own file: name and picture";
  return line ?? itemTypeMeta[type].label;
}

function aboutThing(thing: ShareThing) {
  if (!thing.posted) return aboutPrivate(thing);
  return `${thing.line ?? itemTypeMeta[thing.type].label} · as your post in Community`;
}

/** Ticks all of what's in a list, or none of it. */
export function ChooseAll({
  ids,
  ticked,
  onChange,
}: {
  ids: string[];
  ticked: Set<string>;
  onChange: (ticked: Set<string>) => void;
}) {
  if (ids.length < 2) return null;
  const all = ids.every((id) => ticked.has(id));
  return (
    <button
      type="button"
      className={cn(textLinkClasses, "shrink-0 text-[0.8125rem]")}
      onClick={() => {
        const next = new Set(ticked);
        for (const id of ids)
          if (all) next.delete(id);
          else next.add(id);
        onChange(next);
      }}
    >
      {all ? "Choose none" : "Choose all"}
    </button>
  );
}

export function toggled(set: Set<string>, id: string, on: boolean) {
  const next = new Set(set);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}
