import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Nothing here yet: says what belongs here and how to get it here. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-14 text-center", className)}>
      <span className="flex size-11 items-center justify-center rounded-card bg-surface-muted text-ink-muted">
        <Icon className="size-5" strokeWidth={1.75} aria-hidden />
      </span>
      <h2 className="mt-4 text-base">{title}</h2>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-pretty text-ink-muted">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
