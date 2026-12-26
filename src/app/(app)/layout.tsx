import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { KeepCurrent } from "@/components/shell/keep-current";
import { ADDRESS_HEADER, onboardingHref } from "@/features/auth/routes";
import { attempt } from "@/features/discovery/attempt";
import { getCurrent } from "@/features/notifications/data";
import { getViewer, requireViewer } from "@/features/profile/data";
import { ViewerProvider } from "@/features/profile/viewer-context";

/**
 * What a visible link gets ready is the frame of its page, made once when the
 * app is built. It never asks the database: what's in the page comes when
 * someone reaches for the link (`ReadyLinks`), or before that (`KeepReady`).
 */
export const ensureStatic = "shell";

export default function AppLayout({ children }: LayoutProps<"/">) {
  // Not awaited: the shell is static and the user streams in behind Suspense.
  const viewer = getViewer();

  return (
    <ViewerProvider viewer={viewer}>
      <Suspense fallback={null}>
        <ViewerGate />
      </Suspense>
      <AppShell>{children}</AppShell>
      <Suspense fallback={null}>
        <Current />
      </Suspense>
    </ViewerProvider>
  );
}

/** What's true as of this page, for the browser to notice when it isn't any more. */
async function Current() {
  return <KeepCurrent current={await attempt("what's current", getCurrent)} />;
}

/**
 * Server-side check on every app page: signed-out users go to login, and users
 * who haven't finished onboarding go back to it. (The proxy and the sign-in
 * flows usually redirect before this point; this is the authoritative check.)
 */
async function ViewerGate() {
  const viewer = await getViewer();
  if (viewer && !viewer.onboarded) {
    // Opened a public page before setting up: finish that first, then go on to it.
    redirect(onboardingHref((await headers()).get(ADDRESS_HEADER)));
  }
  await requireViewer();
  return null;
}
