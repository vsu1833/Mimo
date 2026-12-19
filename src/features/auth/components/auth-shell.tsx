import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";

const collage = [
  { src: "/fixtures/recipe-buns.jpg", label: "Recipe", className: "left-[6%] top-[9%] w-[44%] -rotate-3" },
  { src: "/fixtures/place-livraria.jpg", label: "Place", className: "right-[5%] top-[4%] w-[40%] rotate-2" },
  { src: "/fixtures/film-paper-moons.jpg", label: "Film", className: "left-[14%] bottom-[10%] w-[36%] rotate-2" },
  { src: "/fixtures/post-dahlias.jpg", label: "Post", className: "right-[9%] bottom-[16%] w-[42%] -rotate-2" },
] as const; // prettier-ignore

/**
 * Frame for sign-in, sign-up and password pages: the form column on the left,
 * and an editorial collage on large screens.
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
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex min-h-dvh flex-col px-5 sm:px-10">
        <header className="flex items-center justify-between py-5">
          <Link href="/" aria-label="Keepsake home">
            <Wordmark />
          </Link>
          <ThemeToggle />
        </header>

        <main id="main" className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[25rem] animate-fade-in">
            <h1 className="font-display text-display-md tracking-tight text-balance">{title}</h1>
            {description ? (
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-pretty text-ink-muted">
                {description}
              </p>
            ) : null}
            <div className="mt-8">{children}</div>
            {footer ? <div className="mt-8 text-sm text-ink-muted">{footer}</div> : null}
          </div>
        </main>

        <footer className="py-6 text-xs text-ink-subtle">
          Free for everyone. Private by default.
        </footer>
      </div>

      <aside
        aria-hidden
        className="relative hidden overflow-hidden border-l border-line bg-surface-muted lg:block"
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,var(--accent-soft),transparent_55%)] opacity-70" />
        {collage.map((tile, index) => (
          <figure
            key={tile.src}
            className={cn(
              "absolute overflow-hidden rounded-card border border-line bg-surface p-2 shadow-3",
              tile.className,
            )}
          >
            <div className="relative aspect-[4/5] overflow-hidden rounded-[0.625rem] bg-surface-sunken">
              <Image
                src={tile.src}
                alt=""
                fill
                sizes="(min-width: 1024px) 22vw, 1px"
                preload={index < 2}
                className="object-cover"
              />
            </div>
            <figcaption className="px-1 pt-2 pb-0.5 text-[0.6875rem] font-medium tracking-wide text-ink-muted uppercase">
              {tile.label}
            </figcaption>
          </figure>
        ))}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-surface-muted via-surface-muted/90 to-transparent px-12 pt-24 pb-12">
          <p className="max-w-md font-display text-display-sm leading-tight text-ink">
            Save what you <em className="text-accent">love</em>. Share what{" "}
            <em className="text-accent">matters</em>.
          </p>
        </div>
      </aside>
    </div>
  );
}
