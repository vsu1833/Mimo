"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { IconButton } from "./button";

const widths = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
} as const;

/**
 * Modal dialog built on the native <dialog> element, which provides focus
 * trapping, Escape-to-close and top-layer rendering for free. On small screens
 * it becomes a bottom sheet. Mark a field with `data-autofocus` to focus it on open.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof widths;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // showModal() focuses the first focusable element (the close button);
      // prefer a field marked with data-autofocus when the dialog has one.
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClose={onClose}
      // A click on the <dialog> element itself (not its content) is a backdrop click.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        "m-0 mt-auto w-full max-w-none rounded-t-panel border border-line bg-surface-raised p-0 text-ink shadow-3 backdrop:bg-overlay",
        "sm:m-auto sm:rounded-panel",
        widths[size],
        className,
      )}
    >
      {open ? (
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex items-start gap-4 px-6 pt-6 pb-2 sm:px-7 sm:pt-7">
            <div className="flex-1">
              <h2 id={titleId} className="font-display text-display-sm text-ink">
                {title}
              </h2>
              {description ? (
                <div id={descriptionId} className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                  {description}
                </div>
              ) : null}
            </div>
            <IconButton label="Close" size="sm" onClick={onClose} className="-mt-1 -mr-2">
              <X aria-hidden />
            </IconButton>
          </div>
          {children ? <div className="overflow-y-auto px-6 py-4 sm:px-7">{children}</div> : null}
          {footer ? (
            <div className="flex flex-col-reverse gap-2 px-6 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-7 sm:pb-7">
              {footer}
            </div>
          ) : (
            <div className="pb-6 sm:pb-7" />
          )}
        </div>
      ) : null}
    </dialog>
  );
}
