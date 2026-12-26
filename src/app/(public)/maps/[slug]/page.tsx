import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink, PageBar, PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { buttonClasses } from "@/components/ui/button";
import { ShareButton } from "@/components/ui/share-button";
import { Skeleton } from "@/components/ui/skeleton";
import { siteConfig } from "@/config/site";
import { SaveMapButton } from "@/features/maps/components/map-actions";
import { MapView } from "@/features/maps/components/map-view";
import { readMapSaved, readPublicMap } from "@/features/maps/reads";
import { mapEditorPath, mapImage, mapPath } from "@/features/maps/types";
import { SafetyMenu } from "@/features/safety/components/safety-menu";
import { pluralize } from "@/lib/format";

export async function generateMetadata({ params }: PageProps<"/maps/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const { map } = await readPublicMap(slug);
  if (!map) return { title: "Map not found", robots: { index: false } };

  const title = `${map.title} · a map by ${map.author.displayName}`;
  const text = (map.description ?? "").replace(/\s+/g, " ").trim();
  const description = !text
    ? `${pluralize(map.count, "place")}${map.destination ? ` in ${map.destination}` : ""}, gathered by ${map.author.displayName} (@${map.author.username}) on ${siteConfig.name}.`
    : text.length > 200
      ? `${text.slice(0, 197).trimEnd()}…`
      : text;
  const image = mapImage(map);
  const images = image
    ? [
        {
          url: image.src,
          ...(image.width && image.height ? { width: image.width, height: image.height } : {}),
          alt: map.title,
        },
      ]
    : undefined;

  return {
    title,
    description,
    alternates: { canonical: mapPath(map.slug) },
    openGraph: {
      type: "article",
      url: mapPath(map.slug),
      title,
      description,
      siteName: siteConfig.name,
      publishedTime: map.publishedAt ?? undefined,
      modifiedTime: map.updatedAt ?? undefined,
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

/** A published map: anyone with the link can explore it, signed in or not. */
export default function PublicMapPage({ params }: PageProps<"/maps/[slug]">) {
  return (
    <PageContainer>
      <Arriving fallback={<MapPageSkeleton />}>
        <Page params={params} />
      </Arriving>
    </PageContainer>
  );
}

async function Page({ params }: Pick<PageProps<"/maps/[slug]">, "params">) {
  const { slug } = await params;
  const { map, viewer } = await readPublicMap(slug);
  if (!map) notFound();
  const isOwner = viewer === map.author.username;
  return (
    <MapView
      map={map}
      viewer={viewer}
      actions={
        <>
          {isOwner ? null : (
            <Arriving fallback={<Skeleton className="h-10 w-28 rounded-control" />}>
              <SaveMap id={map.id} title={map.title} signedIn={viewer !== null} />
            </Arriving>
          )}
          <ShareButton path={mapPath(map.slug)} title={map.title} />
        </>
      }
      menu={
        isOwner ? (
          <Link
            href={mapEditorPath(map.id) as Route}
            className={buttonClasses({ variant: "ghost", size: "sm" })}
          >
            Edit
          </Link>
        ) : (
          <SafetyMenu
            target={{ type: "map", id: map.id, name: map.title }}
            person={map.author}
            signedIn={viewer !== null}
            afterBlock="profile"
          />
        )
      }
    />
  );
}

async function SaveMap({ id, title, signedIn }: { id: string; title: string; signedIn: boolean }) {
  const { saved, at } = await readMapSaved(id);
  return (
    <SaveMapButton key={id} mapId={id} title={title} saved={saved} asOf={at} signedIn={signedIn} />
  );
}

function MapPageSkeleton() {
  return (
    <>
      <PageBar back={<BackLink href="/maps">Community Maps</BackLink>} />
      <div
        role="status"
        aria-label="Loading map"
        className="mt-3 grid items-start gap-6 sm:mt-4 lg:grid-cols-[minmax(20rem,25rem)_minmax(0,1fr)] lg:gap-10"
      >
        <div className="grid gap-5">
          <div className="flex gap-4">
            <Skeleton className="size-20 shrink-0 rounded-card sm:size-24" />
            <div className="grid flex-1 content-start gap-2.5">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-7 w-full" />
            </div>
          </div>
          <Skeleton className="h-10 w-52" />
          <Skeleton className="h-10 w-44" />
        </div>
        <Skeleton className="h-[65dvh] w-full rounded-card lg:h-[calc(100dvh-10rem)]" />
      </div>
    </>
  );
}
