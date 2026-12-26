import Link from "next/link";
import { ThemeControl } from "@/components/theme/theme-control";
import { cn } from "@/lib/utils";

const link = "underline-offset-4 transition-colors hover:text-ink hover:underline";

/** The foot of every page outside the app: where else to look, and light or dark. */
export function SiteFooter({ className }: { className?: string }) {
  return (
    <footer className="border-t border-line">
      <div
        className={cn(
          "mx-auto flex w-full max-w-content flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 text-sm text-ink-muted sm:px-5",
          className,
        )}
      >
        <nav aria-label="More" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/explore" className={link}>
            Explore
          </Link>
          <Link href="/maps" className={link}>
            Community Maps
          </Link>
        </nav>
        <ThemeControl iconOnly />
      </div>
    </footer>
  );
}
