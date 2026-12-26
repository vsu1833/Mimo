"use client";

import Image, { type ImageProps } from "next/image";
import { useState, type ReactNode } from "react";

/**
 * Pictures that have to be loaded as they are rather than through the image
 * optimizer: ones on other sites, and people's own files, which are served by
 * a route that checks who is asking.
 */
function isRemote(src: string) {
  return /^https?:\/\//.test(src) || src.startsWith("/api/");
}

/**
 * A picture; one from another site isn't told which page it's shown on, and may
 * be gone by now. Where there's none, or it can't be loaded, `instead` takes
 * its place, never the browser's sign for a broken picture.
 */
export function Photo({
  src,
  alt = "",
  instead = null,
  onError,
  ...props
}: Omit<ImageProps, "src" | "alt"> & {
  src: string | null | undefined;
  alt?: string;
  instead?: ReactNode;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || src === broken) return instead;
  const remote = isRemote(src);
  return (
    <Image
      src={src}
      alt={alt}
      unoptimized={remote}
      referrerPolicy={remote ? "no-referrer" : undefined}
      onError={(event) => {
        setBroken(src);
        onError?.(event);
      }}
      {...props}
    />
  );
}
