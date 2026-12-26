import { Folder, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";

/**
 * The cover of a collection: the chosen picture, otherwise the pictures of up
 * to three things in it, otherwise a quiet placeholder.
 */
export function CoverArt({
  cover,
  images,
  icon: Icon = Folder,
  sizes = "(min-width: 1024px) 24vw, 48vw",
  priority,
  className,
}: {
  cover: string | null;
  images: string[];
  /** Stands in where there are no pictures at all. */
  icon?: LucideIcon;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  const frame = cn(
    "relative aspect-[4/3] overflow-hidden rounded-card bg-surface-muted",
    className,
  );
  const [main, second, third] = images;
  if (cover || !second) {
    return (
      <div className={cn(frame, "flex items-center justify-center")}>
        <Photo
          src={cover ?? main ?? null}
          fill
          sizes={sizes}
          preload={priority}
          className="object-cover"
          instead={<Icon className="size-6 text-ink-subtle" strokeWidth={1.5} aria-hidden />}
        />
      </div>
    );
  }
  return (
    <div className={cn(frame, "grid grid-cols-3 grid-rows-2 gap-0.5")}>
      <div className="relative col-span-2 row-span-2 overflow-hidden bg-surface-sunken">
        <Photo src={main} fill sizes={sizes} preload={priority} className="object-cover" />
      </div>
      <div className={cn("relative overflow-hidden bg-surface-sunken", !third && "row-span-2")}>
        <Photo src={second} fill sizes="10vw" className="object-cover" />
      </div>
      {third ? (
        <div className="relative overflow-hidden bg-surface-sunken">
          <Photo src={third} fill sizes="10vw" className="object-cover" />
        </div>
      ) : null}
    </div>
  );
}
