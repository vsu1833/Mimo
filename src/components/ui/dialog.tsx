"use client";

import { ArrowLeft, X } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { IconButton } from "./button";

const widths = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
} as const;

/**
 * Matches the element to `open`, and closes it again on the way out. The way
 * out matters: after a navigation Next.js keeps the old page, hidden, and a
 * modal left open in there would block every click on the new page.
 */
export function syncModal(
  dialog: Pick<HTMLDialogElement, "open" | "showModal" | "close" | "querySelector">,
  open: boolean,
) {
  if (open && !dialog.open) {
    dialog.showModal();
    // showModal() focuses the close button, unless something inside asked for
    // it. A marked field is better, or else the title, which is then read out.
    if (!dialog.querySelector("input:focus, textarea:focus, select:focus")) {
      // Not one in a step that's out of sight.
      const seen = (what: string) => dialog.querySelector<HTMLElement>(`${what}:not([hidden] *)`);
      (seen("[data-autofocus]") ?? seen("[data-title]"))?.focus();
    }
  }
  if (!open && dialog.open) dialog.close();
  return () => {
    if (dialog.open) dialog.close();
  };
}

const DialogContext = createContext<{
  titleId: string;
  descriptionId: string;
  onClose: () => void;
} | null>(null);

/**
 * The window itself, built on the native <dialog> element, which provides
 * focus trapping, Escape-to-close and top-layer rendering for free. On small
 * screens it becomes a bottom sheet. Fill it with a `DialogPanel` (or, for a
 * single step, use `Dialog`).
 */
export function DialogSurface({
  open,
  onClose,
  size = "md",
  described = false,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  size?: keyof typeof widths;
  /** Its panel has a description, which is read out with the title. */
  described?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const context = useMemo(
    () => ({ titleId, descriptionId, onClose }),
    [titleId, descriptionId, onClose],
  );

  useEffect(() => {
    if (ref.current) return syncModal(ref.current, open);
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={described ? descriptionId : undefined}
      onClose={(event) => {
        // Not when it has already been opened again.
        if (!event.currentTarget.open) onClose();
      }}
      // A click on the <dialog> element itself (not its content) is a backdrop click.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        "m-0 mt-auto w-full max-w-none rounded-t-panel border border-line bg-surface-raised p-0 text-left text-ink shadow-3 backdrop:bg-overlay max-sm:border-x-0 max-sm:border-b-0",
        "sm:m-auto sm:rounded-panel",
        widths[size],
        className,
      )}
    >
      {open ? <DialogContext value={context}>{children}</DialogContext> : null}
    </dialog>
  );
}

/** Title, content and buttons of one step in a dialog. */
export function DialogPanel({
  title,
  description,
  onBack,
  footer,
  onSubmit,
  action,
  hidden = false,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** Shows a way back to the step before, beside the title. */
  onBack?: () => void;
  footer?: ReactNode;
  /** Either of these makes the panel a form, which a submit button in the footer sends. */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  action?: (data: FormData) => void;
  /** Kept, with everything typed in it, but out of sight. */
  hidden?: boolean;
  children?: ReactNode;
}) {
  const context = useContext(DialogContext);
  if (!context) throw new Error("DialogPanel must be used inside a dialog");
  const { titleId, descriptionId, onClose } = context;
  const Tag = onSubmit || action ? "form" : "div";

  return (
    <Tag
      hidden={hidden}
      {...((onSubmit || action) && { onSubmit: onSubmit as never, action, noValidate: true })}
      className={hidden ? undefined : "flex max-h-[88dvh] flex-col"}
    >
      <div className="flex items-start gap-2 px-5 pt-4 pb-3 sm:px-6 sm:pt-5">
        {onBack ? (
          <IconButton label="Back" size="sm" onClick={onBack} className="-mt-1 -ml-2">
            <ArrowLeft aria-hidden />
          </IconButton>
        ) : null}
        <div className="min-w-0 flex-1">
          <h2
            id={hidden ? undefined : titleId}
            tabIndex={-1}
            data-title
            className="text-[1.0625rem] leading-6 break-words text-ink outline-none"
          >
            {title}
          </h2>
          {description ? (
            <div
              id={hidden ? undefined : descriptionId}
              className="mt-1 text-sm leading-relaxed text-ink-muted"
            >
              {description}
            </div>
          ) : null}
        </div>
        <IconButton label="Close" size="sm" onClick={onClose} className="-mt-1 -mr-2">
          <X aria-hidden />
        </IconButton>
      </div>
      {children ? (
        <div className="overflow-y-auto overscroll-contain px-5 pt-1 pb-5 sm:px-6">{children}</div>
      ) : null}
      {footer ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3.5 max-sm:[&>:is(a,button)]:h-11 max-sm:[&>:is(a,button)]:flex-1">
          {footer}
        </div>
      ) : null}
    </Tag>
  );
}

/** A modal dialog with one step. Mark a field with `data-autofocus` to focus it on open. */
export function Dialog({
  open,
  onClose,
  size,
  className,
  ...panel
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  onBack?: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof widths;
  className?: string;
}) {
  return (
    <DialogSurface
      open={open}
      onClose={onClose}
      size={size}
      described={Boolean(panel.description)}
      className={className}
    >
      <DialogPanel {...panel} />
    </DialogSurface>
  );
}
