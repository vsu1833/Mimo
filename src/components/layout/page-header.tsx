import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Consistent page title block: eyebrow, serif title, description, actions. */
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
    <header
      className={cn("flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between", className)}
    >
      <div className="max-w-2xl">
        {eyebrow ? (
          <p className="mb-2 text-xs font-medium tracking-[0.18em] text-ink-subtle uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-display text-display-md text-balance sm:text-display-lg">{title}</h1>
        {description ? (
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-pretty text-ink-muted">
            {description}
          </p>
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
    <div className={cn("mb-5 flex items-end justify-between gap-4", className)}>
      <div>
        <h2 id={id} className="font-display text-display-sm">
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="group inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
        >
          {linkLabel}
          <ArrowRight
            className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
            aria-hidden
          />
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
        "mx-auto w-full max-w-content px-4 pt-5 pb-16 sm:px-6 md:pt-7 lg:px-8",
        className,
      )}
    >
      {children}
    </div>
  );
}
