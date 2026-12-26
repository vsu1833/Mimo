"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { FIND_KINDS } from "../kinds";
import type { FindType } from "../types";

/** A small picture of a result: covers upright, dishes lying down. */
export function Thumb({
  url,
  small,
  type,
  className,
}: {
  url: string | null;
  /** The same picture, smaller and loaded already, to look at until this one is. */
  small?: string | null;
  type: FindType;
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const Icon = FIND_KINDS[type].icon;
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-muted text-ink-subtle",
        className,
      )}
    >
      {small && small !== url && broken !== small ? (
        <Image
          src={small}
          alt=""
          fill
          unoptimized
          referrerPolicy="no-referrer"
          sizes="8rem"
          className="object-cover"
          onError={() => setBroken(small)}
        />
      ) : null}
      {url && broken !== url ? (
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          referrerPolicy="no-referrer"
          sizes="8rem"
          className="object-cover"
          onError={() => setBroken(url)}
        />
      ) : small && broken !== small ? null : (
        <Icon className="size-4.5" strokeWidth={1.75} aria-hidden />
      )}
    </span>
  );
}
