import Link from "next/link";
import type { ReactNode } from "react";
import { SampleWall } from "@/components/brand/sample-wall";
import { Wordmark } from "@/components/brand/wordmark";
import { ThemeControl } from "@/components/theme/theme-control";
import { APP_NAME } from "@/config/name";

/**
 * Around signing in, signing up and passwords: the form, and on a large
 * screen a few things worth keeping beside it.
 */
export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex min-h-dvh flex-col px-4 sm:px-6 lg:px-10">
        <header className="flex h-14 items-center sm:h-topbar">
          <Link href="/" aria-label={`${APP_NAME} home`} className="rounded-control">
            <Wordmark />
          </Link>
        </header>

        <main id="main" className="flex flex-1 justify-center pt-8 pb-12 sm:items-center sm:pt-6">
          <div className="w-full max-w-[23rem]">
            <h1 className="text-display-md">{title}</h1>
            {description ? (
              <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-pretty text-ink-muted">
                {description}
              </p>
            ) : null}
            <div className="mt-7">{children}</div>
            {footer ? <div className="mt-7 text-sm text-ink-muted">{footer}</div> : null}
          </div>
        </main>

        <footer className="flex items-center justify-between gap-4 py-5 text-[0.8125rem] text-ink-muted">
          Free for everyone. Private by default.
          <ThemeControl iconOnly />
        </footer>
      </div>

      <aside className="hidden items-center justify-center overflow-hidden border-l border-line bg-rail p-12 lg:flex">
        <SampleWall className="w-full max-w-[34rem]" />
      </aside>
    </div>
  );
}
