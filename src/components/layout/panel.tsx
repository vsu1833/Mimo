import { ChevronRight, type LucideIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The parts of what's known about something, one under the other with a line between them. */
export function Panel({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line">{children}</div>;
}

/** Its name, what kind of thing it is, and what's worth knowing first. */
export function PanelHead({
  title,
  hideTitle = false,
  kind,
  facts,
  children,
}: {
  title: ReactNode;
  /** When the stage says it already, like the words of a quote. */
  hideTitle?: boolean;
  kind: ReactNode;
  /** In the order of how telling they are. What isn't known is left out. */
  facts: ReactNode[];
  children?: ReactNode;
}) {
  const known = facts.filter(Boolean);
  return (
    <header className="pb-7 lg:pt-9">
      <h1
        className={
          hideTitle
            ? "sr-only"
            : "mb-4 text-2xl leading-tight font-bold tracking-tight text-balance break-words"
        }
      >
        {title}
      </h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {kind}
        {known.length ? (
          <p className="min-w-0 text-[0.8125rem] break-words text-ink-muted">
            {known.map((fact, index) => (
              <Fragment key={index}>
                {index ? " · " : null}
                {fact}
              </Fragment>
            ))}
          </p>
        ) : null}
      </div>
      {children}
    </header>
  );
}

/** A part of the panel, with its name above it. */
export function PanelPart({
  id,
  title,
  aside,
  className,
  children,
}: {
  /** Of its name, for the part to be called by it. */
  id: string;
  title: string;
  /** What can be done to it, across from its name. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn("min-w-0 py-7", className)}>
      <div className="mb-3 flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id={id} className={panelTitle}>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** How the name of such a part is set. */
export const panelTitle = "text-[1.0625rem] leading-snug font-bold";

/** Things side by side, like faces or trailers. What doesn't fit is reached by scrolling them. */
export function PanelStrip({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <ul
      className={cn(
        // Positioned, so that what's only read out scrolls along instead of widening the page.
        "relative flex snap-x scroll-px-1 scrollbar-thin items-start overflow-x-auto overscroll-x-contain pb-3",
        className,
      )}
    >
      {children}
    </ul>
  );
}

/** Things that are known about it, a line each. */
export function PanelRows({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line">{children}</ul>;
}

/** One of them, after its mark. With an address, or something it does, all of the line is for that. */
export function PanelRow({
  icon: Icon,
  href,
  onClick,
  children,
}: {
  icon: LucideIcon;
  href?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const line = (
    <>
      <Icon className="size-5 shrink-0 text-ink-subtle" strokeWidth={1.75} aria-hidden />
      <span className="min-w-0 flex-1 break-words whitespace-pre-line">{children}</span>
    </>
  );
  const classes = "flex items-center gap-4 py-6 text-[0.9375rem] leading-snug font-medium text-ink";
  const further = (
    <ChevronRight
      className="size-5 shrink-0 text-ink-subtle transition-transform duration-150 group-hover/row:translate-x-0.5"
      strokeWidth={1.75}
      aria-hidden
    />
  );
  return (
    <li>
      {href ? (
        <a
          href={href}
          // A phone number is called right here.
          {...(/^https?:/.test(href) && {
            target: "_blank",
            rel: "noopener noreferrer nofollow ugc",
          })}
          className={cn(classes, "group/row")}
        >
          {line}
          {further}
        </a>
      ) : onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={cn(classes, "group/row w-full text-left")}
        >
          {line}
          {further}
        </button>
      ) : (
        <p className={classes}>{line}</p>
      )}
    </li>
  );
}

/** What belongs to the person themselves, under a small name: tags, collections, reviews. */
export function PanelGroup({
  id,
  label,
  aside,
  className,
  children,
}: {
  id: string;
  label: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn("min-w-0", className)}>
      <div className="mb-2 flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {/* Pages elsewhere lead right to it, like to "Your review". */}
        <h2
          id={id}
          className={cn(
            panelLabel,
            "flex scroll-mt-20 flex-wrap items-center gap-x-2 lg:scroll-mt-6",
          )}
        >
          {label}
        </h2>
        {aside ? <div className="-mr-2 flex items-center">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** Such a name. */
export const panelLabel =
  "text-[0.8125rem] leading-snug font-medium tracking-normal text-ink-muted";

/** A round-cornered card in the panel, for what somebody wrote. */
export const panelCard = "rounded-3xl border border-line px-4 py-3.5";

/** A card like that with nothing in it yet: it's where one writes. */
export const panelBlank = cn(
  panelCard,
  "block w-full cursor-text text-left text-sm text-ink-subtle transition-colors hover:border-line-strong",
);

/** A pill in the panel: a genre, a tag, a collection. */
export const panelPill =
  "inline-flex h-9 max-w-full items-center gap-2 rounded-full border border-line-strong/80 px-4 text-[0.8125rem] text-ink-muted transition-colors";

/** One that leads to a collection. */
export const panelLink = cn(
  panelPill,
  "px-3.5 text-sm font-bold text-ink hover:border-ink-subtle/60",
);
