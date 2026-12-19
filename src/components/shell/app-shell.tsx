import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui/toast";
import { LibrarySessionProvider } from "./library-session";
import { BottomNav, MobileHeader } from "./mobile-nav";
import { SaveDialogProvider } from "./save-dialog";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

/**
 * Responsive application frame.
 * - Phone (< md): sticky header + bottom tab bar with a central Save button.
 * - Tablet & Desktop (md+): slim icon rail sidebar + wide search top bar.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <LibrarySessionProvider>
        <SaveDialogProvider>
          <a
            href="#main"
            className="fixed top-3 left-3 z-[70] -translate-y-20 rounded-full bg-ink px-4 py-2 text-sm font-medium text-canvas transition-transform focus-visible:translate-y-0"
          >
            Skip to content
          </a>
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
        </SaveDialogProvider>
      </LibrarySessionProvider>
    </ToastProvider>
  );
}
