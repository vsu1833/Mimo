import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { PageContainer } from "@/components/layout/page-header";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { AuthNav } from "@/features/auth/components/auth-nav";
import { getPublicProfile } from "@/features/profile/data";
import { ProfileHeader, ProfileHeaderSkeleton } from "@/features/profile/components/profile-header";

export async function generateMetadata({
  params,
}: PageProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  const profile = await getPublicProfile(decodeURIComponent(username).toLowerCase());
  if (!profile) return { title: "Profile not found" };
  return {
    title: `${profile.displayName} (@${profile.username})`,
    description: profile.bio ?? `${profile.displayName}'s profile on Keepsake.`,
  };
}

/** Public profile: visible to anyone, signed in or not. Only public fields. */
export default function PublicProfilePage({ params }: PageProps<"/u/[username]">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-content items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label="Keepsake home">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-1.5">
          <AuthNav />
          <ThemeToggle />
        </div>
      </header>
      <main id="main" className="flex-1">
        <PageContainer className="pt-2 md:pt-2">
          <Suspense fallback={<ProfileHeaderSkeleton />}>
            <PublicProfile params={params} />
          </Suspense>
        </PageContainer>
      </main>
    </div>
  );
}

async function PublicProfile({ params }: Pick<PageProps<"/u/[username]">, "params">) {
  const { username } = await params;
  const profile = await getPublicProfile(decodeURIComponent(username).toLowerCase());
  if (!profile) notFound();

  return (
    <>
      <ProfileHeader profile={profile} />
      <section className="mt-12 rounded-panel border border-dashed border-line px-6 py-12 text-center">
        <h2 className="font-display text-2xl">Nothing shared yet</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-muted">
          Public recommendations and collections from @{profile.username} will appear here.
          Everything else they save stays private.
        </p>
      </section>
    </>
  );
}
