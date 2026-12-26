import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** The way up from a page, to the list it's in. */
export function BackLink({ href, children }: { href: Route; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-ml-1 inline-flex h-9 min-w-0 items-center gap-1.5 rounded-control pr-2 pl-1 text-sm text-ink-muted transition-colors hover:text-ink"
    >
      <ArrowLeft className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{children}</span>
    </Link>
  );
}

/** The line above something that has a page of its own: the way back, and what can be done to it. */
export function PageBar({ back, children }: { back: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      {back}
      {children ? <div className="-mr-2 flex shrink-0 items-center">{children}</div> : null}
    </div>
  );
}

/** The title of a page, with what can be done there beside it. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-start justify-between gap-x-6 gap-y-3", className)}>
      <div className="max-w-2xl min-w-0">
        {eyebrow ? <p className="mb-1 text-[0.8125rem] text-ink-muted">{eyebrow}</p> : null}
        <h1 className="text-display-md break-words">{title}</h1>
        {description ? (
          <p className="mt-1 text-sm leading-relaxed text-pretty text-ink-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** Section heading with an optional "See all" link. */
export function SectionHeader({
  id,
  title,
  description,
  href,
  linkLabel = "See all",
  className,
}: {
  /** Id for the heading, so the section can reference it with aria-labelledby. */
  id?: string;
  title: string;
  description?: string;
  href?: Route;
  linkLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("mb-3.5 flex items-baseline justify-between gap-4", className)}>
      <div className="min-w-0">
        <h2 id={id} className="text-base">
          {title}
        </h2>
        {description ? <p className="mt-0.5 text-sm text-ink-muted">{description}</p> : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="inline-flex shrink-0 items-center gap-0.5 text-sm text-ink-muted transition-colors hover:text-ink"
        >
          {linkLabel}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

/** Horizontal page padding + max width shared by app screens. */
export function PageContainer({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        // On a phone the last of a page can be scrolled clear of the Save button.
        "mx-auto w-full max-w-content px-4 pt-4 pb-24 sm:px-5 md:pb-16",
        className,
      )}
    >
      {children}
    </div>
  );
}
