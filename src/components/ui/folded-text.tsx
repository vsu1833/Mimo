"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { textLinkClasses } from "./button";

/** Longer than this is folded, so that one long text doesn't push everything else away. */
const FOLD_CHARACTERS = 420;
const FOLD_LINES = 7;

export const isLong = (text: string) =>
  text.length > FOLD_CHARACTERS || text.split("\n").length > FOLD_LINES;

/** Words in full if there are few of them; otherwise their beginning, and the rest on request. */
export function FoldedText({
  children: text,
  className,
  textClassName = "text-ink",
}: {
  children: string;
  className?: string;
  textClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const folded = isLong(text) && !open;
  return (
    <div className={className}>
      <p
        className={cn(
          "text-[0.9375rem] leading-relaxed text-pretty break-words whitespace-pre-line",
          textClassName,
          folded && "line-clamp-6",
        )}
      >
        {text}
      </p>
      {folded ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(textLinkClasses, "mt-1 text-sm")}
        >
          Read more
        </button>
      ) : null}
    </div>
  );
}
