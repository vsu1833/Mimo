import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const variants = {
  primary: "bg-ink text-canvas shadow-1 hover:bg-ink/85",
  accent: "bg-accent text-accent-ink shadow-1 hover:bg-accent-strong",
  secondary:
    "border border-line bg-surface text-ink shadow-1 hover:border-line-strong hover:bg-surface-muted",
  ghost: "text-ink-muted hover:bg-surface-muted hover:text-ink",
  danger: "bg-danger text-white shadow-1 hover:bg-danger/90 dark:text-canvas",
  /** Translucent control that sits on top of imagery. */
  overlay: "bg-surface-raised/85 text-ink shadow-1 backdrop-blur-md hover:bg-surface-raised",
} as const;

const sizes = {
  sm: "h-9 px-3.5 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-[0.9375rem]",
} as const;

const iconSizes = {
  sm: "size-8 [&_svg]:size-4",
  md: "size-10 [&_svg]:size-[1.15rem]",
  lg: "size-12 [&_svg]:size-5",
} as const;

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

const base =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-out-soft select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0";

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
