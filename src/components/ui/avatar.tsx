import Image from "next/image";
import type { MediaImage } from "@/features/content/types";
import { cn } from "@/lib/utils";

const sizes = {
  xs: "size-6 text-[0.625rem]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
  xl: "size-24 text-3xl sm:size-28 sm:text-4xl",
} as const;

/** Warm tints for initials avatars, picked deterministically from the name. */
const tints = [
  "bg-[#ecd5c4] text-[#7a3a1d] dark:bg-[#4a2e20] dark:text-[#f3c9ae]",
  "bg-[#dfe4cf] text-[#47552f] dark:bg-[#2f3824] dark:text-[#cbd9b0]",
  "bg-[#d9e3ea] text-[#2f4b5f] dark:bg-[#22313b] dark:text-[#b9d1e0]",
  "bg-[#eadbe6] text-[#6b3a5c] dark:bg-[#3b2535] dark:text-[#e5c2da]",
  "bg-[#efe1c2] text-[#6e521b] dark:bg-[#3f3420] dark:text-[#ecd39c]",
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function tintFor(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return tints[Math.abs(hash) % tints.length];
}

export type AvatarSize = keyof typeof sizes;

export function Avatar({
  name,
  image,
  src,
  size = "md",
  className,
}: {
  name: string;
  image?: MediaImage;
  /** A user-uploaded image URL (already resized on upload, so served as-is). */
  src?: string | null;
  size?: AvatarSize;
  className?: string;
}) {
  const hasImage = Boolean(src || image);
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium select-none",
        sizes[size],
        !hasImage && tintFor(name),
        className,
      )}
    >
      {src ? (
        <Image src={src} alt={name} fill unoptimized className="object-cover" />
      ) : image ? (
        <Image src={image.src} alt={name} fill sizes="112px" className="object-cover" />
      ) : (
        <>
          <span aria-hidden>{initials(name)}</span>
          <span className="sr-only">{name}</span>
        </>
      )}
    </span>
  );
}

export function AvatarStack({
  people,
  size = "sm",
  max = 3,
}: {
  people: { name: string; image?: MediaImage }[];
  size?: AvatarSize;
  max?: number;
}) {
  return (
    <span className="flex -space-x-2">
      {people.slice(0, max).map((person) => (
        <Avatar key={person.name} {...person} size={size} className="ring-2 ring-surface" />
      ))}
    </span>
  );
}
