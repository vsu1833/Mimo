"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { PanelPart, PanelStrip } from "@/components/layout/panel";
import { PictureEdge } from "@/components/layout/on-stage";
import { textLinkClasses } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { Skeleton } from "@/components/ui/skeleton";
import { VideoPlayer, type Playing } from "@/features/library/components/video-player";
import type { About, Person } from "@/features/lookup/about/types";
import { cn } from "@/lib/utils";

/**
 * How each service is written in its round mark: a short word in a color
 * people know it by. Not their logos, which are theirs.
 */
const MARKS: Record<string, { word: string; look: string }> = {
  Netflix: { word: "N", look: "text-[1.75rem] text-[#f0333c]" },
  "Prime Video": { word: "prime", look: "text-[0.9375rem] text-[#4db1ff]" },
  JioHotstar: { word: "jio", look: "text-lg text-[#ff7ab8]" },
  "Disney+": { word: "D+", look: "text-xl text-[#9dbcff]" },
  "Apple TV": { word: "tv", look: "text-xl text-white" },
  "HBO Max": { word: "HBO", look: "text-[0.9375rem] text-white" },
  Hulu: { word: "hulu", look: "text-base text-[#3ddc84]" },
  SonyLIV: { word: "LIV", look: "text-base text-[#f7c948]" },
  Crunchyroll: { word: "CR", look: "text-lg text-[#ff9147]" },
  MUBI: { word: "MUBI", look: "text-[0.8125rem] text-white" },
  Steam: { word: "ST", look: "text-lg text-[#8cc8f0]" },
  PlayStation: { word: "PS", look: "text-lg text-[#6fa5ff]" },
  Xbox: { word: "X", look: "text-[1.625rem] text-[#5fcf5f]" },
  Nintendo: { word: "Nin", look: "text-base text-[#ff5c5c]" },
  "Epic Games": { word: "EPIC", look: "text-[0.8125rem] text-white" },
  GOG: { word: "GOG", look: "text-[0.9375rem] text-[#d08bff]" },
  "App Store": { word: "App", look: "text-base text-[#5db3ff]" },
  "Google Play": { word: "Play", look: "text-[0.9375rem] text-[#5fdba0]" },
};

