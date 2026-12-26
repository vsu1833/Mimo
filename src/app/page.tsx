import Link from "next/link";
import { SampleWall } from "@/components/brand/sample-wall";
import { PublicHeader } from "@/components/layout/public-header";
import { SiteFooter } from "@/components/layout/site-footer";
import {
  collectionsItem,
  communityItem,
  libraryItem,
  savedItem,
} from "@/components/shell/navigation";
import { buttonClasses, textLinkClasses } from "@/components/ui/button";
import { APP_NAME } from "@/config/name";

const IDEA = [
  "Save anything.",
  "Understand everything.",
  "Track what matters.",
  "Share what inspires.",
];

/** The places in the app, by the names and signs they have there. */
const PLACES = [
  {
    ...savedItem,
    about:
      "Paste a link to a video, an article, a project or a post. You see what's in it, and the original stays a click away.",
  },
  {
    ...libraryItem,
    about:
      "The movies, shows, books, games, places and recipes in your life. Find them by name, then rate and review them.",
  },
  {
    ...collectionsItem,
    about:
      "Lists you put together yourself, like cafés in Goa or films for a rainy day. Keep one private, or publish it.",
  },
  {
    ...communityItem,
    about:
      "Share a review with one switch, and find out what others loved. Nothing is public until you say so.",
  },
];

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader />
      <main id="main" className="flex flex-1 flex-col">
        <div className="mx-auto grid w-full max-w-content flex-1 content-center items-center gap-x-16 gap-y-12 px-4 py-12 sm:px-5 sm:py-16 lg:grid-cols-2">
          <div>
            <h1 className="text-[2.25rem] leading-[1.1] font-semibold tracking-[-0.032em] sm:text-[3rem]">
              {IDEA.map((sentence) => (
                <span key={sentence} className="block">
                  {sentence}{" "}
                </span>
              ))}
            </h1>
            <p className="mt-5 max-w-lg text-[1.0625rem] leading-relaxed text-pretty text-ink-muted">
              {APP_NAME} is one place for what you find on the internet and what you love outside
              it: the links worth keeping, the films, books and places in your life, and what you
              think of them.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup" className={buttonClasses({ size: "lg" })}>
                Create your free account
              </Link>
              <Link href="/explore" className={buttonClasses({ variant: "secondary", size: "lg" })}>
                Look around first
              </Link>
            </div>
            <p className="mt-5 text-sm text-ink-muted">
              Already have an account?{" "}
              <Link href="/login" className={textLinkClasses}>
                Log in
              </Link>
            </p>
          </div>
          <SampleWall className="lg:max-w-[36rem] lg:justify-self-end" />
        </div>
        <section aria-label={`What's in ${APP_NAME}`} className="border-t border-line">
          <div className="mx-auto w-full max-w-content px-4 py-10 sm:px-5">
            <ul className="grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {PLACES.map(({ label, icon: Icon, about }) => (
                <li key={label}>
                  <Icon className="size-5 text-ink-muted" strokeWidth={1.75} aria-hidden />
                  <h2 className="mt-3 text-base">{label}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-pretty text-ink-muted">{about}</p>
                </li>
              ))}
            </ul>
            <p className="mt-10 text-sm text-ink-muted">
              Private by default, and free: no subscriptions, tiers, paywalls or ads.
            </p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
