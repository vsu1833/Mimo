import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const variants = {
  /** The one thing to do next. At most one on a screen or in a dialog. */
  primary: "bg-ink text-canvas hover:bg-ink/85",
  accent: "bg-accent text-accent-ink hover:bg-accent-strong",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-surface-muted",
  ghost: "text-ink-muted hover:bg-surface-muted hover:text-ink",
  danger: "bg-danger text-white hover:bg-danger/90 dark:text-canvas",
  /** Translucent control that sits on top of imagery. */
  overlay: "bg-surface-raised/90 text-ink shadow-2 backdrop-blur-sm hover:bg-surface-raised",
} as const;

/** A little taller where fingers do the tapping. */
const sizes = {
  sm: "h-8 px-3 text-[0.8125rem] pointer-coarse:h-9",
  md: "h-9 px-3.5 text-sm pointer-coarse:h-10",
  lg: "h-11 px-5 text-[0.9375rem]",
} as const;

const iconSizes = {
  sm: "size-8 [&_svg]:size-4 pointer-coarse:size-9",
  md: "size-9 [&_svg]:size-[1.125rem] pointer-coarse:size-10",
  lg: "size-11 [&_svg]:size-5",
} as const;

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

const base =
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-control font-medium whitespace-nowrap transition-[background-color,border-color,color,opacity] duration-150 select-none active:opacity-80 disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 [&_svg]:shrink-0";

/** Shared class builder so links can be styled as buttons too. */
export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(base, "[&_svg]:size-4", variants[variant], sizes[size], className);
}

export function iconButtonClasses({
  variant = "ghost",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(base, variants[variant], iconSizes[size], className);
}

type ButtonProps = ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize };

export function Button({ variant, size, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClasses({ variant, size, className })} {...props} />;
}

type IconButtonProps = Omit<ComponentProps<"button">, "aria-label"> & {
  /** Required: icon-only buttons need an accessible name. */
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function IconButton({
  label,
  variant,
  size,
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={iconButtonClasses({ variant, size, className })}
      {...props}
    />
  );
}

/** A quiet action inside a sentence. */
export const textLinkClasses =
  "font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink";
