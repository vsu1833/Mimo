import type { ReactNode } from "react";

/** Centered, editorial layout shared by error and not-found screens. */
export function StatusScreen({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-5 py-24 text-center">
      <p className="text-xs font-medium tracking-[0.2em] text-ink-subtle uppercase">{eyebrow}</p>
      <h1 className="mt-4 font-display text-5xl tracking-tight sm:text-6xl">{title}</h1>
      <p className="mt-4 leading-relaxed text-pretty text-ink-muted">{description}</p>
      {children ? (
        <div className="mt-10 flex flex-wrap justify-center gap-3">{children}</div>
      ) : null}
    </main>
  );
}
