import type { ReactNode } from "react";

/** One subject of a longer form or of the settings: what it's about, then its fields beside it. */
export function FormSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="grid scroll-mt-24 gap-x-12 gap-y-4 border-t border-line py-7 first:border-t-0 lg:grid-cols-[15rem_minmax(0,1fr)]"
    >
      <div>
        <h2 id={`${id}-heading`} className="text-display-sm">
          {title}
        </h2>
        {description ? (
          <div className="mt-1 max-w-xl text-sm leading-relaxed text-pretty text-ink-muted">
            {description}
          </div>
        ) : null}
      </div>
      <div className="grid min-w-0 content-start gap-5">{children}</div>
    </section>
  );
}

/** Rows of settings under each other, with what can be changed at the end of each. */
export function SettingRows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line *:py-3.5 *:first:pt-0 *:last:pb-0">{children}</div>;
}

export function SettingRow({
  label,
  detail,
  children,
}: {
  label: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{label}</p>
        {detail ? (
          <p className="mt-0.5 text-sm leading-relaxed break-words text-ink-muted">{detail}</p>
        ) : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
    </div>
  );
}
