import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { LogOutForm } from "@/components/shell/account-section";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { ToastProvider } from "@/components/ui/toast";
import { LOGIN_PATH } from "@/features/auth/routes";
import { OnboardingFlow } from "@/features/onboarding/components/onboarding-flow";
import { getViewer } from "@/features/profile/data";

export const metadata: Metadata = { title: "Set up your profile" };

export default function OnboardingPage() {
  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col bg-[radial-gradient(ellipse_at_top,var(--accent-soft),transparent_60%)] px-5 sm:px-10">
        <header className="flex items-center justify-between py-5">
          <Wordmark />
          <div className="flex items-center gap-1">
            <LogOutForm className="w-auto px-3 py-2 text-sm" />
            <ThemeToggle />
          </div>
        </header>
        <main
          id="main"
          className="flex flex-1 items-start justify-center pt-[8vh] pb-16 sm:pt-[12vh]"
        >
          <Suspense fallback={<FlowSkeleton />}>
            <Onboarding />
          </Suspense>
        </main>
      </div>
    </ToastProvider>
  );
}

async function Onboarding() {
  const viewer = await getViewer();
  if (!viewer) redirect(LOGIN_PATH);
  // Finished already: never ask again.
  if (viewer.onboarded) redirect("/home");
  return <OnboardingFlow viewer={viewer} />;
}

function FlowSkeleton() {
  return (
    <div className="w-full max-w-xl" aria-hidden>
      <div className="h-14 w-3/4 animate-shimmer rounded-lg bg-surface-muted" />
      <div className="mt-4 h-5 w-full animate-shimmer rounded bg-surface-muted" />
      <div className="mt-10 h-28 animate-shimmer rounded-card bg-surface-muted" />
    </div>
  );
}