/** Where it can be watched or bought. */
export function AvailableOn({ services }: { services: About["services"] }) {
  return (
    <>
      <ul className="-ml-1 flex flex-wrap gap-x-2 gap-y-3">
        {services.map(({ name, url }) => {
          const { word, look } = MARKS[name] ?? {
            word: name.slice(0, 2),
            look: "text-lg text-white",
          };
          return (
            <li key={name} className="w-18">
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="group/service block rounded-card text-center"
              >
                <span
                  aria-hidden
                  className={cn(
                    "mx-auto flex size-16 items-center justify-center rounded-full border border-white/10 bg-[#0b0b0c] font-bold tracking-tight transition-colors duration-150 group-hover/service:border-white/30",
                    look,
                  )}
                >
                  {word}
                </span>
                <span className="mt-1.5 block text-xs whitespace-nowrap text-ink-muted transition-colors group-hover/service:text-ink">
                  {name}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className="mt-2.5 text-xs leading-relaxed text-ink-subtle">
        It has a page there. Whether you can get it depends on your country.
      </p>
    </>
  );
}

/** While that's being found out. */
export function AvailableSkeleton() {
  return (
    <div role="status" aria-label="Finding out more about it" className="flex gap-4">
      {[1, 2, 3].map((one) => (
        <Skeleton key={one} className="size-16 rounded-full" />
      ))}
    </div>
  );
}

/** YouTube answers with a picture this wide when it has no large one. */
const NONE_WIDTH = 120;

/** What's seen of a trailer before it plays. */
function TrailerPicture({ id, large = false }: { id: string; large?: boolean }) {
  const [small, setSmall] = useState(!large);
  return (
    <Photo
      src={`https://i.ytimg.com/vi/${id}/${small ? "hqdefault" : "maxresdefault"}.jpg`}
      fill
      sizes={large ? "55vw" : "14rem"}
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth <= NONE_WIDTH) setSmall(true);
      }}
      className="object-cover"
    />
  );
}

/** A trailer on the stage. */
export function TrailerSlide({
  trailer: { id, name },
  title,
  playing,
  onPlay,
}: {
  trailer: About["trailers"][number];
  title: string;
  playing: Playing | null;
  onPlay: () => void;
}) {
  return (
    <VideoPlayer
      id={id}
      title={`${title}: ${name}`}
      picture={<TrailerPicture id={id} large />}
      playing={playing}
      onPlay={onPlay}
    />
  );
}

/** Its trailers, side by side. The chosen one plays on the stage. */
export function Trailers({
  trailers,
  onPlay,
}: {
  trailers: About["trailers"];
  onPlay: (id: string) => void;
}) {
  return (
    <PanelPart id="trailers" title="Trailers & extras">
      <PanelStrip className="gap-3">
        {trailers.map(({ id, name }) => (
          <li key={id} className="w-56 shrink-0 snap-start">
            <button
              type="button"
              onClick={() => onPlay(id)}
              className="group/trailer block w-full rounded-panel text-left"
            >
              <span className="relative block aspect-video overflow-hidden rounded-panel bg-surface-muted">
                <TrailerPicture id={id} />
                <PictureEdge />
                <span
                  aria-hidden
                  className="absolute top-1/2 left-1/2 flex size-10 -translate-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-colors duration-150 group-hover/trailer:bg-black/85"
                >
                  <Play className="ml-0.5 size-4" />
                </span>
              </span>
              <span className="mt-2 line-clamp-2 text-sm leading-snug font-bold text-ink">
                <span className="sr-only">Play </span>
                {name}
              </span>
            </button>
          </li>
        ))}
      </PanelStrip>
    </PanelPart>
  );
}

const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;

/**
 * Who's in it. The names someone keeps with it come first, whoever they are;
 * the source adds faces, parts and the others.
 */
export function castOf(listed: string | null, people: Person[]): Person[] {
  const own = (listed ?? "")
    .split(/[,;\n]/)
    .map((name) => name.trim())
    .filter(Boolean);
  return [
    ...own.map(
      (name) =>
        people.find((one) => same(one.name, name)) ?? { name, role: null, photo: null, url: null },
    ),
    ...people.filter((one) => !own.some((name) => same(name, one.name))),
  ];
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

function Face({ person: { name, role, photo, url } }: { person: Person }) {
  const face = (
    <>
      <span className="relative mx-auto flex h-[6.375rem] w-[4.5625rem] items-center justify-center overflow-hidden rounded-full bg-surface-muted text-lg font-medium text-ink-subtle">
        <Photo
          src={photo}
          fill
          sizes="5rem"
          className="object-cover object-[50%_20%]"
          instead={<span aria-hidden>{initials(name)}</span>}
        />
        <PictureEdge />
      </span>
      <span className="mt-2 line-clamp-2 text-[0.8125rem] leading-snug font-bold text-ink group-hover/face:underline">
        {name}
      </span>
      {role ? (
        <span className="mt-0.5 line-clamp-2 text-xs leading-snug text-ink-muted">{role}</span>
      ) : null}
    </>
  );
  const classes = "group/face block w-[5.75rem] rounded-card text-center break-words";
  return (
    <li className="shrink-0 snap-start">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={classes}>
          {face}
        </a>
      ) : (
        <div className={classes}>{face}</div>
      )}
    </li>
  );
}

/** Faces and names, side by side. */
export function People({ title, people }: { title: string; people: Person[] }) {
  return (
    <PanelPart id="people" title={title}>
      <PanelStrip className="gap-1">
        {people.map((person) => (
          <Face key={person.name} person={person} />
        ))}
      </PanelStrip>
    </PanelPart>
  );
}

/** Whose work all of this is. */
export function AboutSources({ sources }: { sources: About["sources"] }) {
  return (
    <p className="text-xs leading-relaxed text-ink-subtle">
      More about it from{" "}
      {sources.map(({ name, url }, index) => (
        <span key={name}>
          {index ? (index === sources.length - 1 ? " and " : ", ") : null}
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={cn(textLinkClasses, "font-normal")}
          >
            {name}
          </a>
        </span>
      ))}
      .
    </p>
  );
}
