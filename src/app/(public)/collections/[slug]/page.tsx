import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink, PageBar, PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { buttonClasses } from "@/components/ui/button";
import { CardGridSkeleton } from "@/components/ui/card-grid";
import { ShareButton } from "@/components/ui/share-button";
import { Skeleton } from "@/components/ui/skeleton";
import { siteConfig } from "@/config/site";
import { GuideView } from "@/features/guides/components/guide-view";
import { readPublicGuide } from "@/features/guides/reads";
import { collectionPath, guideImage, guidePath } from "@/features/guides/types";
import { SafetyMenu } from "@/features/safety/components/safety-menu";
import { pluralize } from "@/lib/format";

export async function generateMetadata({
  params,
}: PageProps<"/collections/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const { guide } = await readPublicGuide(slug);
  if (!guide) return { title: "Collection not found", robots: { index: false } };

  const title = `${guide.title} · a collection by ${guide.author.displayName}`;
  const text = (guide.description ?? "").replace(/\s+/g, " ").trim();
  const by = `${guide.author.displayName} (@${guide.author.username}) on ${siteConfig.name}.`;
  const description = !text
    ? guide.count
      ? `${pluralize(guide.count, "pick")} chosen by ${by}`
      : `A collection by ${by}`
    : text.length > 200
      ? `${text.slice(0, 197).trimEnd()}…`
      : text;
  const image = guideImage(guide);
  const images = image
    ? [
        {
          url: image.src,
          ...(image.width && image.height ? { width: image.width, height: image.height } : {}),
          alt: guide.title,
        },
      ]
    : undefined;

  return {
    title,
    description,
    // Nothing for a search engine to find in one that's empty.
    ...(guide.count ? {} : { robots: { index: false } }),
    alternates: { canonical: guidePath(guide.slug) },
    openGraph: {
      type: "article",
      url: guidePath(guide.slug),
      title,
      description,
      siteName: siteConfig.name,
      publishedTime: guide.publishedAt ?? undefined,
      modifiedTime: guide.updatedAt ?? undefined,
      images,
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      images: images?.map((entry) => entry.url),
    },
  };
}

/** A public collection: anyone can open it, signed in or not. A private one isn't found. */
export default function PublicCollectionPage({ params }: PageProps<"/collections/[slug]">) {
  return (
    <PageContainer>
      <Arriving fallback={<CollectionSkeleton />}>
        <PublicCollection params={params} />
      </Arriving>
    </PageContainer>
  );
}

async function PublicCollection({ params }: Pick<PageProps<"/collections/[slug]">, "params">) {
  const { slug } = await params;
  const { guide, reader } = await readPublicGuide(slug);
  if (!guide) notFound();
  return (
    <GuideView
      guide={guide}
      reader={reader}
      actions={<ShareButton path={guidePath(guide.slug)} title={guide.title} />}
      menu={
        reader.username === guide.author.username ? (
          <Link
            href={collectionPath(guide.id) as Route}
            className={buttonClasses({ variant: "ghost", size: "sm" })}
          >
            Edit
          </Link>
        ) : (
          <SafetyMenu
            target={{ type: "collection", id: guide.id, name: guide.title }}
            person={guide.author}
            signedIn={reader.username !== null}
            afterBlock="profile"
          />
        )
      }
    />
  );
}

function CollectionSkeleton() {
  return (
    <>
      <PageBar back={<BackLink href="/explore">Explore</BackLink>} />
      <div
        role="status"
        aria-label="Loading collection"
        className="mt-3 grid max-w-3xl gap-4 sm:mt-4"
      >
        <Skeleton className="h-3.5 w-44" />
        <Skeleton className="h-10 w-4/5" />
        <Skeleton className="h-4 w-full max-w-md" />
        <Skeleton className="mt-1 h-10 w-52" />
      </div>
      <CardGridSkeleton
        layout="masonry"
        count={6}
        label="Loading the collection"
        className="mt-10"
      />
    </>
  );
}
