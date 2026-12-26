import type { ReactNode } from "react";

/** Above your own public lists: what this is, and how to change it. */
export function OwnerBar({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <div className="mb-5 flex min-h-8 items-center justify-between gap-4">
      <p className="text-[0.8125rem] text-ink-muted">{children}</p>
      <div className="flex shrink-0 items-center gap-2">{action}</div>
    </div>
  );
}
