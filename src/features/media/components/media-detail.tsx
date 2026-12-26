"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { OnStage, PictureEdge } from "@/components/layout/on-stage";
import { BackLink, PageBar } from "@/components/layout/page-header";
import { Panel, PanelHead, panelPill, PanelRow, PanelRows } from "@/components/layout/panel";
import { Stage, type Slide } from "@/components/layout/stage";
import { FoldedText } from "@/components/ui/folded-text";
import { Photo } from "@/components/ui/photo";
import { KindPill } from "@/features/library/components/kind-pill";
import {
  DetailActions,
  DetailPicture,
  EmptyPart,
  OrganizeSection,
  useCoverUpload,
  useTracker,
} from "@/features/library/components/tracker-controls";
import type { Playing } from "@/features/library/components/video-player";
import { YourNotes } from "@/features/library/components/your-notes";
import { itemDetails } from "@/features/library/details";
import { shelfHref } from "@/features/library/item-href";
import { itemTypeMeta } from "@/features/library/item-types";
import { listHref } from "@/features/library/query";
import type { MediaType } from "@/features/library/tracker-schema";
import { itemHost, thumbnailSize, type LibraryItem } from "@/features/library/types";
import { useEditing } from "@/features/library/use-editing";
import type { About } from "@/features/lookup/about/types";
import { useAbout } from "@/features/lookup/about/use-about";
import { YourReview } from "@/features/reviews/components/your-review";
import { YourTake } from "@/features/reviews/components/your-take";
import { cn } from "@/lib/utils";
import { MEDIA_CONFIG } from "../config";
import { mediaFacts } from "../facts";
import { progressLabel } from "../progress";
import {
  AboutSources,
  AvailableOn,
  AvailableSkeleton,
  castOf,
  People,
  Trailers,
  TrailerSlide,
} from "./about-parts";
import { ProgressEditor } from "./progress-editor";

const MediaEditor = dynamic(() => import("./media-editor").then((m) => m.MediaEditor));

/**
 * A film, show, book or game: its cover and trailers on the stage, and in the
 * panel where you are with it, what's known about it, and what you and others
 * think of it.
 */
