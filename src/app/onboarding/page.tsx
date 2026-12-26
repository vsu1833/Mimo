import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { LogOutForm } from "@/components/shell/account-menu";
import { ThemeControl } from "@/components/theme/theme-control";
import { Skeleton } from "@/components/ui/skeleton";
import { ToastProvider } from "@/components/ui/toast";
import { LOGIN_PATH, safeNextPath } from "@/features/auth/routes";
import { OnboardingFlow } from "@/features/onboarding/components/onboarding-flow";
import { getViewer } from "@/features/profile/data";

export const metadata: Metadata = { title: "Set up your profile" };

export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col px-4 sm:px-6 lg:px-10">
        <header className="flex h-14 items-center justify-between sm:h-topbar">
          <Wordmark />
          <LogOutForm className="-mr-2 w-auto px-3 py-2 text-sm" />
        </header>
        <main id="main" className="flex flex-1 items-start justify-center pt-8 pb-12 sm:pt-[10vh]">
          <Suspense fallback={<FlowSkeleton />}>
            <Onboarding searchParams={searchParams} />
          </Suspense>
        </main>
        <footer className="flex justify-end py-5">
          <ThemeControl iconOnly />
        </footer>
      </div>
    </ToastProvider>
  );
}

async function Onboarding({ searchParams }: Pick<PageProps<"/onboarding">, "searchParams">) {
  const [viewer, params] = await Promise.all([getViewer(), searchParams]);
  if (!viewer) redirect(LOGIN_PATH);
  // Finished already: never ask again.
  const next = safeNextPath(params.next);
  if (viewer.onboarded) redirect(next as Route);
  return <OnboardingFlow viewer={viewer} next={next} />;
}

function FlowSkeleton() {
  return (
    <div className="w-full max-w-lg" role="status" aria-label="Loading">
      <Skeleton className="h-7 w-3/5" />
      <Skeleton className="mt-3 h-4 w-full" />
      <Skeleton className="mt-8 h-28 w-full" />
    </div>
  );
}
