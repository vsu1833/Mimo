import { Suspense, type ReactNode } from "react";
import { SkipLink } from "@/components/layout/skip-link";
import { ToastProvider } from "@/components/ui/toast";
import { OneAccount } from "@/features/auth/one-account";
import { AudienceProvider } from "@/features/guides/components/audience";
import { KeepReady } from "./keep-ready";
import { ListSearchProvider } from "./list-search";
import { BottomNav, MobileHeader } from "./mobile-nav";
import { NavigationProgress } from "./navigation-progress";
import { ReadyLinks } from "./ready-links";
import { SaveDialogProvider } from "./save-dialog";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

/**
 * The frame around every page.
 * - Phone: a small header, and a tab bar with Save above it.
 * - From tablets up: a slim sidebar of icons, with notifications and the
 *   account at its foot, and a bar with search and Save.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ListSearchProvider>
        <AudienceProvider>
          <SaveDialogProvider>
            <SkipLink />
            <ReadyLinks />
            <Suspense fallback={null}>
              <NavigationProgress />
            </Suspense>
            <Sidebar />
            <div className="flex min-h-dvh flex-col md:pl-rail">
              <MobileHeader />
              <Topbar />
              <main
                id="main"
                className="flex-1 pb-[calc(var(--spacing-bottomnav)+env(safe-area-inset-bottom))] md:pb-0"
              >
                {children}
              </main>
            </div>
            <BottomNav />
            <Suspense fallback={null}>
              <KeepReady />
              <OneAccount />
            </Suspense>
          </SaveDialogProvider>
        </AudienceProvider>
      </ListSearchProvider>
    </ToastProvider>
  );
}
