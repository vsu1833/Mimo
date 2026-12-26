import type { ReactNode } from "react";

/** What went wrong and the way on, for error and not-found screens. */
export function StatusScreen({
  eyebrow,
  title,
  description,
  children,
  inMain = false,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
  /** Shown inside a layout that already has the page's <main>. */
  inMain?: boolean;
}) {
  const Landmark = inMain ? "div" : "main";
  return (
    <Landmark className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-5 py-20 text-center">
      <p className="text-sm text-ink-muted">{eyebrow}</p>
      <h1 className="mt-1.5 text-display-md text-balance">{title}</h1>
      <p className="mt-2 text-[0.9375rem] leading-relaxed text-pretty text-ink-muted">
        {description}
      </p>
      {children ? <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div> : null}
    </Landmark>
  );
}
