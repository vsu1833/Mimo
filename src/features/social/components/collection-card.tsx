import { Lock } from "lucide-react";
import Image from "next/image";
import { Avatar } from "@/components/ui/avatar";
import { isRemote } from "@/features/content/components/card-parts";
import type { MediaImage } from "@/features/content/types";
import type { Collection, UserProfile } from "@/features/social/types";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Collection preview: an editorial three-image mosaic, title and owner.
 * Falls back to tinted tiles when a collection has fewer images.
 */
export function CollectionCard({
  collection,
  images,
  owner,
  size = "md",
  preload = false,
  className,
}: {
  collection: Collection;
  images: MediaImage[];
  owner?: UserProfile;
  size?: "md" | "lg";
  /** Preload the main image (first card above the fold). */
  preload?: boolean;
  className?: string;
}) {
  const [main, second, third] = images;
  const sizes = size === "lg" ? "(min-width: 1024px) 30vw, 70vw" : "(min-width: 1024px) 22vw, 50vw";

  return (
    <article className={cn("group/card relative", className)}>
      <div className="grid aspect-[4/3] grid-cols-3 grid-rows-2 gap-1 overflow-hidden rounded-card bg-surface-muted">
        <MosaicTile
          image={main}
          sizes={sizes}
          preload={preload}
          className="col-span-2 row-span-2"
        />
        <MosaicTile image={second} sizes="15vw" />
        <MosaicTile image={third} sizes="15vw" />
      </div>
      <div className="mt-3.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3
            className={cn(
              "font-display leading-tight text-ink",
              size === "lg" ? "text-display-sm" : "text-[1.375rem]",
            )}
          >
            {collection.title}
          </h3>
          <p className="mt-1 flex items-center gap-1.5 text-[0.8125rem] text-ink-muted">
            {collection.visibility === "private" ? (
              <>
                <Lock className="size-3" aria-hidden />
                <span className="sr-only">Private collection,</span>
              </>
            ) : null}
            {pluralize(collection.itemCount, "item")}
            {owner ? (
              <>
                <span aria-hidden className="text-ink-subtle">
                  ·
                </span>
                <span>by {owner.name.split(" ")[0]}</span>
              </>
            ) : null}
          </p>
        </div>
        {owner ? <Avatar name={owner.name} image={owner.avatar} size="sm" /> : null}
      </div>
    </article>
  );
}

function MosaicTile({
  image,
  sizes,
  preload,
  className,
}: {
  image?: MediaImage;
  sizes: string;
  preload?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-surface-sunken", className)}>
      {image ? (
        <Image
          src={image.src}
          alt=""
          fill
          preload={preload}
          sizes={sizes}
          unoptimized={isRemote(image.src)}
          referrerPolicy={isRemote(image.src) ? "no-referrer" : undefined}
          className="object-cover transition-transform duration-700 ease-out-soft group-hover/card:scale-[1.04]"
        />
      ) : null}
    </div>
  );
}
