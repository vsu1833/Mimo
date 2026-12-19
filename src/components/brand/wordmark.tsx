import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display text-2xl leading-none tracking-tight text-ink", className)}>
      {siteConfig.name}
      <span className="text-accent">.</span>
    </span>
  );
}
