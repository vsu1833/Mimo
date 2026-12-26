import { Inbox } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { TabLinks } from "@/components/ui/tab-links";
import { ReviewControls } from "@/features/moderation/components/decision-panel";
import {
  ContentPreview,
  HistoryList,
  Moment,
  PriorityLabel,
  ReportStateBadge,
} from "@/features/moderation/components/moderation-parts";
import { ReportFilters } from "@/features/moderation/components/report-filters";
import {
  getModerationCounts,
  listHistory,
  listReports,
  listReviews,
  requireAdministrator,
} from "@/features/moderation/data";
import {
  MODERATION_PATH,
  parseQueueFilters,
  queueHref,
  stateLabel,
  type ModerationView,
  type QueueFilters,
} from "@/features/moderation/types";
import { reasonLabel, targetNames } from "@/features/safety/types";
import { formatCount, pluralize } from "@/lib/format";

export const metadata: Metadata = { title: "Moderation", robots: { index: false } };

export default function ModerationPage({ searchParams }: PageProps<"/admin/moderation">) {
  return (
    <PageContainer className="max-w-5xl">
      <Suspense fallback={<ModerationSkeleton />}>
        <Moderation searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}

function ModerationSkeleton() {
  return (
    <>
      <PageHeader title="Moderation" />
      <div role="status" aria-label="Loading" className="mt-6 grid gap-5">
        <Skeleton className="h-10 w-72" />
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className="h-16 w-full" />
        ))}
      </div>
    </>
  );
}

async function Moderation({ searchParams }: Pick<PageProps<"/admin/moderation">, "searchParams">) {
  await requireAdministrator();
  const params = await searchParams;
  const filters = parseQueueFilters(params);
  const counts = await getModerationCounts();
  const before = Number(params.before);
  const tabs: { view: ModerationView; label: string; count?: number }[] = [
    { view: "reports", label: "Reports", count: counts.reports },
    { view: "reviews", label: "Review requests", count: counts.reviews },
    { view: "history", label: "History" },
  ];
  return (
    <>
      <PageHeader title="Moderation" />
      <TabLinks
        label="Moderation"
        className="mt-4"
        items={tabs.map((tab) => ({
          label: tab.label,
          href: queueHref({ view: tab.view }),
          count: tab.count === undefined ? undefined : formatCount(tab.count),
          active: filters.view === tab.view,
        }))}
      />
      <div className="mt-6">
        {filters.view === "reports" ? (
          <Reports filters={filters} />
        ) : filters.view === "reviews" ? (
          <Reviews filters={filters} />
        ) : (
          <History before={Number.isSafeInteger(before) && before > 0 ? before : null} />
        )}
      </div>
    </>
  );
}

async function Reports({ filters }: { filters: QueueFilters }) {
  const { reports, hasMore } = await listReports(filters);
  return (
    <>
      <ReportFilters filters={filters} />

      {reports.length ? (
        <ul className="mt-5 divide-y divide-line border-y border-line">
          {reports.map((report) => (
            <li
              key={report.id}
              className="relative grid gap-2 py-4 transition-colors has-[a:hover]:bg-surface-muted/50 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6"
            >
              <div className="min-w-0">
                <p className="line-clamp-2 text-[0.9375rem] font-medium break-words text-ink">
                  <Link
                    href={`${MODERATION_PATH}/${report.id}`}
                    className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ink"
                  >
                    {report.label}
                  </Link>
                </p>
                <p className="mt-0.5 text-sm break-words text-ink-muted">
                  <span className="capitalize">{targetNames[report.type]}</span>
                  {report.author
                    ? `${report.type === "profile" ? "" : " by"} @${report.author}`
                    : ""}{" "}
                  · {reasonLabel(report.reason)}
                </p>
                {report.details ? (
                  <p className="mt-1 line-clamp-1 text-sm break-words text-ink-muted">
                    “{report.details}”
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:flex-col sm:items-end">
                <span className="flex items-center gap-2">
                  {report.restriction ? (
                    <Badge tone="outline">{stateLabel(report.restriction)}</Badge>
                  ) : null}
                  <ReportStateBadge state={report.status} />
                </span>
                <PriorityLabel priority={report.priority} />
                <span className="text-xs text-ink-subtle">
                  <Moment at={report.createdAt} />
                  {report.openReports > 1
                    ? ` · ${pluralize(report.openReports, "open report")}`
                    : ""}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Inbox}
          className="mt-6"
          title={filters.status === "open" ? "Nothing waiting" : "No reports match"}
          description="Reports about you, if there are any, are only shown to other administrators."
        />
      )}
      <Pages filters={filters} hasMore={hasMore} />
    </>
  );
}

function Pages({ filters, hasMore }: { filters: QueueFilters; hasMore: boolean }) {
  if (filters.page === 1 && !hasMore) return null;
  return (
    <nav aria-label="Pages" className="mt-6 flex justify-center gap-2">
      {filters.page > 1 ? (
        <Link
          href={queueHref({ ...filters, page: filters.page - 1 }) as Route}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          Previous
        </Link>
      ) : null}
      {hasMore ? (
        <Link
          href={queueHref({ ...filters, page: filters.page + 1 }) as Route}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          Next
        </Link>
      ) : null}
    </nav>
  );
}

async function Reviews({ filters }: { filters: QueueFilters }) {
  const { reviews, hasMore } = await listReviews(filters.page);
  if (!reviews.length) {
    return (
      <EmptyState
        icon={Inbox}
        title="No review requests"
        description="When someone asks for another look at a restriction, it appears here."
      />
    );
  }
  return (
    <>
      <ul className="grid gap-8">
        {reviews.map((review) => (
          <li
            key={`${review.type}-${review.id}`}
            className="grid gap-4 border-b border-line pb-8 last:border-b-0"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 font-medium break-words text-ink">
                {review.label}{" "}
                <span className="font-normal text-ink-muted">
                  ({targetNames[review.type]}
                  {review.type === "profile" ? "" : ` by @${review.owner}`})
                </span>
              </p>
              <Badge tone="outline">{stateLabel(review.level)}</Badge>
            </div>
            <div className="text-sm">
              <p className="text-ink-muted">
                Restricted <Moment at={review.createdAt} /> for {reasonLabel(review.reason)}
              </p>
              {review.message ? (
                <p className="mt-1 break-words whitespace-pre-line text-ink-muted">
                  They were told: “{review.message}”
                </p>
              ) : null}
            </div>
            {review.content ? (
              <div className="rounded-card border border-line p-4">
                <ContentPreview
                  type={review.type}
                  id={review.id}
                  content={review.content}
                  linked={false}
                />
              </div>
            ) : null}
            <blockquote className="border-l-2 border-line-strong pl-4 text-sm break-words whitespace-pre-line text-ink">
              {review.appeal}
              <footer className="mt-1 text-xs text-ink-subtle">
                @{review.owner}, <Moment at={review.appealedAt} />
              </footer>
            </blockquote>
            <ReviewControls
              target={{
                type: review.type,
                id: review.id,
                name: review.label,
                state: review.level,
              }}
              reason={review.reason}
            />
          </li>
        ))}
      </ul>
      <Pages filters={filters} hasMore={hasMore} />
    </>
  );
}

async function History({ before }: { before: number | null }) {
  const { entries, next } = await listHistory(before);
  return (
    <>
      <HistoryList entries={entries} empty="No decisions yet." showTarget />
      {next ? (
        <div className="mt-6 flex justify-center">
          <Link
            href={`${MODERATION_PATH}?view=history&before=${next}` as Route}
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            Older
          </Link>
        </div>
      ) : null}
    </>
  );
}
