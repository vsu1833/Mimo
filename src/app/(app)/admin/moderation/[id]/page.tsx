import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { BackLink, PageBar, PageContainer } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Decisions, ReportControls } from "@/features/moderation/components/decision-panel";
import {
  ContentPreview,
  HistoryList,
  Moment,
  PriorityLabel,
  ReportStateBadge,
} from "@/features/moderation/components/moderation-parts";
import { getReport, requireAdministrator } from "@/features/moderation/data";
import { MODERATION_PATH, stateLabel, type ReportedContent } from "@/features/moderation/types";
import { reasonLabel, targetNames } from "@/features/safety/types";

export const metadata: Metadata = { title: "Report", robots: { index: false } };
export const instant = false;

export default function ReportPage({ params }: PageProps<"/admin/moderation/[id]">) {
  return (
    <PageContainer className="max-w-5xl">
      <PageBar back={<BackLink href={MODERATION_PATH}>Moderation</BackLink>} />
      <Suspense
        fallback={
          <div role="status" aria-label="Loading the report" className="mt-4 grid gap-8">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-72 w-full" />
          </div>
        }
      >
        <Report params={params} />
      </Suspense>
    </PageContainer>
  );
}

/** Whether what people would read has changed since it was reported. */
function hasChanged(now: ReportedContent, then: ReportedContent) {
  return (["label", "caption", "description", "body", "url", "cover_id"] as const).some(
    (key) => (now[key] ?? null) !== (then[key] ?? null),
  );
}

async function Report({ params }: Pick<PageProps<"/admin/moderation/[id]">, "params">) {
  await requireAdministrator();
  const { id } = await params;
  const report = await getReport(id);
  if (!report) notFound();
  const name = targetNames[report.type];
  const changed = report.content !== null && hasChanged(report.content, report.snapshot);
  const isProfile = report.type === "profile";

  return (
    <>
      <header className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-display-md break-words">{reasonLabel(report.reason)}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
            <span>Report about a {name}</span>
            <Moment at={report.createdAt} />
            <PriorityLabel priority={report.priority} />
          </p>
        </div>
        <ReportStateBadge state={report.status} />
      </header>

      <div className="mt-8 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 content-start gap-8">
          <Section title="What the reporter said">
            <p className="text-sm break-words whitespace-pre-line text-ink">
              {report.details ?? "No explanation was given."}
            </p>
          </Section>

          <Section title={changed ? `The ${name} now` : `The ${name}`}>
            <div className="rounded-card border border-line bg-surface p-4">
              {report.content ? (
                <ContentPreview
                  type={report.type}
                  id={report.targetId}
                  content={report.content}
                  linked={report.isPublic}
                />
              ) : (
                <>
                  <p className="mb-3 text-sm text-ink-muted">
                    {report.exists
                      ? "It isn't public any more, so this is what it said when it was reported."
                      : "It's been deleted. This is what it said when it was reported."}
                  </p>
                  <ContentPreview
                    type={report.type}
                    id={report.targetId}
                    content={report.snapshot}
                    linked={false}
                  />
                </>
              )}
            </div>
            {changed ? (
              <div className="mt-3 rounded-card bg-surface-muted p-4">
                <p className="mb-2 text-[0.8125rem] text-ink-muted">When it was reported</p>
                <ContentPreview
                  type={report.type}
                  id={report.targetId}
                  content={report.snapshot}
                  linked={false}
                />
              </div>
            ) : null}
          </Section>

          {report.otherReports.length ? (
            <Section title={`Other reports about this ${name}`}>
              <ul className="divide-y divide-line border-y border-line">
                {report.otherReports.map((other) => (
                  <li key={other.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0 text-sm">
                      <Link
                        href={`${MODERATION_PATH}/${other.id}`}
                        className="font-medium text-ink underline-offset-4 hover:underline"
                      >
                        {reasonLabel(other.reason)}
                      </Link>
                      {other.details ? (
                        <p className="mt-0.5 break-words text-ink-muted">“{other.details}”</p>
                      ) : null}
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        <Moment at={other.createdAt} />
                      </p>
                    </div>
                    <ReportStateBadge state={other.status} />
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title="History">
            <HistoryList entries={report.history} empty="Nobody has acted on this yet." />
          </Section>
        </div>

        <aside className="grid content-start divide-y divide-line border-y border-line lg:sticky lg:top-24 lg:self-start">
          <Panel title="Report">
            {/* Starts empty again after each change. */}
            <ReportControls key={report.status} id={report.id} status={report.status} />
          </Panel>

          {report.exists && !isProfile ? (
            <Panel title={`This ${name}`} state={report.state}>
              <Decisions
                key={report.state}
                target={{
                  type: report.type,
                  id: report.targetId,
                  name: report.snapshot.label ?? "Untitled",
                  state: report.state,
                }}
                reason={report.reason}
                reportId={report.id}
              />
              {report.restriction?.appealStatus === "pending" ? (
                <p className="mt-3 text-xs text-ink-muted">
                  Its owner has asked for a review: “{report.restriction.appeal}”
                </p>
              ) : null}
            </Panel>
          ) : null}

          {report.owner ? (
            <Panel title={`@${report.owner.username}`} state={report.owner.state}>
              {report.owner.administrator ? (
                <p className="text-sm text-ink-muted">
                  This is an administrator. Their role has to be removed in the database before
                  their account can be restricted.
                </p>
              ) : (
                <Decisions
                  key={report.owner.state}
                  target={{
                    type: "profile",
                    id: report.owner.id,
                    name: `@${report.owner.username}`,
                    state: report.owner.state,
                  }}
                  reason={report.reason}
                  reportId={report.id}
                />
              )}
            </Panel>
          ) : null}
        </aside>
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2.5 text-base">{title}</h2>
      {children}
    </section>
  );
}

function Panel({
  title,
  state,
  children,
}: {
  title: string;
  state?: string | null;
  children: ReactNode;
}) {
  return (
    <section className="py-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <h2 className="min-w-0 text-base break-words">{title}</h2>
        {state ? <Badge tone="outline">{stateLabel(state)}</Badge> : null}
      </div>
      {children}
    </section>
  );
}
