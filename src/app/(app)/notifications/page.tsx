import type { Metadata } from "next";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { Skeleton } from "@/components/ui/skeleton";
import { NotificationsView } from "@/features/notifications/components/notifications-view";
import { readNotifications } from "@/features/notifications/reads";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <PageContainer>
      <div className="mx-auto w-full max-w-2xl">
        <Arriving fallback={<NotificationsSkeleton />}>
          <Notifications />
        </Arriving>
      </div>
    </PageContainer>
  );
}

async function Notifications() {
  return <NotificationsView initial={await readNotifications()} />;
}

function NotificationsSkeleton() {
  return (
    <>
      <PageHeader title="Notifications" />
      <div role="status" aria-label="Loading notifications" className="mt-5 grid gap-7 pt-3">
        {[0, 1, 2, 3, 4].map((key) => (
          <div key={key} className="flex gap-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="grid flex-1 content-center gap-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
