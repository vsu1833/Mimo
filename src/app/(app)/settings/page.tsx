import type { Metadata } from "next";
import Link from "next/link";
import { FormSection, SettingRow, SettingRows } from "@/components/layout/form-section";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { ThemeControl } from "@/components/theme/theme-control";
import { Arriving } from "@/components/ui/arriving";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Day } from "@/components/ui/day";
import { Skeleton } from "@/components/ui/skeleton";
import { isAdministrator } from "@/features/moderation/data";
import { getSessionUser } from "@/features/profile/data";
import { readOwner } from "@/features/profile/reads";
import { BlockedPeople } from "@/features/safety/components/blocked-people";
import {
  DiscoverySwitch,
  NotificationSwitches,
} from "@/features/safety/components/preference-switches";
import { Restrictions } from "@/features/safety/components/restrictions";
import { ScrollToHash } from "@/features/safety/components/scroll-to-hash";
import {
  getPreferences,
  listBlocked,
  listOwnReports,
  listOwnRestrictions,
} from "@/features/safety/data";
import { reasonLabel, reportStatusLabel, targetNames } from "@/features/safety/types";
import { keepForViewer } from "@/lib/server/viewer-cache";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <PageContainer className="max-w-5xl">
      <PageHeader title="Settings" />
      <Arriving fallback={<SettingsSkeleton />}>
        <Settings />
      </Arriving>
    </PageContainer>
  );
}

const change = buttonClasses({ variant: "secondary", size: "sm" });

async function readSettings() {
  "use cache: private";
  keepForViewer("others");
  const [user, preferences, blocked, reports, restrictions, administrator] = await Promise.all([
    getSessionUser(),
    getPreferences(),
    listBlocked(),
    listOwnReports(),
    listOwnRestrictions(),
    isAdministrator(),
  ]);
  const email = user?.email ?? null;
  return { email, preferences, blocked, reports, restrictions, administrator };
}

async function Settings() {
  const [viewer, { email, preferences, blocked, reports, restrictions, administrator }] =
    await Promise.all([readOwner(), readSettings()]);
  return (
    <div className="mt-2">
      <ScrollToHash />

      {restrictions.length ? (
        <FormSection
          id="restrictions"
          title="Restrictions"
          description="What moderators have limited, and why. You can ask them to look again."
        >
          <Restrictions restrictions={restrictions} />
        </FormSection>
      ) : null}

      <FormSection id="account" title="Account" description="Your email is never shown to anyone.">
        <SettingRows>
          <SettingRow label="Profile" detail={`${viewer.displayName}, @${viewer.username}`}>
            <Link href="/profile/edit" className={change}>
              Edit profile
            </Link>
          </SettingRow>
          <SettingRow label="Email" detail={email ?? "Not available"} />
          <SettingRow label="Password">
            <Link href="/update-password" className={change}>
              Change password
            </Link>
          </SettingRow>
          {administrator ? (
            <SettingRow label="Moderation" detail="You're an administrator.">
              <Link href="/admin/moderation" className={change}>
                Open moderation
              </Link>
            </SettingRow>
          ) : null}
        </SettingRows>
      </FormSection>

      <FormSection id="appearance" title="Appearance">
        <SettingRow label="Theme" detail="Auto follows your device.">
          <ThemeControl />
        </SettingRow>
      </FormSection>

      <FormSection
        id="notifications"
        title="Notifications"
        description="What shows up under the bell from now on. What's already there stays."
      >
        <NotificationSwitches preferences={preferences} />
      </FormSection>

      <FormSection id="discovery" title="Discovery">
        <DiscoverySwitch preferences={preferences} />
      </FormSection>

      <FormSection
        id="blocked"
        title="Blocked people"
        description="You don't see each other's profiles or anything either of you shares, and can't follow, like or comment on each other. They aren't told. What you share is public, so they could still see it signed out."
      >
        <BlockedPeople people={blocked} />
      </FormSection>

      <FormSection
        id="reports"
        title="Your reports"
        description="A person reads every report. We don't share the outcome, and never tell anyone who reported them."
      >
        {reports.length ? (
          <ul className="-my-3 divide-y divide-line">
            {reports.map((report) => (
              <li key={report.id} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-medium break-words text-ink">
                    {report.label}
                  </p>
                  <p className="mt-0.5 text-[0.8125rem] text-ink-muted">
                    <span className="capitalize">{targetNames[report.type]}</span> ·{" "}
                    {reasonLabel(report.reason)} · <Day at={report.createdAt} />
                  </p>
                </div>
                <Badge tone={report.status === "reviewed" ? "sage" : "neutral"}>
                  {reportStatusLabel[report.status]}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">You haven&rsquo;t reported anything.</p>
        )}
      </FormSection>
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div role="status" aria-label="Loading settings" className="mt-2">
      {[8, 3, 10, 4].map((height, index) => (
        <div
          key={index}
          className="grid gap-x-12 gap-y-4 border-t border-line py-7 first:border-t-0 lg:grid-cols-[15rem_minmax(0,1fr)]"
        >
          <Skeleton className="h-6 w-32" />
          <Skeleton className="w-full" style={{ height: `${height}rem` }} />
        </div>
      ))}
    </div>
  );
}