export function MediaDetail({
  item,
  type,
  known,
  outdated,
  notes,
  others,
}: {
  item: LibraryItem;
  type: MediaType;
  /** What public sources said about it when they were last asked. */
  known: About | null;
  /** It's time to ask them, for the first time or again. */
  outdated: boolean;
  /** What AI made of the page it was saved from. */
  notes: ReactNode;
  others: ReactNode;
}) {
  const config = MEDIA_CONFIG[type];
  const tracker = useTracker(item);
  const cover = useCoverUpload(item);
  const editor = useEditing();
  const { about, waiting } = useAbout(item.id, known, outdated);
  const [on, setOn] = useState<{ slide: string | null; playing: Playing | null }>({
    slide: null,
    playing: null,
  });
  const play = (slide: string) =>
    setOn(({ playing }) => ({ slide, playing: { at: 0, turn: (playing?.turn ?? 0) + 1 } }));

  const size = thumbnailSize(item);
  const ratio = size ? Math.max(0.6, Math.min(1.9, size.width / size.height)) : 2 / 3;
  const details = itemDetails(item);
  const address = item.canonicalUrl ?? item.originalUrl;
  const site = item.source ?? itemHost(item);
  const facts = mediaFacts(
    type,
    details,
    about,
    address && site ? { name: site, url: address } : null,
  );
  const people =
    type === "book"
      ? (about?.people ?? [])
      : castOf(typeof details.cast === "string" ? details.cast : null, about?.people ?? []);
  const services = about?.services ?? [];
  const trailers = about?.trailers ?? [];
  const scene = about?.scene;
  const tracksProgress = type === "tv_show" || type === "book";
  const stopped = tracksProgress && tracker.status === "dropped" ? progressLabel(item, true) : null;

  const slides: Slide[] = [
    {
      key: "picture",
      name: "Picture",
      content: (
        <DetailPicture
          item={item}
          cover={cover}
          alt={`${itemTypeMeta[type].label} artwork for ${item.title}`}
          ratio={ratio}
          sizes="(min-width: 1024px) 30vw, 60vw"
          placeholder={
            <span className="line-clamp-4 font-serif text-lg leading-tight text-balance break-words text-ink sm:text-2xl">
              {item.title}
            </span>
          }
        />
      ),
    },
    ...(scene
      ? [
          {
            key: "scene",
            name: "Scene",
            content: (
              <OnStage ratio={scene.width / scene.height}>
                <Photo src={scene.url} alt="" fill className="object-cover" />
                <PictureEdge />
              </OnStage>
            ),
          },
        ]
      : []),
    ...trailers.map((trailer) => ({
      key: trailer.id,
      name: trailer.name,
      content: (
        <TrailerSlide
          key={trailer.id}
          trailer={trailer}
          title={item.title}
          playing={on.playing}
          onPlay={() => play(trailer.id)}
        />
      ),
    })),
  ];

  return (
    <>
      {cover.field}
      <Stage
        label={`About ${item.title}`}
        slides={slides}
        shown={on.slide}
        onShow={(slide) => setOn({ slide, playing: null })}
        bar={
          <PageBar back={<BackLink href={shelfHref(type)}>{config.section}</BackLink>}>
            <DetailActions
              item={item}
              tracker={tracker}
              noun={config.noun}
              backHref={shelfHref(type)}
              onEdit={editor.edit}
              onCover={cover.choose}
            />
          </PageBar>
        }
      >
        <Panel>
          <PanelHead title={item.title} kind={<KindPill type={type} />} facts={facts.brief}>
            <YourTake type={type} value={tracker} onChange={tracker.change} className="mt-6" />
            {tracksProgress && tracker.status !== "completed" && tracker.status !== "dropped" ? (
              <ProgressEditor key={item.id} item={item} type={type} />
            ) : null}
            {stopped ? <p className="mt-3 text-sm text-ink-muted">Stopped at {stopped}.</p> : null}
          </PanelHead>

          {services.length || (waiting && type !== "book") ? (
            <section aria-labelledby="available" className="py-7">
              <h2 id="available" className="mb-3 text-[1.0625rem] leading-snug font-bold">
                Available on
              </h2>
              {services.length ? <AvailableOn services={services} /> : <AvailableSkeleton />}
              {item.description ? (
                <FoldedText className="mt-6" textClassName="text-ink-muted">
                  {item.description}
                </FoldedText>
              ) : null}
            </section>
          ) : item.description ? (
            <div className="py-7">
              <FoldedText textClassName="text-ink-muted">{item.description}</FoldedText>
            </div>
          ) : null}

          {trailers.length ? <Trailers trailers={trailers} onPlay={play} /> : null}
          {people.length ? (
            <People
              title={type === "book" ? (people.length > 1 ? "Authors" : "Author") : "Cast"}
              people={people}
            />
          ) : null}

          {facts.rows.length || facts.genres.length ? (
            <div className="pb-7">
              {facts.rows.length ? (
                <PanelRows>
                  {facts.rows.map(({ icon, text, href }) => (
                    <PanelRow key={text} icon={icon} href={href}>
                      {text}
                    </PanelRow>
                  ))}
                </PanelRows>
              ) : null}
              {facts.genres.length ? (
                <ul
                  aria-label="Genres"
                  className={cn("flex flex-wrap gap-2.5", facts.rows.length ? "pt-1" : "pt-7")}
                >
                  {facts.genres.map((genre) => (
                    <li key={genre} className="min-w-0">
                      <Link
                        href={listHref(shelfHref(type), { genre })}
                        title={`Your ${config.section.toLowerCase()} in ${genre}`}
                        className={cn(panelPill, "hover:border-ink-subtle/60 hover:text-ink")}
                      >
                        <span className="truncate">#{genre}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {about?.sources.length ? (
                <div className="mt-6">
                  <AboutSources sources={about.sources} />
                </div>
              ) : null}
            </div>
          ) : (
            <div className="py-7">
              <EmptyPart
                text="Nothing more is saved."
                action="Add details"
                onAction={editor.edit}
              />
            </div>
          )}

          {notes}

          <div className="grid gap-7 pt-7 pb-10">
            <OrganizeSection item={item} />
            <YourReview item={item} progress={tracker} />
            {others}
            <YourNotes item={item} placeholder={config.notesPlaceholder} />
          </div>
        </Panel>
      </Stage>

      {editor.editing ? <MediaEditor item={item} type={type} onClose={editor.close} /> : null}
    </>
  );
}
