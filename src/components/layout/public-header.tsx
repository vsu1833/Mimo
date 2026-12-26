import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { buttonClasses } from "@/components/ui/button";
import { APP_NAME } from "@/config/name";
import { AuthNav } from "@/features/auth/components/auth-nav";

/** Above every page outside the app: one line, also on a phone. */
export function PublicHeader() {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-14 w-full max-w-content items-center gap-1 px-4 sm:h-topbar sm:px-5">
        <Link href="/" aria-label={`${APP_NAME} home`} className="mr-auto shrink-0 rounded-control">
          <Wordmark />
        </Link>
        <nav aria-label="Browse" className="flex items-center">
          {/* Visitors are taken to the public version. */}
          <Link
            href="/explore"
            className={buttonClasses({ variant: "ghost", size: "sm", className: "max-sm:px-2.5" })}
          >
            Explore
          </Link>
        </nav>
        <AuthNav />
      </div>
    </header>
  );
}
