import type { ReactNode } from "react";

/**
 * The line that stays at the top of an editor: the way back, whether there's
 * something to save, and what can be done. It's the first thing in the page.
 */
export function EditorBar({
  back,
  status,
  children,
}: {
  back: ReactNode;
  status: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="sticky top-14 z-10 -mx-4 -mt-4 border-b border-line bg-canvas px-4 sm:-mx-5 sm:px-5 md:top-topbar">
      <div className="flex h-14 items-center gap-2 sm:gap-3">
        {back}
        <p
          aria-live="polite"
          className="min-w-0 flex-1 truncate text-[0.8125rem] text-ink-muted sm:border-l sm:border-line sm:pl-3"
        >
          {status}
        </p>
        <div className="flex shrink-0 items-center gap-1.5">{children}</div>
      </div>
    </div>
  );
}

/** What an editor's own Save says. The header's saves something new, so this one is told apart. */
export function SaveLabel({ busy, dirty }: { busy: boolean; dirty: boolean }) {
  if (busy) return "Saving…";
  if (!dirty) return "Saved";
  return (
    <span>
      Save<span className="max-sm:sr-only"> changes</span>
    </span>
  );
}

/** Beside something that stays in view while an editor scrolls: clear of the bars above it. */
export const underEditorBar = "lg:sticky lg:top-[calc(var(--spacing-topbar)+5rem)] lg:self-start";
