import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { buttonClasses } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { siteConfig } from "@/config/site";
import { AuthNav } from "@/features/auth/components/auth-nav";

const principles = [
  {
    title: "Free for everyone",
    body: "No subscriptions, tiers, paywalls or ads. Supported by the community.",
  },
  {
    title: "Private by default",
    body: "Everything you save stays yours unless you choose to publish it.",
  },
  {
    title: "Yours to share",
    body: "Public recommendations are separate from personal saves, always.",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 sm:px-8">
      <header className="flex items-center justify-between py-6">
        <Wordmark />
        <div className="flex items-center gap-1.5">
          <AuthNav />
          <ThemeToggle />
        </div>
      </header>

      <main className="flex flex-1 flex-col justify-center py-16 sm:py-24">
        <h1 className="font-display text-5xl leading-[1.02] tracking-tight text-balance sm:text-7xl lg:text-8xl">
          Save what you <em className="text-accent">love</em>.
          <br />
          Share what <em className="text-accent">matters</em>.
          <br />
          <span className="text-ink-muted">
            Discover what others <em className="text-accent">love</em>.
          </span>
        </h1>
        <p className="mt-8 max-w-xl text-lg leading-relaxed text-pretty text-ink-muted">
          {siteConfig.description}
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Link href="/signup" className={buttonClasses({ variant: "accent", size: "lg" })}>
            Create your free account
            <ArrowRight aria-hidden />
          </Link>
          <Link href="/login" className={buttonClasses({ variant: "ghost", size: "lg" })}>
            I already have an account
          </Link>
        </div>
      </main>

      <footer className="grid gap-8 border-t border-line py-10 sm:grid-cols-3">
        {principles.map((principle) => (
          <div key={principle.title}>
            <h2 className="font-display text-2xl">{principle.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{principle.body}</p>
          </div>
        ))}
      </footer>
    </div>
  );
}
