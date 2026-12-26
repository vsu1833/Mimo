"use client";

import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  buttonClasses,
  iconButtonClasses,
  type ButtonSize,
  type ButtonVariant,
} from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useSignInHref } from "@/features/auth/use-sign-in-href";
import { itemHref } from "@/features/library/item-href";
import { isLibraryType } from "@/features/library/item-types";
import type { PublicRecommendation } from "@/features/publishing/types";
import { callSave } from "@/lib/call-action";
import { pagesOutdated } from "@/lib/kept-pages";
import { cn } from "@/lib/utils";
import { keepFromPost } from "../actions";
import { aboutKey, setKept, useKept, type AboutPost } from "../kept-store";
import { keepAs, keepLabel, keptLabel, keptPlace, type OwnCopy } from "../types";

/**
 * From somebody's post to one's own library: "Want to watch". It says so at
 * once; when the thing is there already, it says how far the reader is with it
 * and leads there.
 */
export function KeepButton({
  post,
  copy: known = null,
  asOf,
  signedIn = true,
  variant = "secondary",
  size = "sm",
  compact = false,
  className,
}: {
  post: Pick<PublicRecommendation, "id"> & AboutPost;
  /** What the reader had of it when the page was made… */
  copy?: OwnCopy | null;
  /** …and when that was (the server's time, in ms). */
  asOf: number;
  signedIn?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Only its sign, for cards in a grid; what it does is said on hover and aloud. */
  compact?: boolean;
  className?: string;
}) {
  const toast = useToast();
  const router = useRouter();
  const signIn = useSignInHref();
  const about = aboutKey(post);
  const added = useKept(about);
  // What was added since. A page made later knows better: it may be gone again.
  const latest = added && (added.at === null || added.at >= asOf) ? added : null;
  const copy = latest?.copy ?? known;
  const { type, title } = post;
  if (!keepAs(post)) return null;
  const where = isLibraryType(type) ? "your library" : "your saves";

  if (copy) {
    const look = compact
      ? iconButtonClasses({ size, className: cn("text-sage", className) })
      : cn(buttonClasses({ variant: "ghost", size }), "border border-transparent", className);
    const label = `${title} is in ${where}: ${keptLabel(copy)}`;
    const body = (
      <>
        <Check aria-hidden />
        {compact ? null : keptLabel(copy)}
      </>
    );
    const hint = compact ? keptLabel(copy) : undefined;
    return latest?.at === null ? (
      <span role="status" title={hint} className={look}>
        {body}
        {compact ? <span className="sr-only">{keptLabel(copy)}</span> : null}
      </span>
    ) : (
      <Link href={itemHref(copy.type, copy.id)} aria-label={label} title={hint} className={look}>
        {body}
      </Link>
    );
  }

  const look = compact
    ? iconButtonClasses({ size, className })
    : buttonClasses({ variant, size, className });
  const body = (
    <>
      <Plus aria-hidden />
      {compact ? null : keepLabel(type)}
    </>
  );
  const label = `${keepLabel(type)}: add ${title} to ${where}`;
  const hint = compact ? keepLabel(type) : undefined;
  if (!signedIn) {
    return (
      <Link href={signIn} aria-label={label} title={hint} className={look}>
        {body}
      </Link>
    );
  }

  const keep = async () => {
    setKept(about, { copy: { id: "", type, status: "saved" }, at: null });
    const result = await callSave(() => keepFromPost(post.id));
    if (!result.ok) {
      setKept(about, null);
      toast({ title: `“${title}” wasn't added`, description: result.error, tone: "error" });
      return;
    }
    const mine = result.copy;
    setKept(about, { copy: mine, at: result.at });
    pagesOutdated();
    toast({
      title: result.existing
        ? `“${title}” is already in ${where}`
        : isLibraryType(type)
          ? `Added “${title}” to your ${keptPlace(type).toLowerCase().replace(/^tv/, "TV")}`
          : `Saved “${title}”`,
      tone: result.existing ? "info" : "success",
      action: { label: "Open", onClick: () => router.push(itemHref(mine.type, mine.id)) },
    });
  };

  return (
    <button
      type="button"
      aria-label={label}
      title={hint}
      onClick={() => void keep()}
      className={look}
    >
      {body}
    </button>
  );
}
