import { PublicHeader } from "@/components/layout/public-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { SkipLink } from "@/components/layout/skip-link";
import { ReadyLinks } from "@/components/shell/ready-links";
import { ToastProvider } from "@/components/ui/toast";

/**
 * What visitors see around the pages anyone can open. Signed-in people get the
 * app around the same pages instead: see `(app)/in`.
 */
export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
      <SkipLink />
      <ReadyLinks />
      {/* Nothing stays at the top here, unlike the app's search bar. */}
      <div className="flex min-h-dvh flex-col [--bar:0rem]">
        <PublicHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </div>
    </ToastProvider>
  );
}
