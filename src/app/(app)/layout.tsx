import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { getViewer, requireViewer } from "@/features/profile/data";
import { ViewerProvider } from "@/features/profile/viewer-context";

export default function AppLayout({ children }: LayoutProps<"/">) {
  // Not awaited: the shell is static and the user streams in behind Suspense.
  const viewer = getViewer();

  return (
    <ViewerProvider viewer={viewer}>
      <Suspense fallback={null}>
        <ViewerGate />
      </Suspense>
      <AppShell>{children}</AppShell>
    </ViewerProvider>
  );
}

/**
 * Server-side check on every app page: signed-out users go to login, and users
 * who haven't finished onboarding go back to it. (The proxy and the sign-in
 * flows usually redirect before this point; this is the authoritative check.)
 */
async function ViewerGate() {
  await requireViewer();
  return null;
}
