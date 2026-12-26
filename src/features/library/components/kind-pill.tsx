import { itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { cn } from "@/lib/utils";

/** What kind of thing it is, in the color of its kind. */
export function KindPill({ type, label }: { type: ItemType; label?: string }) {
  const { icon: Icon, tint, label: name } = itemTypeMeta[type];
  return (
    <span
      className={cn(
        tint,
        "inline-flex h-[1.875rem] shrink-0 items-center gap-1.5 rounded-full border border-(--kind)/30 bg-(--kind)/8 px-3 text-[0.8125rem] font-medium whitespace-nowrap",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label ?? name}
    </span>
  );
}
