import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  error: { icon: CircleAlert, box: "border-danger/30 bg-danger-soft", mark: "text-danger" },
  success: { icon: CircleCheck, box: "border-sage/40 bg-sage-soft", mark: "text-sage" },
  warning: { icon: TriangleAlert, box: "border-line-strong bg-surface", mark: "text-warning" },
  info: { icon: Info, box: "border-line bg-surface-muted", mark: "text-ink-muted" },
} as const;

/** A message in the page itself, next to what it's about. Errors are read out at once. */
export function Notice({
  tone = "info",
  icon,
  className,
  children,
}: {
  tone?: keyof typeof tones;
  icon?: LucideIcon;
  className?: string;
  children: ReactNode;
}) {
  const { icon: standard, box, mark } = tones[tone];
  const Icon = icon ?? standard;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex gap-2.5 rounded-control border px-3.5 py-3 text-sm leading-relaxed text-ink",
        box,
        className,
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", mark)} aria-hidden />
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}
